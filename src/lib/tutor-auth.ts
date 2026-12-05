import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";

/**
 * Accesso tutor tramite link segreto personale.
 *
 * - La chiave di ogni tutor è HMAC-SHA256(TUTOR_AUTH_SECRET, tutorId): non serve
 *   nessuna colonna nel database. Cambiando TUTOR_AUTH_SECRET si invalidano
 *   tutti i link e tutte le sessioni.
 * - Aprendo il link (/api/tutor-session/login?t=<id>&k=<chiave>) si riceve un
 *   cookie httpOnly valido 30 giorni.
 * - Con DEMO_MODE=true i controlli sono disattivati (selettore tutor aperto per
 *   la presentazione).
 */

export const TUTOR_SESSION_COOKIE = "tutor_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const DEV_FALLBACK_SECRET = "dev-only-tutor-auth-secret-change-me";

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE?.trim() === "true";
}

function getSecret(): string | null {
  const secret = process.env.TUTOR_AUTH_SECRET?.trim();
  if (secret) return secret;
  // In sviluppo locale si usa un segreto fisso; in produzione è obbligatorio.
  return process.env.NODE_ENV === "production" ? null : DEV_FALLBACK_SECRET;
}

export function isTutorAuthConfigured(): boolean {
  return getSecret() !== null;
}

export function computeTutorKey(tutorId: string): string | null {
  const secret = getSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update(`tutor-access:v1:${tutorId}`).digest("base64url");
}

export function verifyTutorKey(tutorId: string, key: string): boolean {
  const expected = computeTutorKey(tutorId);
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function buildTutorAccessLink(appUrl: string, tutorId: string): string | null {
  const key = computeTutorKey(tutorId);
  if (!key) return null;
  return `${appUrl}/api/tutor-session/login?t=${encodeURIComponent(tutorId)}&k=${encodeURIComponent(key)}`;
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** ID del tutor autenticato tramite cookie, oppure null. */
export function getSessionTutorId(req: Request): string | null {
  const raw = readCookie(req, TUTOR_SESSION_COOKIE);
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  const tutorId = raw.slice(0, dot);
  const key = raw.slice(dot + 1);
  return verifyTutorKey(tutorId, key) ? tutorId : null;
}

const cookieBase = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
});

export function setTutorSessionCookie(res: NextResponse, tutorId: string): boolean {
  const key = computeTutorKey(tutorId);
  if (!key) return false;
  res.cookies.set(TUTOR_SESSION_COOKIE, `${tutorId}.${key}`, {
    ...cookieBase(),
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return true;
}

export function clearTutorSessionCookie(res: NextResponse): void {
  res.cookies.set(TUTOR_SESSION_COOKIE, "", { ...cookieBase(), maxAge: 0 });
}

/** true se la richiesta può agire come questo tutor (sempre true in modalità demo). */
export function canActAsTutor(req: Request, tutorId: string | null | undefined): boolean {
  if (isDemoMode()) return true;
  return Boolean(tutorId) && getSessionTutorId(req) === tutorId;
}

/**
 * Restituisce una risposta di errore se la richiesta NON è autorizzata a
 * gestire il tutor indicato, altrimenti null.
 */
export function requireTutor(req: Request, tutorId: string | null | undefined): NextResponse | null {
  if (isDemoMode()) return null;

  if (!isTutorAuthConfigured()) {
    return NextResponse.json(
      {
        error: "TUTOR_AUTH_NOT_CONFIGURED",
        message: "Accesso tutor non configurato: imposta TUTOR_AUTH_SECRET sul server.",
      },
      { status: 503 }
    );
  }

  const sessionTutorId = getSessionTutorId(req);
  if (!sessionTutorId) {
    return NextResponse.json(
      {
        error: "UNAUTHENTICATED",
        message: "Accedi con il tuo link personale da tutor per continuare.",
      },
      { status: 401 }
    );
  }

  if (!tutorId || sessionTutorId !== tutorId) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Non puoi gestire il profilo di un altro tutor." },
      { status: 403 }
    );
  }

  return null;
}

/** Come requireTutor, ma partendo da uno slot. Se lo slot non esiste restituisce null (gestisce il chiamante). */
export async function requireSlotOwner(req: Request, slotId: string): Promise<NextResponse | null> {
  if (isDemoMode()) return null;
  const { rows } = await query<{ tutor_id: string }>(`SELECT tutor_id FROM slots WHERE id = $1`, [
    slotId,
  ]);
  if (!rows[0]) return null;
  return requireTutor(req, rows[0].tutor_id);
}

/** Come requireTutor, ma partendo da una prenotazione. Se non esiste restituisce null (gestisce il chiamante). */
export async function requireBookingOwner(
  req: Request,
  bookingId: string
): Promise<NextResponse | null> {
  if (isDemoMode()) return null;
  const { rows } = await query<{ tutor_id: string }>(
    `SELECT s.tutor_id FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE b.id = $1`,
    [bookingId]
  );
  if (!rows[0]) return null;
  return requireTutor(req, rows[0].tutor_id);
}
