import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getAppUrl } from "@/lib/stripe";
import { setTutorSessionCookie, verifyTutorKey } from "@/lib/tutor-auth";

/**
 * Link di accesso personale del tutor: /api/tutor-session/login?t=<tutorId>&k=<chiave>
 * Se la chiave è valida imposta il cookie di sessione e apre la dashboard.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tutorId = searchParams.get("t")?.trim() ?? "";
  const key = searchParams.get("k")?.trim() ?? "";
  const appUrl = getAppUrl(req);
  const invalid = () => NextResponse.redirect(`${appUrl}/tutor?access=invalid`);

  if (!tutorId || !key || !verifyTutorKey(tutorId, key)) {
    return invalid();
  }

  try {
    const { rows } = await query<{ id: string }>(`SELECT id FROM tutors WHERE id = $1`, [tutorId]);
    if (!rows[0]) return invalid();
  } catch (err) {
    console.error("GET /api/tutor-session/login error:", err);
    return invalid();
  }

  const res = NextResponse.redirect(`${appUrl}/tutor?tutorId=${encodeURIComponent(tutorId)}`);
  setTutorSessionCookie(res, tutorId);
  return res;
}
