import { pool, withTransaction } from "@/lib/db";
import {
  CHECKOUT_EXPIRES_MINUTES,
  SlotNotFoundError,
  attachCheckoutSession,
  confirmBooking,
  holdSlot,
  releaseBooking,
} from "@/lib/bookings";
import { apiError, isEmail, nonEmpty } from "@/lib/http";
import { safeNotify } from "@/lib/notify";
import { appUrl, stripe } from "@/lib/stripe";

/**
 * POST /api/bookings -> blocca lo slot e restituisce l'URL di pagamento.
 * Body: { slotId, name, email }
 * 201 { bookingId, checkoutUrl } | 409 SLOT_TAKEN | 404 SLOT_NOT_FOUND | 400 | 502 PAYMENT_UNAVAILABLE
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return apiError(400, "INVALID_JSON", "Richiesta non valida.");
  const slotId = Number(body.slotId);
  const { name, email } = body;
  if (!Number.isInteger(slotId) || slotId <= 0) return apiError(400, "INVALID_SLOT", "Slot non valido.");
  if (!nonEmpty(name) || !isEmail(email))
    return apiError(400, "INVALID_STUDENT", "Inserisci nome ed email validi.");

  let hold;
  try {
    hold = await holdSlot(slotId, name, email);
  } catch (err) {
    if (err instanceof SlotNotFoundError) return apiError(404, "SLOT_NOT_FOUND", "Questo slot non esiste.");
    throw err;
  }
  if (!hold)
    return apiError(409, "SLOT_TAKEN", "Questo slot è appena stato prenotato da un altro studente. Scegline un altro.");

  const base = appUrl(req);

  // Mock mode (nessuna chiave Stripe): simula subito il pagamento riuscito.
  if (!stripe) {
    const details = await withTransaction((db) => confirmBooking(db, hold.bookingId));
    await safeNotify(details);
    return Response.json(
      { bookingId: hold.bookingId, checkoutUrl: `${base}/booking/success?booking=${hold.bookingId}&mock=1` },
      { status: 201 },
    );
  }

  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: email,
        client_reference_id: String(hold.bookingId),
        metadata: { booking_id: String(hold.bookingId) },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: hold.priceCents,
              product_data: {
                name: `Lezione: ${hold.subject}`,
                description: new Date(hold.startAt).toLocaleString("it-IT", { timeZone: "Europe/Rome" }),
              },
            },
          },
        ],
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_EXPIRES_MINUTES * 60,
        success_url: `${base}/booking/success?booking=${hold.bookingId}`,
        cancel_url: `${base}/booking/cancel?booking=${hold.bookingId}`,
      },
      { idempotencyKey: `booking-${hold.bookingId}` },
    );
    await attachCheckoutSession(hold.bookingId, session.id);
    return Response.json({ bookingId: hold.bookingId, checkoutUrl: session.url }, { status: 201 });
  } catch (err) {
    console.error("[bookings] creazione Checkout Session fallita", err);
    await releaseBooking(pool, hold.bookingId, "failed");
    return apiError(502, "PAYMENT_UNAVAILABLE", "Il pagamento non è disponibile in questo momento. Riprova tra poco.");
  }
}
