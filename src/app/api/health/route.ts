import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { isGoogleCalendarConfigured } from "@/lib/google-calendar";
import { isStripeConfigured } from "@/lib/stripe";
import { getTelegramBotUsername, isTelegramConfigured } from "@/lib/telegram";

export async function GET() {
  try {
    const { rows } = await query<{ now: string }>("SELECT NOW()::text AS now");
    return NextResponse.json({
      ok: true,
      db: "connected",
      timestamp: rows[0]?.now,
      integrations: {
        stripe: isStripeConfigured() ? "stripe_test" : "local_simulator",
        telegram: isTelegramConfigured(),
        telegramBotUsername: getTelegramBotUsername(),
        googleCalendar: isGoogleCalendarConfigured(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        db: "error",
        error: err instanceof Error ? err.message : "Database unreachable",
      },
      { status: 503 }
    );
  }
}
