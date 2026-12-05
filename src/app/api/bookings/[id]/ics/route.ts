import { NextResponse } from "next/server";
import { getEnrichedBooking } from "@/lib/booking-service";
import { buildIcsContent } from "@/lib/google-calendar";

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

  const ics = buildIcsContent({
    bookingId: booking.id,
    subject: booking.subject,
    title: booking.title,
    tutorName: booking.tutor_name,
    studentName: booking.student_name,
    location: booking.location,
    startTime: booking.start_time,
    endTime: booking.end_time,
  });

  const slug = booking.subject
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="lezione-${slug || "tutoring"}.ics"`,
    },
  });
}
