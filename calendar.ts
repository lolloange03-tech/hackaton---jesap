// B · Google Calendar.
// 1) googleCalendarUrl: link "Aggiungi a Google Calendar" (nessuna configurazione, funziona sempre).
// 2) addToGoogleCalendar: crea l'evento in automatico quando la prenotazione è pagata.
//    Due modi, scelti dalle variabili d'ambiente (se non c'è nessuna delle due, non fa nulla):
//    a) CONSIGLIATO · account Google del team (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN):
//       l'evento va nel calendario del team e lo studente (e il tutor, se c'è la sua email)
//       riceve l'invito: la lezione compare nel suo Google Calendar.
//    b) service account (GOOGLE_SERVICE_ACCOUNT_JSON + GOOGLE_CALENDAR_ID): l'evento va solo
//       nel calendario condiviso del team (Google non permette ai service account di invitare).
// Nessuna dipendenza esterna: solo fetch e node:crypto.
import { createHash, createSign } from "node:crypto";

export const TZ = "Europe/Rome";
export const BRAND = "JESAP Tutoring";

/** Quello che serve per descrivere una lezione. notify.ts lo costruisce da BookingDetails. */
export type Lesson = {
  bookingId: string;
  subject: string;
  tutorName: string;
  studentName: string;
  studentEmail?: string;
  tutorEmail?: string;
  startAt: Date;
  endAt: Date;
  priceCents?: number;
  location?: string; // aula o link della videochiamata, se esiste
};

const dayFmt = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const timeFmt = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const euroFmt = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

/** "venerdì 5 dicembre, 15:00–16:00" (sempre ora italiana, anche se Vercel gira in UTC) */
export function formatWhen(l: Lesson): string {
  return `${dayFmt.format(l.startAt)}, ${timeFmt.format(l.startAt)}–${timeFmt.format(l.endAt)}`;
}

export function formatEuro(cents: number): string {
  return euroFmt.format(cents / 100);
}

function gcalDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); // 20261205T140000Z
}

export function googleCalendarUrl(l: Lesson): string {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `Lezione di ${l.subject} con ${l.tutorName}`,
    dates: `${gcalDate(l.startAt)}/${gcalDate(l.endAt)}`,
    details: `Tutor: ${l.tutorName}\nStudente: ${l.studentName}\nPrenotazione n. ${l.bookingId} su ${BRAND}`,
    ctz: TZ,
  });
  if (l.location) p.set("location", l.location);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

// ---------- Credenziali Google ----------

type ServiceAccount = { client_email: string; private_key: string };
type GoogleAuth =
  | { kind: "user"; clientId: string; clientSecret: string; refreshToken: string }
  | { kind: "service"; sa: ServiceAccount };

function serviceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw || !process.env.GOOGLE_CALENDAR_ID) return null;
  try {
    const j = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!j.client_email || !j.private_key) return null;
    return { client_email: j.client_email, private_key: j.private_key.replace(/\\n/g, "\n") };
  } catch {
    console.error("[calendar] GOOGLE_SERVICE_ACCOUNT_JSON non è un JSON valido");
    return null;
  }
}

function googleAuth(): GoogleAuth | null {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REFRESH_TOKEN) {
    return {
      kind: "user",
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      refreshToken: GOOGLE_REFRESH_TOKEN,
    };
  }
  const sa = serviceAccount();
  return sa ? { kind: "service", sa } : null;
}

/** "user", "service" oppure null se Google Calendar non è configurato. */
export function calendarMode(): GoogleAuth["kind"] | null {
  return googleAuth()?.kind ?? null;
}

/** JWT firmato RS256 per lo scambio OAuth del service account. Esportato per i test. */
export function buildAssertion(sa: ServiceAccount, nowSec: number): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/calendar.events",
    aud: "https://oauth2.googleapis.com/token",
    iat: nowSec,
    exp: nowSec + 3600,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key).toString("base64url");
  return `${unsigned}.${sig}`;
}

let cachedToken: { kind: GoogleAuth["kind"]; value: string; exp: number } | null = null;

async function accessToken(auth: GoogleAuth): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.kind === auth.kind && cachedToken.exp - 60 > now) return cachedToken.value;
  const body =
    auth.kind === "user"
      ? new URLSearchParams({
          grant_type: "refresh_token",
          client_id: auth.clientId,
          client_secret: auth.clientSecret,
          refresh_token: auth.refreshToken,
        })
      : new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion: buildAssertion(auth.sa, now),
        });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(8000),
  });
  // La risposta d'errore di Google non contiene segreti (es. {"error":"invalid_grant"}): si può loggare.
  if (!res.ok) throw new Error(`Google token ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { kind: auth.kind, value: j.access_token, exp: now + j.expires_in };
  return j.access_token;
}

// ---------- Evento automatico ----------

/**
 * Id evento deterministico (Google accetta solo caratteri 0-9 e a-v).
 * Se il webhook Stripe arriva due volte, il secondo inserimento riceve 409:
 * niente evento doppio e niente secondo invito.
 */
export function calendarEventId(bookingId: string): string {
  return "bk" + createHash("sha256").update(bookingId).digest("hex").slice(0, 30);
}

/** Corpo dell'evento. Esportato per i test. */
export function buildEvent(l: Lesson, withAttendees: boolean) {
  const attendees = withAttendees
    ? [
        l.studentEmail ? { email: l.studentEmail, displayName: l.studentName } : null,
        l.tutorEmail ? { email: l.tutorEmail, displayName: l.tutorName } : null,
      ].filter((a): a is { email: string; displayName: string } => a !== null)
    : [];
  return {
    id: calendarEventId(l.bookingId),
    summary: `📚 ${l.subject} · ${l.tutorName} con ${l.studentName}`,
    description: [
      `Lezione di ${l.subject}`,
      `Tutor: ${l.tutorName}`,
      `Studente: ${l.studentName}`,
      l.priceCents != null ? `Prezzo: ${formatEuro(l.priceCents)} (pagato)` : null,
      `Prenotazione n. ${l.bookingId} su ${BRAND}`,
    ]
      .filter(Boolean)
      .join("\n"),
    ...(l.location ? { location: l.location } : {}),
    start: { dateTime: l.startAt.toISOString(), timeZone: TZ },
    end: { dateTime: l.endAt.toISOString(), timeZone: TZ },
    ...(attendees.length ? { attendees, guestsCanModify: false, guestsCanInviteOthers: false } : {}),
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 60 }] },
  };
}

export async function addToGoogleCalendar(l: Lesson): Promise<"created" | "exists" | "disabled"> {
  const auth = googleAuth();
  if (!auth) return "disabled";
  const token = await accessToken(auth);
  const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID || "primary");
  const invite = auth.kind === "user";
  // sendUpdates=all: Google manda l'email d'invito agli invitati (studente e tutor).
  const qs = invite ? "?sendUpdates=all" : "";
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events${qs}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(buildEvent(l, invite)),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 409) return "exists";
  if (!res.ok) throw new Error(`Google Calendar ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return "created";
}
