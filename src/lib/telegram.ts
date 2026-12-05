import { BRAND } from "./brand";
import { formatEur, formatSlotRange } from "./format";

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

export function getTelegramBotUsername(): string | null {
  const raw = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim();
  if (!raw) return null;
  return raw.replace(/^@/, "");
}

export function getTelegramDeepLink(token: string): string | null {
  const username = getTelegramBotUsername();
  if (!username) return null;
  return `https://t.me/${username}?start=${encodeURIComponent(token)}`;
}

export async function sendTelegramMessage(
  chatId: string,
  text: string
): Promise<{ ok: boolean; error?: string; messageId?: number }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN non configurato" };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    const data = (await res.json()) as {
      ok: boolean;
      description?: string;
      result?: { message_id?: number };
    };

    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description ?? `HTTP ${res.status}` };
    }
    return { ok: true, messageId: data.result?.message_id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Errore di rete Telegram",
    };
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export interface BookingMessageData {
  bookingId: string;
  subject: string;
  title: string;
  tutorName: string;
  studentName: string;
  studentEmail: string;
  startTime: string;
  endTime: string;
  location: string;
  amountCents: number;
  googleEventLink?: string | null;
}

export function buildStudentConfirmationMessage(d: BookingMessageData): string {
  const lines = [
    `✅ <b>Prenotazione confermata — ${escapeHtml(BRAND.name)}</b>`,
    ``,
    `📚 <b>Materia:</b> ${escapeHtml(d.subject)}`,
    d.title ? `📝 <b>Argomento:</b> ${escapeHtml(d.title)}` : "",
    `👩‍🏫 <b>Tutor:</b> ${escapeHtml(d.tutorName)}`,
    `🗓 <b>Quando:</b> ${escapeHtml(formatSlotRange(d.startTime, d.endTime))}`,
    `📍 <b>Dove:</b> ${escapeHtml(d.location)}`,
    `💳 <b>Pagato:</b> ${escapeHtml(formatEur(d.amountCents))}`,
    d.googleEventLink ? `\n📅 <a href="${d.googleEventLink}">Apri su Google Calendar</a>` : "",
    ``,
    `Ti invieremo un promemoria automatico prima della lezione!`,
  ];
  return lines.filter((l) => l !== "").join("\n");
}

export function buildTutorConfirmationMessage(d: BookingMessageData): string {
  const lines = [
    `🎉 <b>Nuova lezione prenotata — ${escapeHtml(BRAND.name)}</b>`,
    ``,
    `👤 <b>Studente:</b> ${escapeHtml(d.studentName)} (${escapeHtml(d.studentEmail)})`,
    `📚 <b>Materia:</b> ${escapeHtml(d.subject)}`,
    `🗓 <b>Quando:</b> ${escapeHtml(formatSlotRange(d.startTime, d.endTime))}`,
    `📍 <b>Dove:</b> ${escapeHtml(d.location)}`,
    `💰 <b>Incasso confermato:</b> ${escapeHtml(formatEur(d.amountCents))}`,
    d.googleEventLink ? `\n📅 <a href="${d.googleEventLink}">Evento su Google Calendar</a>` : "",
  ];
  return lines.filter((l) => l !== "").join("\n");
}

export function buildReminderMessage(d: BookingMessageData, role: "student" | "tutor"): string {
  const heading =
    role === "student"
      ? `⏰ <b>Promemoria lezione in arrivo!</b>`
      : `⏰ <b>Promemoria tutor: lezione in arrivo!</b>`;
  const counterpart =
    role === "student"
      ? `👩‍🏫 <b>Tutor:</b> ${escapeHtml(d.tutorName)}`
      : `👤 <b>Studente:</b> ${escapeHtml(d.studentName)}`;

  return [
    heading,
    ``,
    `📚 <b>Materia:</b> ${escapeHtml(d.subject)}`,
    counterpart,
    `🗓 <b>Orario:</b> ${escapeHtml(formatSlotRange(d.startTime, d.endTime))}`,
    `📍 <b>Luogo/Link:</b> ${escapeHtml(d.location)}`,
    d.googleEventLink ? `\n📅 <a href="${d.googleEventLink}">Dettagli su Google Calendar</a>` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
