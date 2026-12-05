import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { confirmBookingIdempotent, releaseBookingSlot } from "@/lib/booking-service";
import { query } from "@/lib/db";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

/**
 * Idempotent Stripe Webhook Handler.
 * Deduplicates duplicate webhook deliveries using PostgreSQL PRIMARY KEY on `stripe_events(event_id)`.
 * Handles:
 * - checkout.session.completed -> confirms booking, marks slot BOOKED, triggers Telegram + Google Calendar
 * - checkout.session.expired   -> releases slot back to AVAILABLE
 * - payment_intent.payment_failed -> records decline reason & releases slot
 */
export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  // Webhook non firmati ammessi SOLO in sviluppo locale (o se abilitati esplicitamente)
  const allowUnsigned =
    process.env.NODE_ENV !== "production" ||
    process.env.ALLOW_UNSIGNED_STRIPE_WEBHOOKS === "true";

  let event: {
    id: string;
    type: string;
    data: { object: Record<string, unknown> };
  };

  if (isStripeConfigured() && webhookSecret) {
    if (!signature) {
      return NextResponse.json(
        { error: "MISSING_SIGNATURE", message: "Header stripe-signature mancante." },
        { status: 400 }
      );
    }
    try {
      const stripe = getStripe();
      const verified = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
      event = verified as unknown as typeof event;
    } catch (err) {
      console.error("Stripe webhook signature verification failed:", err);
      return NextResponse.json(
        { error: "INVALID_SIGNATURE", message: "Firma webhook Stripe non valida." },
        { status: 400 }
      );
    }
  } else if (!allowUnsigned) {
    return NextResponse.json(
      { error: "WEBHOOK_NOT_CONFIGURED", message: "Webhook Stripe non configurato." },
      { status: 503 }
    );
  } else {
    // Local testing / unsigned webhook fallback (solo sviluppo)
    try {
      const parsed = JSON.parse(rawBody) as Partial<typeof event>;
      if (!parsed.id || !parsed.type || !parsed.data?.object) {
        return NextResponse.json(
          { error: "INVALID_EVENT", message: "Evento webhook non valido (richiesti id, type, data.object)." },
          { status: 400 }
        );
      }
      event = parsed as typeof event;
    } catch {
      return NextResponse.json(
        { error: "INVALID_JSON", message: "Payload webhook non valido." },
        { status: 400 }
      );
    }
  }

  // Idempotency guard: INSERT ... ON CONFLICT DO NOTHING on event_id PRIMARY KEY
  const dedupe = await query<{ event_id: string }>(
    `INSERT INTO stripe_events (event_id, event_type)
     VALUES ($1, $2)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id`,
    [event.id, event.type]
  );

  if (dedupe.rowCount === 0) {
    return NextResponse.json({
      received: true,
      duplicate: true,
      eventId: event.id,
      message: "Evento Stripe già elaborato (idempotenza garantita).",
    });
  }

  const obj = event.data.object;
  const metadata = (obj.metadata as Record<string, string> | undefined) ?? {};
  const bookingId = metadata.bookingId;

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = obj as unknown as Stripe.Checkout.Session;
        const targetBookingId = bookingId ?? (await findBookingIdBySession(session.id));
        if (targetBookingId) {
          await confirmBookingIdempotent(targetBookingId, {
            paymentIntentId:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : session.payment_intent?.id ?? null,
            source: "stripe_webhook",
          });
        }
        break;
      }

      case "checkout.session.expired": {
        const session = obj as unknown as Stripe.Checkout.Session;
        const targetBookingId = bookingId ?? (await findBookingIdBySession(session.id));
        if (targetBookingId) {
          await releaseBookingSlot(targetBookingId, {
            status: "EXPIRED",
            reason: "Sessione Stripe scaduta — slot rilasciato automaticamente.",
          });
        }
        break;
      }

      case "payment_intent.payment_failed": {
        const pi = obj as unknown as Stripe.PaymentIntent;
        const lastError =
          pi.last_payment_error?.message ?? "Carta rifiutata durante il pagamento.";
        if (bookingId) {
          await releaseBookingSlot(bookingId, {
            status: "PAYMENT_FAILED",
            reason: lastError,
          });
        }
        break;
      }

      default:
        break;
    }
  } catch (err) {
    // Se l'elaborazione fallisce, togliamo l'evento dai "già elaborati"
    // così il retry automatico di Stripe lo riprocessa (l'elaborazione è idempotente).
    console.error("Stripe webhook processing failed:", err);
    await query(`DELETE FROM stripe_events WHERE event_id = $1`, [event.id]);
    return NextResponse.json(
      { error: "PROCESSING_FAILED", message: "Errore nell'elaborazione dell'evento." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    received: true,
    duplicate: false,
    eventId: event.id,
    type: event.type,
  });
}

async function findBookingIdBySession(sessionId?: string): Promise<string | null> {
  if (!sessionId) return null;
  const { rows } = await query<{ id: string }>(
    `SELECT id FROM bookings WHERE stripe_checkout_session_id = $1`,
    [sessionId]
  );
  return rows[0]?.id ?? null;
}
