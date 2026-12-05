import { NextResponse } from "next/server";
import { z } from "zod";
import { BRAND } from "@/lib/brand";
import { releaseBookingSlot } from "@/lib/booking-service";
import { query, withTransaction } from "@/lib/db";
import { formatSlotRange } from "@/lib/format";
import { getAppUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import { requireSlotOwner, requireTutor } from "@/lib/tutor-auth";

const createBookingSchema = z.object({
  slotId: z.string().uuid("ID slot non valido"),
  studentName: z.string().trim().min(2, "Inserisci il tuo nome e cognome").max(100),
  studentEmail: z.string().trim().email("Inserisci un indirizzo email valido"),
  studentNotes: z.string().trim().max(400).optional().default(""),
  studentTelegramChatId: z.string().trim().max(64).optional().nullable(),
});

class BookingConflictError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const tutorId = searchParams.get("tutorId")?.trim();
    const slotId = searchParams.get("slotId")?.trim();

    // Mai restituire tutte le prenotazioni senza filtro
    if (!tutorId && !slotId) {
      return NextResponse.json(
        { error: "MISSING_FILTER", message: "Specifica tutorId o slotId." },
        { status: 400 }
      );
    }

    // Solo il tutor proprietario (o la modalità demo) può vedere i dati degli studenti
    const denied = tutorId ? requireTutor(req, tutorId) : await requireSlotOwner(req, slotId!);
    if (denied) return denied;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (tutorId) {
      params.push(tutorId);
      conditions.push(`s.tutor_id = $${params.length}`);
    }
    if (slotId) {
      params.push(slotId);
      conditions.push(`b.slot_id = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const { rows } = await query(
      `
      SELECT
        b.id, b.slot_id, b.student_name, b.student_email, b.student_notes,
        b.student_telegram_chat_id, b.status,
        b.amount_cents, b.currency, b.google_event_id, b.google_event_link,
        b.confirmation_sent_at, b.reminder_sent_at, b.failure_reason,
        b.created_at, b.updated_at,
        s.subject, s.title, s.mode, s.location, s.start_time, s.end_time,
        t.id AS tutor_id, t.name AS tutor_name
      FROM bookings b
      JOIN slots s ON s.id = b.slot_id
      JOIN tutors t ON t.id = s.tutor_id
      ${where}
      ORDER BY b.created_at DESC
      LIMIT 100
      `,
      params
    );

    return NextResponse.json({ bookings: rows });
  } catch (err) {
    console.error("GET /api/bookings error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Errore nel caricamento delle prenotazioni" },
      { status: 500 }
    );
  }
}

/**
 * Concurrency-safe booking endpoint.
 * Defense-in-depth anti-double-booking:
 * 1. PostgreSQL ACID transaction with SELECT ... FOR UPDATE row-level lock on `slots`.
 * 2. Partial unique index `uq_bookings_active_slot` on bookings(slot_id) WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED').
 * Under 20 parallel requests for the same slot, strictly 1 succeeds (201) and 19 receive 409 Conflict.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Payload JSON non valido." },
      { status: 400 }
    );
  }

  const parsed = createBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Compila tutti i campi obbligatori.",
      },
      { status: 400 }
    );
  }

  const { slotId, studentName, studentEmail, studentNotes, studentTelegramChatId } = parsed.data;

  let lockedBooking: {
    bookingId: string;
    telegramLinkToken: string;
    subject: string;
    title: string;
    tutorName: string;
    startTime: string;
    endTime: string;
    priceCents: number;
  };

  try {
    lockedBooking = await withTransaction(async (client) => {
      // Layer 1: Exclusive row-level lock on the target slot
      const { rows } = await client.query<{
        id: string;
        tutor_id: string;
        subject: string;
        title: string;
        start_time: string;
        end_time: string;
        price_cents: number;
        status: string;
        held_until: string | null;
        tutor_name: string;
      }>(
        `
        SELECT s.id, s.tutor_id, s.subject, s.title, s.start_time, s.end_time,
               s.price_cents, s.status, s.held_until, t.name AS tutor_name
        FROM slots s
        JOIN tutors t ON t.id = s.tutor_id
        WHERE s.id = $1
        FOR UPDATE OF s
        `,
        [slotId]
      );

      const slot = rows[0];
      if (!slot) {
        throw new BookingConflictError("SLOT_NOT_FOUND", "Lo slot selezionato non esiste.", 404);
      }

      // Auto-release expired hold atomically inside the lock
      const isExpiredHold =
        slot.status === "HELD" &&
        slot.held_until !== null &&
        new Date(slot.held_until).getTime() < Date.now();

      if (isExpiredHold) {
        await client.query(
          `UPDATE bookings
           SET status = 'EXPIRED', updated_at = NOW()
           WHERE slot_id = $1 AND status = 'PENDING_PAYMENT'`,
          [slotId]
        );
        await client.query(
          `UPDATE slots SET status = 'AVAILABLE', held_until = NULL WHERE id = $1`,
          [slotId]
        );
        slot.status = "AVAILABLE";
      }

      if (slot.status !== "AVAILABLE") {
        throw new BookingConflictError(
          "SLOT_ALREADY_TAKEN",
          "Ops! Questo slot è già stato prenotato o è in corso di pagamento da un altro studente. Scegli un altro orario disponibile.",
          409
        );
      }

      // Hold the slot (BRAND.slotHoldMinutes, > Stripe Checkout expiry) while payment completes
      await client.query(
        `
        UPDATE slots
        SET status = 'HELD',
            held_until = NOW() + ($2 || ' minutes')::interval
        WHERE id = $1
        `,
        [slotId, String(BRAND.slotHoldMinutes)]
      );

      // Layer 2: Partial unique index `uq_bookings_active_slot` guarantees DB-level uniqueness
      const { rows: inserted } = await client.query<{
        id: string;
        telegram_link_token: string;
      }>(
        `
        INSERT INTO bookings (
          slot_id, student_name, student_email, student_notes,
          student_telegram_chat_id, status, amount_cents, currency
        )
        VALUES ($1, $2, $3, $4, $5, 'PENDING_PAYMENT', $6, 'eur')
        RETURNING id, telegram_link_token
        `,
        [
          slotId,
          studentName,
          studentEmail.toLowerCase(),
          studentNotes,
          studentTelegramChatId || null,
          slot.price_cents,
        ]
      );

      return {
        bookingId: inserted[0].id,
        telegramLinkToken: inserted[0].telegram_link_token,
        subject: slot.subject,
        title: slot.title,
        tutorName: slot.tutor_name,
        startTime: slot.start_time,
        endTime: slot.end_time,
        priceCents: slot.price_cents,
      };
    });
  } catch (err) {
    if (err instanceof BookingConflictError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status }
      );
    }

    // Map PostgreSQL unique violation (23505) on uq_bookings_active_slot to 409 Conflict
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        {
          error: "SLOT_ALREADY_TAKEN",
          message:
            "Ops! Questo slot è appena stato prenotato da un altro studente. Scegli un altro orario disponibile.",
        },
        { status: 409 }
      );
    }

    console.error("POST /api/bookings DB error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Errore interno durante la prenotazione." },
      { status: 500 }
    );
  }

  // Create Stripe Checkout Session OUTSIDE the DB lock
  const appUrl = getAppUrl(req);

  if (isStripeConfigured()) {
    try {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: studentEmail.toLowerCase(),
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60, // Stripe minimum 30m
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: lockedBooking.priceCents,
              product_data: {
                name: `${lockedBooking.subject} — Tutor ${lockedBooking.tutorName}`,
                description: `${formatSlotRange(
                  lockedBooking.startTime,
                  lockedBooking.endTime
                )}${lockedBooking.title ? ` · ${lockedBooking.title}` : ""}`,
              },
            },
          },
        ],
        metadata: {
          bookingId: lockedBooking.bookingId,
          slotId,
        },
        payment_intent_data: {
          metadata: {
            bookingId: lockedBooking.bookingId,
            slotId,
          },
        },
        success_url: `${appUrl}/booking/${lockedBooking.bookingId}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appUrl}/booking/${lockedBooking.bookingId}?cancelled=1`,
      });

      await query(
        `UPDATE bookings SET stripe_checkout_session_id = $1 WHERE id = $2`,
        [session.id, lockedBooking.bookingId]
      );

      return NextResponse.json(
        {
          bookingId: lockedBooking.bookingId,
          checkoutUrl: session.url,
          stripeSessionId: session.id,
          mode: "stripe_test",
        },
        { status: 201 }
      );
    } catch (err) {
      console.error("Stripe Checkout Session creation failed:", err);
      await releaseBookingSlot(lockedBooking.bookingId, {
        status: "PAYMENT_FAILED",
        reason: "Errore nella creazione della sessione di pagamento Stripe.",
      });
      return NextResponse.json(
        {
          error: "STRIPE_ERROR",
          message:
            "Impossibile avviare il pagamento con Stripe in questo momento. Lo slot è stato rilasciato, riprova.",
        },
        { status: 502 }
      );
    }
  }

  // Built-in Local Stripe Test Simulator (when STRIPE_SECRET_KEY is not yet configured)
  const localSessionId = `cs_local_${lockedBooking.bookingId.replace(/-/g, "").slice(0, 16)}`;
  await query(`UPDATE bookings SET stripe_checkout_session_id = $1 WHERE id = $2`, [
    localSessionId,
    lockedBooking.bookingId,
  ]);

  return NextResponse.json(
    {
      bookingId: lockedBooking.bookingId,
      checkoutUrl: `/checkout/${lockedBooking.bookingId}`,
      stripeSessionId: localSessionId,
      mode: "local_simulator",
    },
    { status: 201 }
  );
}
