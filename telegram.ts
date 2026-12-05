// B · Bot Telegram: invio messaggi, deep link firmati, verifica del webhook.
// Nessuna dipendenza esterna: solo fetch e node:crypto.
// Variabili: TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME (senza @), TELEGRAM_WEBHOOK_SECRET.
import { createHmac, timingSafeEqual } from "node:crypto";

const API = "https://api.telegram.org";
const SIG_LEN = 12;

export type InlineButton = { text: string; url: string };

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function secret(): string | null {
  return process.env.TELEGRAM_WEBHOOK_SECRET || null;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function telegramEnabled(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME && secret());
}

/** Invia un messaggio HTML. Senza TELEGRAM_BOT_TOKEN non fa nulla (come il mock mode di Stripe). */
export async function sendTelegram(
  chatId: number | string,
  html: string,
  buttons?: InlineButton[][],
): Promise<"sent" | "disabled"> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log("[telegram] TELEGRAM_BOT_TOKEN mancante: messaggio non inviato");
    return "disabled";
  }
  const res = await fetch(`${API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    // Il corpo della risposta di Telegram non contiene il token: si può loggare.
    const body = await res.text().catch(() => "");
    throw new Error(`Telegram sendMessage ${res.status}: ${body.slice(0, 200)}`);
  }
  return "sent";
}

function sign(bookingId: number): string {
  const s = secret();
  if (!s) throw new Error("TELEGRAM_WEBHOOK_SECRET mancante");
  return createHmac("sha256", s).update(`tg:${bookingId}`).digest("base64url").slice(0, SIG_LEN);
}

/**
 * Parametro di /start: "b<bookingId>_<firma>" (Telegram accetta max 64 caratteri A-Z a-z 0-9 _ -).
 * La firma HMAC impedisce di inventarsi il link di un'altra prenotazione.
 */
export function telegramLinkToken(bookingId: number): string {
  return `b${bookingId}_${sign(bookingId)}`;
}

/** Restituisce il bookingId se il token è integro, altrimenti null. */
export function verifyTelegramLinkToken(token: string): number | null {
  if (!secret()) return null;
  const m = /^b(\d{1,15})_([A-Za-z0-9_-]{12})$/.exec(token);
  if (!m) return null;
  const bookingId = Number(m[1]);
  return safeEqual(m[2], sign(bookingId)) ? bookingId : null;
}

/** Link t.me che apre il bot con la prenotazione già collegata. null se Telegram non è configurato. */
export function telegramDeepLink(bookingId: number): string | null {
  if (!telegramEnabled()) return null;
  const username = process.env.TELEGRAM_BOT_USERNAME!.replace(/^@/, "");
  return `https://t.me/${username}?start=${telegramLinkToken(bookingId)}`;
}

/** Il webhook arriva davvero da Telegram? (header impostato con setWebhook ... secret_token) */
export function isFromTelegram(req: Request): boolean {
  const s = secret();
  const header = req.headers.get("x-telegram-bot-api-secret-token");
  return Boolean(s && header && safeEqual(header, s));
}
