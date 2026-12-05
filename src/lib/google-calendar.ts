import { BRAND } from "./brand";
import { query } from "./db";

const GOOGLE_AUTH_BASE = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export function isGoogleCalendarConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function getGoogleRedirectUri(appUrl?: string): string {
  if (process.env.GOOGLE_REDIRECT_URI?.trim()) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const base = (appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  return `${base}/api/google/callback`;
}

export function getGoogleAuthUrl(tutorId: string, appUrl?: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID non configurato");
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGoogleRedirectUri(appUrl),
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.events",
    access_type: "offline",
    prompt: "consent",
    state: tutorId,
  });
  return `${GOOGLE_AUTH_BASE}?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string, appUrl?: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Credenziali Google OAuth mancanti");
  }

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGoogleRedirectUri(appUrl),
      grant_type: "authorization_code",
    }),
  });

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description ?? data.error ?? "Scambio token Google fallito");
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiryDate: new Date(Date.now() + (data.expires_in ?? 3600) * 1000),
  };
}

async function getValidAccessToken(tutorId: string): Promise<string | null> {
  const { rows } = await query<{
    google_access_token: string | null;
    google_refresh_token: string | null;
    google_token_expiry: string | null;
  }>(
    `SELECT google_access_token, google_refresh_token, google_token_expiry
     FROM tutors WHERE id = $1`,
    [tutorId]
  );

  const row = rows[0];
  if (!row || (!row.google_access_token && !row.google_refresh_token)) {
    return null;
  }

  const expiresAt = row.google_token_expiry ? new Date(row.google_token_expiry).getTime() : 0;
  if (row.google_access_token && expiresAt > Date.now() + 60_000) {
    return row.google_access_token;
  }

  if (!row.google_refresh_token || !isGoogleCalendarConfigured()) {
    return row.google_access_token;
  }

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      refresh_token: row.google_refresh_token,
      grant_type: "refresh_token",
    }),
  });

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!res.ok || !data.access_token) {
    return null;
  }

  const newExpiry = new Date(Date.now() + (data.expires_in ?? 3600) * 1000);
  await query(
    `UPDATE tutors SET google_access_token = $1, google_token_expiry = $2 WHERE id = $3`,
    [data.access_token, newExpiry.toISOString(), tutorId]
  );

  return data.access_token;
}

export interface CalendarEventInput {
  tutorId: string;
  bookingId: string;
  subject: string;
  title: string;
  tutorName: string;
  studentName: string;
  studentEmail: string;
  studentNotes: string;
  location: string;
  startTime: string;
  endTime: string;
}

export async function createGoogleCalendarEvent(
  input: CalendarEventInput
): Promise<{ synced: boolean; eventId?: string; htmlLink?: string; reason?: string }> {
  const accessToken = await getValidAccessToken(input.tutorId);
  if (!accessToken) {
    return { synced: false, reason: "Tutor non ha ancora collegato Google Calendar" };
  }

  const summary = `${BRAND.name}: ${input.subject} — ${input.studentName}`;
  const description = [
    `Sessione di tutoring peer-to-peer prenotata su ${BRAND.name}.`,
    `Materia: ${input.subject}`,
    input.title ? `Argomento: ${input.title}` : "",
    `Tutor: ${input.tutorName}`,
    `Studente: ${input.studentName} (${input.studentEmail})`,
    input.studentNotes ? `Note studente: ${input.studentNotes}` : "",
    `ID Prenotazione: ${input.bookingId}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const res = await fetch(
      `${GOOGLE_CALENDAR_API}/calendars/primary/events?sendUpdates=all`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          summary,
          location: input.location,
          description,
          start: {
            dateTime: new Date(input.startTime).toISOString(),
            timeZone: BRAND.timezone,
          },
          end: {
            dateTime: new Date(input.endTime).toISOString(),
            timeZone: BRAND.timezone,
          },
          attendees: [{ email: input.studentEmail, displayName: input.studentName }],
          reminders: {
            useDefault: false,
            overrides: [
              { method: "popup", minutes: 30 },
              { method: "email", minutes: 60 },
            ],
          },
        }),
      }
    );

    const data = (await res.json()) as {
      id?: string;
      htmlLink?: string;
      error?: { message?: string };
    };

    if (!res.ok || !data.id) {
      return {
        synced: false,
        reason: data.error?.message ?? `Google Calendar API HTTP ${res.status}`,
      };
    }

    return { synced: true, eventId: data.id, htmlLink: data.htmlLink };
  } catch (err) {
    return {
      synced: false,
      reason: err instanceof Error ? err.message : "Errore connessione Google Calendar",
    };
  }
}

function toGoogleDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/**
 * Generates a direct "Add to Google Calendar" URL (works for any student even without OAuth).
 */
export function buildGoogleCalendarWebUrl(input: {
  subject: string;
  title?: string;
  tutorName: string;
  location: string;
  startTime: string;
  endTime: string;
}): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${BRAND.name}: ${input.subject} con ${input.tutorName}`,
    dates: `${toGoogleDate(input.startTime)}/${toGoogleDate(input.endTime)}`,
    details: [
      `Lezione di tutoring peer-to-peer su ${BRAND.name}`,
      input.title ? `Argomento: ${input.title}` : "",
      `Tutor: ${input.tutorName}`,
    ]
      .filter(Boolean)
      .join("\n"),
    location: input.location,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Generates a valid RFC 5545 .ics calendar file for Apple/Google/Outlook calendars.
 */
export function buildIcsContent(input: {
  bookingId: string;
  subject: string;
  title?: string;
  tutorName: string;
  studentName: string;
  location: string;
  startTime: string;
  endTime: string;
}): string {
  const escapeIcs = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

  const summary = escapeIcs(`${BRAND.name}: ${input.subject} con ${input.tutorName}`);
  const desc = escapeIcs(
    `Lezione di ${input.subject} con ${input.tutorName}${input.title ? ` — ${input.title}` : ""}`
  );
  const loc = escapeIcs(input.location);
  const dtStamp = toGoogleDate(new Date().toISOString());
  const dtStart = toGoogleDate(input.startTime);
  const dtEnd = toGoogleDate(input.endTime);

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${BRAND.name}//Peer Tutoring//IT`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:booking-${input.bookingId}@peerstudy.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${desc}`,
    `LOCATION:${loc}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Promemoria lezione tra 30 minuti",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
