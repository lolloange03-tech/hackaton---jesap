import type { BookingDetails } from "./bookings";

/**
 * Conferma automatica dopo il pagamento. Chiamata DOPO il commit: un errore qui
 * non deve mai annullare una prenotazione già pagata.
 *
 * TODO(B): email (Resend), Telegram (bot), Google Calendar (evento per tutor + studente).
 */
export async function sendBookingConfirmation(d: BookingDetails): Promise<void> {
  const when = new Date(d.startAt).toLocaleString("it-IT", { timeZone: "Europe/Rome" });
  const text = `✅ Prenotazione confermata: ${d.subject} con ${d.tutorName}, ${when}.`;
  console.log(`[notify] -> ${d.studentEmail} / ${d.tutorEmail}: ${text}`);

  // Esempio Telegram (bonus 4 punti):
  // if (process.env.TELEGRAM_BOT_TOKEN && d.studentTelegramChatId) {
  //   await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
  //     method: "POST",
  //     headers: { "Content-Type": "application/json" },
  //     body: JSON.stringify({ chat_id: d.studentTelegramChatId, text }),
  //   });
  // }
}

export async function safeNotify(d: BookingDetails | null) {
  if (!d) return;
  try {
    await sendBookingConfirmation(d);
  } catch (err) {
    console.error("[notify] invio conferma fallito", err);
  }
}
