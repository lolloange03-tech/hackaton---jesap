import { NextResponse } from "next/server";
import {
  clearTutorSessionCookie,
  getSessionTutorId,
  isDemoMode,
  isTutorAuthConfigured,
} from "@/lib/tutor-auth";

/** Stato della sessione tutor corrente (usato dalla dashboard). */
export async function GET(req: Request) {
  return NextResponse.json({
    demoMode: isDemoMode(),
    authConfigured: isTutorAuthConfigured(),
    tutorId: getSessionTutorId(req),
  });
}

/** Logout: cancella il cookie di sessione. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  clearTutorSessionCookie(res);
  return res;
}
