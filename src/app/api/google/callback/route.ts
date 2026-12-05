import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { exchangeCodeForTokens } from "@/lib/google-calendar";
import { getAppUrl } from "@/lib/stripe";
import { canActAsTutor } from "@/lib/tutor-auth";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const tutorId = searchParams.get("state");
  const error = searchParams.get("error");
  const appUrl = getAppUrl(req);

  if (error || !code || !tutorId) {
    return NextResponse.redirect(
      `${appUrl}/tutor?gcal=error&reason=${encodeURIComponent(error ?? "missing_code")}`
    );
  }

  // Il "state" contiene solo il tutorId: accettiamo il collegamento solo se
  // chi torna da Google è davvero quel tutor (cookie di sessione).
  if (!canActAsTutor(req, tutorId)) {
    return NextResponse.redirect(`${appUrl}/tutor?gcal=error&reason=unauthorized`);
  }

  try {
    const tokens = await exchangeCodeForTokens(code, appUrl);
    await query(
      `
      UPDATE tutors
      SET google_access_token = $1,
          google_refresh_token = COALESCE($2, google_refresh_token),
          google_token_expiry = $3
      WHERE id = $4
      `,
      [tokens.accessToken, tokens.refreshToken, tokens.expiryDate.toISOString(), tutorId]
    );

    return NextResponse.redirect(
      `${appUrl}/tutor?tutorId=${encodeURIComponent(tutorId)}&gcal=connected`
    );
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return NextResponse.redirect(
      `${appUrl}/tutor?tutorId=${encodeURIComponent(tutorId)}&gcal=error`
    );
  }
}
