import { isFromTelegram, sendTelegram, verifyTelegramLinkToken } from "@/lib/telegram";
import { linkTelegramAndConfirm } from "@/lib/notify";

/**
 * POST /api/telegram/webhook -> Telegram lo chiama a ogni messaggio al bot.
 * Registrato una volta con setWebhook (secret_token = TELEGRAM_WEBHOOK_SECRET).
 * - "/start b<id>_<firma>": collega la chat allo studente e manda la conferma.
 * - qualsiasi altro messaggio: benvenuto.
 * Risponde sempre 200 (tranne 401 senza segreto): altrimenti Telegram ripete lo stesso update all'infinito.
 */
export const dynamic = "force-dynamic";

type Update = { message?: { chat?: { id?: number }; text?: string } };

const WELCOME =
  "Ciao! 👋 Sono il bot di <b>JESAP Tutoring</b>.\n" +
  "Qui ricevi la conferma e il promemoria delle tue lezioni.\n\n" +
  "Dopo aver prenotato, premi «Ricevi conferma e promemoria su Telegram» nella pagina di conferma.";

export async function POST(req: Request) {
  if (!isFromTelegram(req)) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const update = (await req.json().catch(() => null)) as Update | null;
  const chatId = update?.message?.chat?.id;
  const text = update?.message?.text?.trim();
  if (!chatId || !text) return Response.json({ ok: true });

  try {
    const [command, token] = text.split(/\s+/, 2);
    if (command === "/start" && token) {
      const bookingId = verifyTelegramLinkToken(token);
      const result = bookingId ? await linkTelegramAndConfirm(bookingId, chatId) : "not_found";
      if (result === "not_found")
        await sendTelegram(
          chatId,
          "Questo link non è valido. Riapri la pagina di conferma della prenotazione e premi di nuovo il pulsante Telegram.",
        );
      else if (result === "not_paid")
        await sendTelegram(chatId, "Il pagamento non risulta ancora completato. Riprova tra qualche secondo.");
    } else {
      await sendTelegram(chatId, WELCOME);
    }
  } catch (err) {
    console.error("[telegram] webhook", err);
  }
  return Response.json({ ok: true });
}
