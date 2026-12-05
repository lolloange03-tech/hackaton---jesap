import { NextResponse } from "next/server";
import { getEnrichedBooking } from "@/lib/booking-service";
import { query } from "@/lib/db";
import { buildStudentConfirmationMessage, sendTelegramMessage } from "@/lib/telegram";

interface TelegramUpdate {
  update_id?: number;
  message?: {
    chat?: { id?: number; first_name?: string; username?: string };
    text?: string;
  };
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<{
  handled: boolean;
  kind?: string;
}> {
  const chatId = update.message?.chat?.id ? String(update.message.chat.id) : null;
  const text = update.message?.text?.trim() ?? "";

  if (!chatId || !text) {
    return { handled: false };
  }

  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const token = parts[1]?.trim();

    // Case 1: Student deep-link `/start bk_<token>`
    if (token?.startsWith("bk_")) {
      const { rows } = await query<{ id: string }>(
        `UPDATE bookings
         SET student_telegram_chat_id = $1, updated_at = NOW()
         WHERE telegram_link_token = $2
         RETURNING id`,
        [chatId, token]
      );

      if (rows[0]) {
        const booking = await getEnrichedBooking(rows[0].id);
        if (booking) {
          const msg = buildStudentConfirmationMessage({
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
          });
          const res = await sendTelegramMessage(chatId, msg);
          await query(
            `INSERT INTO notification_logs (booking_id, channel, kind, recipient, status, detail)
             VALUES ($1, 'TELEGRAM', 'CONFIRMATION', $2, $3, $4)`,
            [
              booking.id,
              `Studente (chat ${chatId})`,
              res.ok ? "SENT" : "FAILED",
              res.ok
                ? `Bot collegato e conferma inviata (#${res.messageId})`
                : res.error ?? "Errore invio",
            ]
          );
          return { handled: true, kind: "student_linked" };
        }
      }
    }

    // Case 2: Tutor deep-link `/start tut_<token>`
    if (token?.startsWith("tut_")) {
      const { rows } = await query<{ id: string; name: string }>(
        `UPDATE tutors
         SET telegram_chat_id = $1
         WHERE telegram_link_token = $2
         RETURNING id, name`,
        [chatId, token]
      );

      if (rows[0]) {
        await sendTelegramMessage(
          chatId,
          `✅ <b>Notifiche Tutor attive per ${rows[0].name}!</b>\n\nRiceverai qui una notifica automatica ogni volta che uno studente prenota un tuo slot, più i promemoria prima di ogni lezione.`
        );
        return { handled: true, kind: "tutor_linked" };
      }
    }

    // Generic /start welcome
    await sendTelegramMessage(
      chatId,
      `👋 <b>Benvenuto sul bot PeerStudy!</b>\n\nIl tuo Chat ID è: <code>${chatId}</code>\nPuoi usarlo nella piattaforma per ricevere conferme istantanee e promemoria automatici delle tue lezioni.`
    );
    return { handled: true, kind: "welcome" };
  }

  return { handled: false };
}

export async function POST(req: Request) {
  try {
    const update = (await req.json()) as TelegramUpdate;
    const result = await handleTelegramUpdate(update);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("POST /api/webhooks/telegram error:", err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
