import type Stripe from "stripe";
import { withTransaction } from "@/lib/db";
import { confirmBooking, releaseBooking, type BookingDetails } from "@/lib/bookings";
import { safeNotify } from "@/lib/notify";
import { stripe } from "@/lib/stripe";

/**
 * POST /api/stripe/webhook
 * - Verifica la firma (STRIPE_WEBHOOK_SECRET) sul body RAW.
 * - Idempotente: l'event.id viene inserito in stripe_events NELLA STESSA transazione
 *   dell'aggiornamento; un evento duplicato viene riconosciuto e ignorato (200).
 */
export async function POST(req: Request) {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET)
    return new Response("Stripe non configurato", { status: 500 });

  const payload = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response("Firma mancante", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.warn("[webhook] firma non valida", err);
    return new Response("Firma non valida", { status: 400 });
  }

  let confirmed: BookingDetails | null = null;
  const duplicate = await withTransaction(async (db) => {
    const inserted = await db.query(
      `INSERT INTO stripe_events (event_id, type) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [event.id, event.type],
    );
    if (inserted.rowCount === 0) return true;

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        const bookingId = Number(session.metadata?.booking_id);
        if (bookingId && session.payment_status === "paid") confirmed = await confirmBooking(db, bookingId);
        break;
      }
      case "checkout.session.expired": {
        const bookingId = Number(event.data.object.metadata?.booking_id);
        if (bookingId) await releaseBooking(db, bookingId, "expired");
        break;
      }
      case "checkout.session.async_payment_failed": {
        const bookingId = Number(event.data.object.metadata?.booking_id);
        if (bookingId) await releaseBooking(db, bookingId, "failed");
        break;
      }
    }
    return false;
  });

  if (duplicate) {
    console.log(`[webhook] evento duplicato ignorato: ${event.id}`);
    return Response.json({ received: true, duplicate: true });
  }
  await safeNotify(confirmed);
  return Response.json({ received: true });
}
