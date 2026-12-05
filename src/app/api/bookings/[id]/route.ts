import { NextResponse } from "next/server";
import { getEnrichedBooking, releaseBookingSlot } from "@/lib/booking-service";
import { query } from "@/lib/db";
import { buildGoogleCalendarWebUrl } from "@/lib/google-calendar";
import { getTelegramDeepLink, isTelegramConfigured } from "@/lib/telegram";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const booking = await getEnrichedBooking(id);

  if (!booking) {
    return NextResponse.json(
      { error: "BOOKING_NOT_FOUND", message: "Prenotazione non trovata." },
      { status: 404 }
    );
  }

  const { rows: notifications } = await query(
    `SELECT id, channel, kind, recipient, status, detail, created_at
     FROM notification_logs
     WHERE booking_id = $1
     ORDER BY created_at DESC`,
    [id]
  );

  const googleCalendarWebUrl = buildGoogleCalendarWebUrl({
    subject: booking.subject,
    title: booking.title,
    tutorName: booking.tutor_name,
    location: booking.location,
    startTime: booking.start_time,
    endTime: booking.end_time,
  });

  return NextResponse.json({
    booking,
    notifications,
    links: {
      googleCalendarWebUrl,
      icsUrl: `/api/bookings/${booking.id}/ics`,
      telegramDeepLink: getTelegramDeepLink(booking.telegram_link_token),
      telegramConfigured: isTelegramConfigured(),
    },
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const result = await releaseBookingSlot(id, {
    status: "CANCELLED",
    reason: "Pagamento annullato dallo studente.",
  });

  return NextResponse.json(result);
}
