import { NextResponse } from "next/server";
import { sendBookingReminder } from "@/lib/booking-service";
import { query } from "@/lib/db";
import { requireBookingOwner } from "@/lib/tutor-auth";

/**
 * Triggers automatic lesson reminders.
 * - With `{ bookingId }` -> sends reminder for that specific confirmed booking (live demo / tutor dashboard button).
 * - Without `bookingId`  -> finds all confirmed bookings starting within the next 24h without reminder_sent_at and notifies them.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      force?: boolean;
    };

    if (body.bookingId) {
      const denied = await requireBookingOwner(req, body.bookingId);
      if (denied) return denied;

      const result = await sendBookingReminder(body.bookingId, Boolean(body.force));
      return NextResponse.json({ ok: true, count: result.sent ? 1 : 0, results: [result] });
    }

    // Invio di massa (cron): protetto da CRON_SECRET (header Authorization: Bearer <CRON_SECRET>).
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
      return NextResponse.json(
        { error: "UNAUTHORIZED", message: "Invio promemoria di massa non autorizzato." },
        { status: 401 }
      );
    }

    const { rows } = await query<{ id: string }>(
      `
      SELECT b.id
      FROM bookings b
      JOIN slots s ON s.id = b.slot_id
      WHERE b.status = 'CONFIRMED'
        AND b.reminder_sent_at IS NULL
        AND s.start_time > NOW()
        AND s.start_time <= NOW() + INTERVAL '24 hours'
      ORDER BY s.start_time ASC
      `
    );

    const results = [];
    for (const row of rows) {
      const r = await sendBookingReminder(row.id, false);
      results.push({ bookingId: row.id, ...r });
    }

    return NextResponse.json({
      ok: true,
      count: results.filter((r) => r.sent).length,
      results,
    });
  } catch (err) {
    console.error("POST /api/reminders/run error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Errore nell'invio dei promemoria." },
      { status: 500 }
    );
  }
}
