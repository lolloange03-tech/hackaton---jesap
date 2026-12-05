import { NextResponse } from "next/server";
import { z } from "zod";
import {
  confirmBookingIdempotent,
  getEnrichedBooking,
  releaseBookingSlot,
} from "@/lib/booking-service";
import { query } from "@/lib/db";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

const verifySchema = z.object({
  sessionId: z.string().optional(),
  action: z.enum(["succeed", "decline", "cancel"]).optional(),
  cardLast4: z.string().optional(),
  eventId: z.string().optional(),
});

export async function POST(
  req: Request,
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

  let payload: z.infer<typeof verifySchema> = {};
  try {
    const raw = await req.json();
    const parsed = verifySchema.safeParse(raw);
    if (parsed.success) payload = parsed.data;
  } catch {
    // allow empty body
  }

  // Case A: Real Stripe Test Mode verification (covers redirect before webhook delivery)
  if (isStripeConfigured()) {
    // Sicurezza: si verifica SOLO la sessione Stripe creata per questa prenotazione.
    // Un sessionId mandato dal browser potrebbe essere quello (pagato) di un'altra prenotazione.
    const sessionId = booking.stripe_checkout_session_id;
    if (payload.sessionId && sessionId && payload.sessionId !== sessionId) {
      return NextResponse.json(
        { error: "SESSION_MISMATCH", message: "La sessione di pagamento non corrisponde a questa prenotazione." },
        { status: 400 }
      );
    }
    if (!sessionId) {
      return NextResponse.json(
        { error: "MISSING_SESSION", message: "Sessione Stripe mancante." },
        { status: 400 }
      );
    }

    try {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(sessionId);

      if (session.payment_status === "paid") {
        const res = await confirmBookingIdempotent(id, {
          paymentIntentId:
            typeof session.payment_intent === "string"
              ? session.payment_intent
              : session.payment_intent?.id ?? null,
          source: "stripe_session_verify",
        });
        return NextResponse.json({
          status: res.booking?.status ?? "CONFIRMED",
          alreadyConfirmed: res.alreadyConfirmed,
          refunded: res.refunded ?? false,
          booking: res.booking,
        });
      }

      if (session.status === "expired") {
        await releaseBookingSlot(id, {
          status: "EXPIRED",
          reason: "Sessione di pagamento scaduta.",
        });
        return NextResponse.json({ status: "EXPIRED" });
      }

      return NextResponse.json({
        status: booking.status,
        paymentStatus: session.payment_status,
      });
    } catch (err) {
      console.error("Stripe session verify error:", err);
      return NextResponse.json(
        { error: "STRIPE_VERIFY_ERROR", message: "Impossibile verificare il pagamento Stripe." },
        { status: 502 }
      );
    }
  }

  // Case B: Built-in Local Stripe Test Simulator (runs exact same idempotent DB pipeline)
  const action = payload.action ?? "succeed";
  const eventId =
    payload.eventId ??
    `evt_local_${action}_${booking.id.replace(/-/g, "").slice(0, 12)}`;

  if (action === "cancel") {
    await releaseBookingSlot(id, {
      status: "CANCELLED",
      reason: "Checkout annullato dallo studente — slot nuovamente disponibile.",
    });
    return NextResponse.json({ status: "CANCELLED", released: true });
  }

  if (action === "decline") {
    await query(
      `INSERT INTO stripe_events (event_id, event_type) VALUES ($1, 'payment_intent.payment_failed') ON CONFLICT (event_id) DO NOTHING`,
      [eventId]
    );
    await releaseBookingSlot(id, {
      status: "PAYMENT_FAILED",
      reason:
        "Carta rifiutata dalla banca emittente (codice Stripe: card_declined). Lo slot è stato rilasciato: puoi riprovare con un'altra carta.",
    });
    return NextResponse.json(
      {
        error: "CARD_DECLINED",
        status: "PAYMENT_FAILED",
        message:
          "Carta rifiutata (card_declined). Nessun addebito effettuato e lo slot è stato rilasciato.",
      },
      { status: 402 }
    );
  }

  // Record idempotent event
  await query(
    `INSERT INTO stripe_events (event_id, event_type) VALUES ($1, 'checkout.session.completed') ON CONFLICT (event_id) DO NOTHING`,
    [eventId]
  );

  const confirmed = await confirmBookingIdempotent(id, {
    paymentIntentId: `pi_local_${booking.id.replace(/-/g, "").slice(0, 14)}`,
    source: `local_stripe_test_${payload.cardLast4 ?? "4242"}`,
  });

  return NextResponse.json({
    status: confirmed.booking?.status ?? "CONFIRMED",
    alreadyConfirmed: confirmed.alreadyConfirmed,
    refunded: confirmed.refunded ?? false,
    booking: confirmed.booking,
  });
}
