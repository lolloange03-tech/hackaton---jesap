import { query, withTransaction } from "./db";
import { getStripe, isStripeConfigured } from "./stripe";
import { createGoogleCalendarEvent } from "./google-calendar";
import {
  buildReminderMessage,
  buildStudentConfirmationMessage,
  buildTutorConfirmationMessage,
  isTelegramConfigured,
  sendTelegramMessage,
} from "./telegram";

export interface EnrichedBooking {
  id: string;
  slot_id: string;
  student_name: string;
  student_email: string;
  student_notes: string;
  student_telegram_chat_id: string | null;
  telegram_link_token: string;
  status: "PENDING_PAYMENT" | "CONFIRMED" | "PAYMENT_FAILED" | "EXPIRED" | "CANCELLED";
  amount_cents: number;
  currency: string;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  google_event_id: string | null;
  google_event_link: string | null;
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
  failure_reason: string | null;
  created_at: string;
  subject: string;
  title: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string;
  start_time: string;
  end_time: string;
  tutor_id: string;
  tutor_name: string;
  tutor_email: string;
  tutor_university: string;
  tutor_degree: string;
  tutor_avatar_color: string;
  tutor_telegram_chat_id: string | null;
}

export async function getEnrichedBooking(bookingId: string): Promise<EnrichedBooking | null> {
  const { rows } = await query<EnrichedBooking>(
    `
    SELECT
      b.id, b.slot_id, b.student_name, b.student_email, b.student_notes,
      b.student_telegram_chat_id, b.telegram_link_token, b.status,
      b.amount_cents, b.currency, b.stripe_checkout_session_id,
      b.stripe_payment_intent_id, b.google_event_id, b.google_event_link,
      b.confirmation_sent_at, b.reminder_sent_at, b.failure_reason, b.created_at,
      s.subject, s.title, s.mode, s.location, s.start_time, s.end_time,
      t.id AS tutor_id, t.name AS tutor_name, t.email AS tutor_email,
      t.university AS tutor_university, t.degree AS tutor_degree,
      t.avatar_color AS tutor_avatar_color, t.telegram_chat_id AS tutor_telegram_chat_id
    FROM bookings b
    JOIN slots s ON s.id = b.slot_id
    JOIN tutors t ON t.id = s.tutor_id
    WHERE b.id = $1
    `,
    [bookingId]
  );
  return rows[0] ?? null;
}

async function logNotification(params: {
  bookingId: string;
  channel: "TELEGRAM" | "GOOGLE_CALENDAR" | "SYSTEM";
  kind: "CONFIRMATION" | "REMINDER" | "CALENDAR_SYNC" | "PAYMENT_FAILED";
  recipient: string;
  status: "SENT" | "SKIPPED" | "FAILED";
  detail: string;
}) {
  await query(
    `INSERT INTO notification_logs (booking_id, channel, kind, recipient, status, detail)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.bookingId,
      params.channel,
      params.kind,
      params.recipient,
      params.status,
      params.detail,
    ]
  );
}

/**
 * Idempotently confirms a booking after payment succeeds.
 * Safe against duplicate Stripe webhooks and concurrent verify calls.
 */
export async function confirmBookingIdempotent(
  bookingId: string,
  options?: { paymentIntentId?: string | null; source?: string }
): Promise<{ alreadyConfirmed: boolean; booking: EnrichedBooking | null; refunded?: boolean }> {
  const transition = await withTransaction(async (client) => {
    const { rows } = await client.query<{
      id: string;
      slot_id: string;
      status: string;
    }>(`SELECT id, slot_id, status FROM bookings WHERE id = $1 FOR UPDATE`, [bookingId]);

    const current = rows[0];
    if (!current) {
      return { found: false as const, alreadyConfirmed: false };
    }

    if (current.status === "CONFIRMED") {
      return { found: true as const, alreadyConfirmed: true };
    }

    // Pagamento arrivato in ritardo (prenotazione già EXPIRED/CANCELLED/PAYMENT_FAILED):
    // si conferma solo se lo slot è ancora libero, altrimenti NON si tocca lo slot dell'altro studente
    // e il pagamento viene rimborsato (dopo la transazione).
    if (current.status !== "PENDING_PAYMENT") {
      const { rows: slotRows } = await client.query<{ status: string }>(
        `SELECT status FROM slots WHERE id = $1 FOR UPDATE`,
        [current.slot_id]
      );
      const { rows: others } = await client.query(
        `SELECT 1 FROM bookings
         WHERE slot_id = $1 AND id <> $2 AND status IN ('PENDING_PAYMENT', 'CONFIRMED')`,
        [current.slot_id, bookingId]
      );
      if (slotRows[0]?.status === "BOOKED" || others.length > 0) {
        await client.query(
          `UPDATE bookings
           SET failure_reason = $2, updated_at = NOW()
           WHERE id = $1`,
          [
            bookingId,
            "Il pagamento è arrivato dopo la scadenza della prenotazione e lo slot era già stato preso: ti abbiamo rimborsato l'intero importo.",
          ]
        );
        return { found: true as const, alreadyConfirmed: false, lateConflict: true as const };
      }
    }

    await client.query(
      `UPDATE bookings
       SET status = 'CONFIRMED',
           stripe_payment_intent_id = COALESCE($2, stripe_payment_intent_id),
           failure_reason = NULL,
           confirmation_sent_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [bookingId, options?.paymentIntentId ?? null]
    );

    await client.query(
      `UPDATE slots
       SET status = 'BOOKED', held_until = NULL
       WHERE id = $1`,
      [current.slot_id]
    );

    return { found: true as const, alreadyConfirmed: false };
  });

  if (!transition.found) {
    return { alreadyConfirmed: false, booking: null };
  }

  if ("lateConflict" in transition && transition.lateConflict) {
    const refunded = await refundLatePayment(bookingId, options?.paymentIntentId ?? null);
    return { alreadyConfirmed: false, booking: await getEnrichedBooking(bookingId), refunded };
  }

  const booking = await getEnrichedBooking(bookingId);
  if (!booking || transition.alreadyConfirmed) {
    return { alreadyConfirmed: transition.alreadyConfirmed, booking };
  }

  // 1. System confirmation audit entry
  await logNotification({
    bookingId: booking.id,
    channel: "SYSTEM",
    kind: "CONFIRMATION",
    recipient: booking.student_email,
    status: "SENT",
    detail: `Prenotazione confermata (${options?.source ?? "stripe"})`,
  });

  // 2. Google Calendar Sync (if tutor connected Google Calendar OAuth)
  let googleEventLink = booking.google_event_link;
  const gcal = await createGoogleCalendarEvent({
    tutorId: booking.tutor_id,
    bookingId: booking.id,
    subject: booking.subject,
    title: booking.title,
    tutorName: booking.tutor_name,
    studentName: booking.student_name,
    studentEmail: booking.student_email,
    studentNotes: booking.student_notes,
    location: booking.location,
    startTime: booking.start_time,
    endTime: booking.end_time,
  });

  if (gcal.synced && gcal.eventId) {
    googleEventLink = gcal.htmlLink ?? null;
    await query(
      `UPDATE bookings SET google_event_id = $1, google_event_link = $2, updated_at = NOW() WHERE id = $3`,
      [gcal.eventId, googleEventLink, booking.id]
    );
    await logNotification({
      bookingId: booking.id,
      channel: "GOOGLE_CALENDAR",
      kind: "CALENDAR_SYNC",
      recipient: `${booking.tutor_email}, ${booking.student_email}`,
      status: "SENT",
      detail: `Evento creato (${gcal.eventId})`,
    });
  } else {
    await logNotification({
      bookingId: booking.id,
      channel: "GOOGLE_CALENDAR",
      kind: "CALENDAR_SYNC",
      recipient: booking.tutor_email,
      status: "SKIPPED",
      detail: gcal.reason ?? "Google Calendar non collegato (disponibile link rapido + .ics)",
    });
  }

  // 3. Automatic Telegram confirmations (student + tutor + optional default demo chat)
  const msgData = {
    bookingId: booking.id,
    subject: booking.subject,
    title: booking.title,
    tutorName: booking.tutor_name,
    studentName: booking.student_name,
    studentEmail: booking.student_email,
    startTime: booking.start_time,
    endTime: booking.end_time,
    location: booking.location,
    amountCents: booking.amount_cents,
    googleEventLink,
  };

  const defaultChat = process.env.TELEGRAM_DEFAULT_CHAT_ID?.trim() || null;
  const studentChat = booking.student_telegram_chat_id || defaultChat;
  const tutorChat = booking.tutor_telegram_chat_id || null;

  if (isTelegramConfigured()) {
    if (studentChat) {
      const res = await sendTelegramMessage(
        studentChat,
        buildStudentConfirmationMessage(msgData)
      );
      await logNotification({
        bookingId: booking.id,
        channel: "TELEGRAM",
        kind: "CONFIRMATION",
        recipient: `Studente (chat ${studentChat})`,
        status: res.ok ? "SENT" : "FAILED",
        detail: res.ok ? `Messaggio #${res.messageId}` : res.error ?? "Errore invio",
      });
    } else {
      await logNotification({
        bookingId: booking.id,
        channel: "TELEGRAM",
        kind: "CONFIRMATION",
        recipient: booking.student_name,
        status: "SKIPPED",
        detail: "In attesa che lo studente apra il deep-link Telegram per attivare il bot",
      });
    }

    if (tutorChat && tutorChat !== studentChat) {
      const res = await sendTelegramMessage(
        tutorChat,
        buildTutorConfirmationMessage(msgData)
      );
      await logNotification({
        bookingId: booking.id,
        channel: "TELEGRAM",
        kind: "CONFIRMATION",
        recipient: `Tutor ${booking.tutor_name} (chat ${tutorChat})`,
        status: res.ok ? "SENT" : "FAILED",
        detail: res.ok ? `Messaggio #${res.messageId}` : res.error ?? "Errore invio",
      });
    }
  } else {
    await logNotification({
      bookingId: booking.id,
      channel: "TELEGRAM",
      kind: "CONFIRMATION",
      recipient: booking.student_name,
      status: "SKIPPED",
      detail: "TELEGRAM_BOT_TOKEN non impostato in locale",
    });
  }

  return { alreadyConfirmed: false, booking: await getEnrichedBooking(bookingId) };
}

/**
 * Releases a slot cleanly when payment fails, expires, or is cancelled by the student.
 */
export async function releaseBookingSlot(
  bookingId: string,
  params: {
    status: "PAYMENT_FAILED" | "EXPIRED" | "CANCELLED";
    reason?: string;
  }
): Promise<{ released: boolean }> {
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query<{
      id: string;
      slot_id: string;
      status: string;
      student_email: string;
    }>(`SELECT id, slot_id, status, student_email FROM bookings WHERE id = $1 FOR UPDATE`, [
      bookingId,
    ]);

    const current = rows[0];
    // Solo una prenotazione PENDING_PAYMENT tiene lo slot: se è già CONFIRMED, EXPIRED, CANCELLED o
    // PAYMENT_FAILED, lo slot potrebbe essere bloccato da un altro studente e NON va liberato.
    if (!current || current.status !== "PENDING_PAYMENT") {
      return { released: false, email: current?.student_email ?? "" };
    }

    await client.query(
      `UPDATE bookings
       SET status = $2,
           failure_reason = $3,
           updated_at = NOW()
       WHERE id = $1`,
      [bookingId, params.status, params.reason ?? null]
    );

    await client.query(
      `UPDATE slots
       SET status = 'AVAILABLE', held_until = NULL
       WHERE id = $1 AND status = 'HELD'`,
      [current.slot_id]
    );

    return { released: true, email: current.student_email };
  });

  if (result.released && params.status === "PAYMENT_FAILED") {
    await logNotification({
      bookingId,
      channel: "SYSTEM",
      kind: "PAYMENT_FAILED",
      recipient: result.email,
      status: "SENT",
      detail: params.reason ?? "Pagamento rifiutato — slot rilasciato",
    });
  }

  return { released: result.released };
}

/**
 * Sends a Telegram (and system audit) reminder for a confirmed booking.
 */
export async function sendBookingReminder(
  bookingId: string,
  force = false
): Promise<{ sent: boolean; channel: string; detail: string }> {
  const booking = await getEnrichedBooking(bookingId);
  if (!booking || booking.status !== "CONFIRMED") {
    return { sent: false, channel: "NONE", detail: "Prenotazione non confermata" };
  }
  if (booking.reminder_sent_at && !force) {
    return { sent: false, channel: "NONE", detail: "Promemoria già inviato" };
  }

  const msgData = {
    bookingId: booking.id,
    subject: booking.subject,
    title: booking.title,
    tutorName: booking.tutor_name,
    studentName: booking.student_name,
    studentEmail: booking.student_email,
    startTime: booking.start_time,
    endTime: booking.end_time,
    location: booking.location,
    amountCents: booking.amount_cents,
    googleEventLink: booking.google_event_link,
  };

  const defaultChat = process.env.TELEGRAM_DEFAULT_CHAT_ID?.trim() || null;
  const studentChat = booking.student_telegram_chat_id || defaultChat;
  const tutorChat = booking.tutor_telegram_chat_id || null;

  let telegramSent = false;
  let detail = "Promemoria registrato (configura Telegram per invio push su chat)";

  if (isTelegramConfigured() && (studentChat || tutorChat)) {
    if (studentChat) {
      const r = await sendTelegramMessage(
        studentChat,
        buildReminderMessage(msgData, "student")
      );
      if (r.ok) {
        telegramSent = true;
        detail = `Promemoria inviato su Telegram (chat ${studentChat}, msg #${r.messageId})`;
      } else {
        detail = `Errore Telegram: ${r.error}`;
      }
      await logNotification({
        bookingId: booking.id,
        channel: "TELEGRAM",
        kind: "REMINDER",
        recipient: `Studente (chat ${studentChat})`,
        status: r.ok ? "SENT" : "FAILED",
        detail,
      });
    }

    if (tutorChat && tutorChat !== studentChat) {
      const r = await sendTelegramMessage(
        tutorChat,
        buildReminderMessage(msgData, "tutor")
      );
      if (r.ok) telegramSent = true;
      await logNotification({
        bookingId: booking.id,
        channel: "TELEGRAM",
        kind: "REMINDER",
        recipient: `Tutor (chat ${tutorChat})`,
        status: r.ok ? "SENT" : "FAILED",
        detail: r.ok ? `Messaggio #${r.messageId}` : r.error ?? "Errore",
      });
    }
  } else {
    await logNotification({
      bookingId: booking.id,
      channel: "SYSTEM",
      kind: "REMINDER",
      recipient: booking.student_email,
      status: "SENT",
      detail,
    });
  }

  await query(`UPDATE bookings SET reminder_sent_at = NOW(), updated_at = NOW() WHERE id = $1`, [
    booking.id,
  ]);

  return {
    sent: true,
    channel: telegramSent ? "TELEGRAM" : "SYSTEM",
    detail,
  };
}

/** Rimborsa un pagamento arrivato quando lo slot era già di un altro studente. Idempotente. */
async function refundLatePayment(bookingId: string, paymentIntentId: string | null): Promise<boolean> {
  if (!paymentIntentId || !isStripeConfigured()) return false;
  try {
    await getStripe().refunds.create(
      { payment_intent: paymentIntentId },
      { idempotencyKey: `refund-late-${bookingId}` }
    );
    console.warn(`[booking] pagamento tardivo rimborsato: booking ${bookingId}`);
    return true;
  } catch (err) {
    console.error(`[booking] rimborso fallito per booking ${bookingId}`, err);
    return false;
  }
}
