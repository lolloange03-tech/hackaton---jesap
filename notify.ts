// B · Notifiche di JESAP Tutoring: conferma e promemoria via email (Resend) e Telegram,
// evento su Google Calendar. Ogni canale si spegne da solo se manca la sua variabile d'ambiente.
//
// Chi le chiama:
//   - safeNotify(details)     -> webhook Stripe e mock mode in POST /api/bookings, dopo confirmBooking
//   - sendReminder(details)   -> cron di A (/api/cron/reminders), 24 ore prima
//   - linkTelegramAndConfirm  -> webhook del bot (/start b<id>_<firma>)
//
// Regola d'oro: qui dentro nessun errore risale. Una notifica fallita finisce nei log,
// la prenotazione resta pagata e confermata.
import { pool } from "./db";
import { getBookingDetails, type BookingDetails } from "./bookings";
import { escapeHtml, sendTelegram, telegramDeepLink, type InlineButton } from "./telegram";
import { addToGoogleCalendar, BRAND, formatEuro, formatWhen, googleCalendarUrl, TZ, type Lesson } from "./calendar";

// ---------- Da BookingDetails (bookings.ts di A) a Lesson ----------

export function toLesson(d: BookingDetails): Lesson {
  return {
    bookingId: String(d.bookingId),
    subject: d.subject,
    tutorName: d.tutorName,
    tutorEmail: d.tutorEmail,
    studentName: d.studentName,
    studentEmail: d.studentEmail,
    startAt: new Date(d.startAt),
    endAt: new Date(d.endAt),
    priceCents: d.priceCents,
  };
}

/** Per GET /api/bookings/[id]: il link "Aggiungi a Google Calendar" (la route lo mostra solo se paid). */
export function calendarUrlFor(d: BookingDetails): string {
  return googleCalendarUrl(toLesson(d));
}

// ---------- Testi ----------

const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const hourFmt = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const longDay = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });

/** "oggi", "domani" oppure "lunedì 8 dicembre" (sempre in ora italiana). */
function dayWord(d: Date, now = new Date()): string {
  const day = dateKey.format(d);
  if (day === dateKey.format(now)) return "oggi";
  if (day === dateKey.format(new Date(now.getTime() + 86_400_000))) return "domani";
  return longDay.format(d);
}

function relative(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} minuti`;
  const h = Math.round(min / 60);
  return h === 1 ? "1 ora" : `${h} ore`;
}

function calendarButton(l: Lesson): InlineButton[][] {
  return [[{ text: "📅 Aggiungi a Google Calendar", url: googleCalendarUrl(l) }]];
}

function tgStudentConfirmation(l: Lesson): string {
  const ms = l.startAt.getTime() - Date.now();
  return [
    "✅ <b>Prenotazione confermata!</b>",
    "",
    `📚 <b>${escapeHtml(l.subject)}</b> con ${escapeHtml(l.tutorName)}`,
    `🗓 ${escapeHtml(formatWhen(l))}`,
    l.priceCents != null ? `💶 ${formatEuro(l.priceCents)} pagati` : null,
    "",
    ms <= 24 * 3_600_000
      ? `⏰ La lezione inizia tra ${relative(ms)}. Buono studio!`
      : "⏰ Ti scriverò qui un promemoria 24 ore prima della lezione.",
  ]
    .filter((x) => x !== null)
    .join("\n");
}

function tgTutorNewBooking(l: Lesson): string {
  return [
    "📥 <b>Nuova prenotazione</b>",
    "",
    `${escapeHtml(l.studentName)} ha prenotato <b>${escapeHtml(l.subject)}</b>`,
    `🗓 ${escapeHtml(formatWhen(l))}`,
    l.priceCents != null ? `💶 ${formatEuro(l.priceCents)}` : null,
  ]
    .filter((x) => x !== null)
    .join("\n");
}

function tgReminder(l: Lesson, otherName: string): string {
  return [
    "⏰ <b>Promemoria lezione</b>",
    "",
    `Tra ${relative(l.startAt.getTime() - Date.now())} hai lezione di <b>${escapeHtml(l.subject)}</b> con ${escapeHtml(otherName)}.`,
    `🗓 ${escapeHtml(formatWhen(l))}`,
    "",
    "Buono studio! 📚",
  ].join("\n");
}

function emailLayout(title: string, rows: [string, string][], extraHtml = ""): string {
  const tr = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7280">${escapeHtml(k)}</td><td style="padding:6px 0;font-weight:600">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#111827">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:12px;padding:28px">
<div style="font-size:13px;color:#6b7280;margin-bottom:8px">${escapeHtml(BRAND)}</div>
<h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(title)}</h1>
<table style="border-collapse:collapse;font-size:15px">${tr}</table>
${extraHtml}
<p style="font-size:12px;color:#9ca3af;margin-top:28px">Ripetizioni tra studenti, pensate dagli studenti.</p>
</div></body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:22px 0 0"><a href="${escapeHtml(href)}" style="background:#111827;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;display:inline-block;font-size:14px">${escapeHtml(label)}</a></p>`;
}

// ---------- Email (Resend, solo fetch) ----------
// Senza dominio verificato Resend consegna solo all'email del proprio account: per la demo usate quella.

async function sendEmail(to: string, subject: string, html: string): Promise<"sent" | "disabled"> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[email] RESEND_API_KEY mancante: "${subject}" non inviata`);
    return "disabled";
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || `${BRAND} <onboarding@resend.dev>`,
      to: [to],
      subject,
      html,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return "sent";
}

function studentConfirmationEmail(d: BookingDetails, l: Lesson) {
  const tg = d.studentTelegramChatId ? null : telegramDeepLink(d.bookingId);
  return {
    subject: `Prenotazione confermata: ${l.subject}, ${dayWord(l.startAt)} alle ${hourFmt.format(l.startAt)}`,
    html: emailLayout(
      "Prenotazione confermata ✅",
      [
        ["Materia", l.subject],
        ["Tutor", l.tutorName],
        ["Quando", formatWhen(l)],
        ["Pagato", formatEuro(l.priceCents ?? 0)],
      ],
      button(googleCalendarUrl(l), "📅 Aggiungi a Google Calendar") +
        (tg
          ? `<p style="font-size:14px;margin-top:18px">Vuoi conferma e promemoria anche su Telegram? <a href="${escapeHtml(tg)}">Collega il bot</a>.</p>`
          : `<p style="font-size:14px;margin-top:18px">Ti ricorderemo la lezione 24 ore prima.</p>`),
    ),
  };
}

function tutorNewBookingEmail(d: BookingDetails, l: Lesson) {
  return {
    subject: `Nuova prenotazione: ${l.subject}, ${dayWord(l.startAt)} alle ${hourFmt.format(l.startAt)}`,
    html: emailLayout("Hai una nuova prenotazione 📥", [
      ["Studente", `${d.studentName} (${d.studentEmail})`],
      ["Materia", l.subject],
      ["Quando", formatWhen(l)],
      ["Incasso", formatEuro(l.priceCents ?? 0)],
    ]),
  };
}

function reminderEmail(l: Lesson) {
  return {
    subject: `Promemoria: ${dayWord(l.startAt)} alle ${hourFmt.format(l.startAt)} hai lezione di ${l.subject} con ${l.tutorName}`,
    html: emailLayout(
      "Promemoria lezione ⏰",
      [
        ["Materia", l.subject],
        ["Tutor", l.tutorName],
        ["Quando", formatWhen(l)],
      ],
      button(googleCalendarUrl(l), "📅 Apri in Google Calendar"),
    ),
  };
}

// ---------- Esecuzione parallela con log, senza mai lanciare ----------

async function runAll(context: string, tasks: [string, () => Promise<unknown>][]): Promise<void> {
  const results = await Promise.allSettled(tasks.map(([, fn]) => fn()));
  results.forEach((r, i) => {
    const name = tasks[i][0];
    if (r.status === "fulfilled") console.log(`[notify] ${context} · ${name}: ${String(r.value ?? "ok")}`);
    else console.error(`[notify] ${context} · ${name}: ERRORE`, r.reason);
  });
}

// ---------- API usate dal resto dell'app ----------

/**
 * Prenotazione appena pagata (confirmBooking ha restituito i dettagli).
 * Il webhook Stripe la chiama solo per eventi nuovi e confirmBooking restituisce null
 * se la prenotazione era già pagata: niente doppie notifiche. Non lancia mai.
 */
export async function safeNotify(d: BookingDetails | null): Promise<void> {
  if (!d) return;
  try {
    const l = toLesson(d);
    const ctx = `conferma #${d.bookingId}`;
    const tasks: [string, () => Promise<unknown>][] = [
      ["email studente", () => {
        const m = studentConfirmationEmail(d, l);
        return sendEmail(d.studentEmail, m.subject, m.html);
      }],
      ["email tutor", () => {
        const m = tutorNewBookingEmail(d, l);
        return sendEmail(d.tutorEmail, m.subject, m.html);
      }],
      ["google calendar", () => addToGoogleCalendar(l)],
    ];
    // Studente che ha già collegato Telegram con una prenotazione precedente: conferma subito.
    if (d.studentTelegramChatId)
      tasks.push(["telegram studente", () => sendTelegram(d.studentTelegramChatId!, tgStudentConfirmation(l), calendarButton(l))]);
    if (d.tutorTelegramChatId)
      tasks.push(["telegram tutor", () => sendTelegram(d.tutorTelegramChatId!, tgTutorNewBooking(l), calendarButton(l))]);
    await runAll(ctx, tasks);
  } catch (e) {
    console.error("[notify] safeNotify", e);
  }
}

/** Alias, nel caso qualche file chiami ancora il nome della guida. */
export const sendBookingConfirmation = safeNotify;

/** Promemoria: lo chiama il cron di A per ogni prenotazione pagata che inizia entro 24 ore. Non lancia mai. */
export async function sendReminder(d: BookingDetails): Promise<void> {
  try {
    const l = toLesson(d);
    const tasks: [string, () => Promise<unknown>][] = [
      ["email studente", () => {
        const m = reminderEmail(l);
        return sendEmail(d.studentEmail, m.subject, m.html);
      }],
    ];
    if (d.studentTelegramChatId)
      tasks.push(["telegram studente", () => sendTelegram(d.studentTelegramChatId!, tgReminder(l, l.tutorName), calendarButton(l))]);
    if (d.tutorTelegramChatId)
      tasks.push(["telegram tutor", () => sendTelegram(d.tutorTelegramChatId!, tgReminder(l, l.studentName))]);
    await runAll(`promemoria #${d.bookingId}`, tasks);
  } catch (e) {
    console.error("[notify] sendReminder", e);
  }
}

/**
 * /start dal bot: salva la chat sullo studente della prenotazione (users.telegram_chat_id)
 * e manda subito la conferma. Da quel momento le prenotazioni successive arrivano da sole.
 */
export async function linkTelegramAndConfirm(
  bookingId: number,
  chatId: number,
): Promise<"ok" | "not_found" | "not_paid"> {
  const { rows } = await pool.query<{ status: string; student_id: string }>(
    "SELECT status, student_id FROM bookings WHERE id = $1",
    [bookingId],
  );
  if (!rows[0]) return "not_found";
  if (rows[0].status !== "paid") return "not_paid";
  await pool.query("UPDATE users SET telegram_chat_id = $1 WHERE id = $2", [String(chatId), rows[0].student_id]);
  const d = await getBookingDetails(pool, bookingId);
  if (!d) return "not_found";
  const l = toLesson(d);
  await sendTelegram(chatId, tgStudentConfirmation(l), calendarButton(l));
  return "ok";
}
