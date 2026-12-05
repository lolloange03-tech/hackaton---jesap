import { NextResponse } from "next/server";
import { getGoogleAuthUrl, isGoogleCalendarConfigured } from "@/lib/google-calendar";
import { getAppUrl } from "@/lib/stripe";
import { canActAsTutor } from "@/lib/tutor-auth";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tutorId = searchParams.get("tutorId")?.trim();

  if (!tutorId) {
    return NextResponse.json(
      { error: "MISSING_TUTOR_ID", message: "Parametro tutorId obbligatorio." },
      { status: 400 }
    );
  }

  if (!canActAsTutor(req, tutorId)) {
    return NextResponse.redirect(`${getAppUrl(req)}/tutor?gcal=error&reason=unauthorized`);
  }

  if (!isGoogleCalendarConfigured()) {
    const appUrl = getAppUrl(req);
    return NextResponse.redirect(
      `${appUrl}/tutor?tutorId=${encodeURIComponent(tutorId)}&gcal=not_configured`
    );
  }

  const authUrl = getGoogleAuthUrl(tutorId, getAppUrl(req));
  return NextResponse.redirect(authUrl);
}
