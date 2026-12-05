import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnrichedBooking } from "@/lib/booking-service";
import { query } from "@/lib/db";
import {
  buildStudentConfirmationMessage,
  isTelegramConfigured,
  sendTelegramMessage,
} from "@/lib/telegram";
import { handleTelegramUpdate } from "@/lib/telegram-updates";
import { requireTutor } from "@/lib/tutor-auth";

const linkSchema = z.object({
  mode: z.enum(["poll", "manual_tutor", "manual_booking"]).default("poll"),
  tutorId: z.string().uuid().optional(),
  bookingId: z.string().uuid().optional(),
  chatId: z.string().trim().min(3).max(64).optional(),
});

/**
 * Supports linking Telegram both in production (webhook) and locally (poll getUpdates or manual chatId).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const parsed = linkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Parametri non validi." },
      { status: 400 }
    );
  }

  const { mode, tutorId, bookingId, chatId } = parsed.data;

  if (mode === "manual_tutor" && tutorId && chatId) {
    const denied = requireTutor(req, tutorId);
    if (denied) return denied;

    const { rows } = await query<{ id: string; name: string }>(
      `UPDATE tutors SET telegram_chat_id = $1 WHERE id = $2 RETURNING id, name`,
      [chatId, tutorId]
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "TUTOR_NOT_FOUND" }, { status: 404 });
    }
    let testSent = false;
    if (isTelegramConfigured()) {
      const r = await sendTelegramMessage(
        chatId,
        `✅ <b>Telegram collegato per il tutor ${rows[0].name}!</b>\nRiceverai qui conferme e promemoria automatici.`
      );
      testSent = r.ok;
    }
    return NextResponse.json({ ok: true, linked: true, testSent });
  }

  if (mode === "manual_booking" && bookingId && chatId) {
    await query(
      `UPDATE bookings SET student_telegram_chat_id = $1, updated_at = NOW() WHERE id = $2`,
      [chatId, bookingId]
    );
    const booking = await getEnrichedBooking(bookingId);
    let sent = false;
    if (booking && isTelegramConfigured()) {
      const r = await sendTelegramMessage(
        chatId,
        buildStudentConfirmationMessage({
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
        })
      );
      sent = r.ok;
      await query(
        `INSERT INTO notification_logs (booking_id, channel, kind, recipient, status, detail)
         VALUES ($1, 'TELEGRAM', 'CONFIRMATION', $2, $3, $4)`,
        [
          booking.id,
          `Studente (chat ${chatId})`,
          r.ok ? "SENT" : "FAILED",
          r.ok ? `Messaggio #${r.messageId}` : r.error ?? "Errore",
        ]
      );
    }
    return NextResponse.json({ ok: true, linked: true, sent });
  }

  // Poll Telegram getUpdates (great for localhost without public HTTPS webhook)
  if (!isTelegramConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: "TELEGRAM_NOT_CONFIGURED",
        message: "Imposta TELEGRAM_BOT_TOKEN in .env.local per sincronizzare il bot.",
      },
      { status: 400 }
    );
  }

  const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
  const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=25`);
  const data = (await res.json()) as {
    ok: boolean;
    result?: Array<{
      update_id?: number;
      message?: { chat?: { id?: number; first_name?: string; username?: string }; text?: string };
    }>;
    description?: string;
  };

  if (!data.ok || !data.result) {
    return NextResponse.json(
      { ok: false, message: data.description ?? "Errore Telegram getUpdates" },
      { status: 502 }
    );
  }

  let processed = 0;
  for (const upd of data.result) {
    const r = await handleTelegramUpdate(upd);
    if (r.handled) processed += 1;
  }

  return NextResponse.json({ ok: true, processed });
}
