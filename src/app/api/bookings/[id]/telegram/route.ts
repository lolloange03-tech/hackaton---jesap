import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnrichedBooking } from "@/lib/booking-service";
import { query } from "@/lib/db";
import {
  buildStudentConfirmationMessage,
  isTelegramConfigured,
  sendTelegramMessage,
} from "@/lib/telegram";

const schema = z.object({
  chatId: z.string().trim().min(2, "Inserisci un Chat ID Telegram valido").max(64),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const booking = await getEnrichedBooking(id);
  if (!booking) {
    return NextResponse.json({ error: "Prenotazione non trovata" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Chat ID non valido" },
      { status: 400 }
    );
  }

  const { chatId } = parsed.data;
  await query(
    `UPDATE bookings SET student_telegram_chat_id = $1, updated_at = NOW() WHERE id = $2`,
    [chatId, id]
  );

  if (!isTelegramConfigured()) {
    await query(
      `INSERT INTO notification_logs (booking_id, channel, kind, recipient, status, detail)
       VALUES ($1, 'TELEGRAM', 'CONFIRMATION', $2, 'SKIPPED', 'Chat ID salvato (imposta TELEGRAM_BOT_TOKEN per invio reale)')`,
      [id, `Studente (chat ${chatId})`]
    );
    return NextResponse.json({
      ok: true,
      sent: false,
      message: "Chat ID salvato! Aggiungi TELEGRAM_BOT_TOKEN in .env.local per ricevere i messaggi live.",
    });
  }

  const sent = await sendTelegramMessage(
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

  await query(
    `INSERT INTO notification_logs (booking_id, channel, kind, recipient, status, detail)
     VALUES ($1, 'TELEGRAM', 'CONFIRMATION', $2, $3, $4)`,
    [
      id,
      `Studente (chat ${chatId})`,
      sent.ok ? "SENT" : "FAILED",
      sent.ok ? `Messaggio #${sent.messageId}` : sent.error ?? "Errore Telegram",
    ]
  );

  return NextResponse.json(
    {
      ok: sent.ok,
      sent: sent.ok,
      message: sent.ok
        ? "Conferma inviata subito su Telegram!"
        : `Impossibile inviare su Telegram: ${sent.error}`,
    },
    { status: sent.ok ? 200 : 502 }
  );
}
