import type { NextRequest } from "next/server";
import { pool } from "@/lib/db";
import { releaseBooking } from "@/lib/bookings";
import { apiError } from "@/lib/http";
import { stripe } from "@/lib/stripe";

/**
 * POST /api/bookings/:id/cancel -> lo studente torna indietro da Stripe: libera subito lo slot.
 * Prima fa scadere la Checkout Session, così non si può più pagare uno slot già liberato.
 */
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/bookings/[id]/cancel">) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return apiError(400, "INVALID_ID", "Prenotazione non valida.");

  const { rows } = await pool.query<{ status: string; stripe_session_id: string | null }>(
    "SELECT status, stripe_session_id FROM bookings WHERE id = $1",
    [id],
  );
  if (!rows[0]) return apiError(404, "NOT_FOUND", "Prenotazione non trovata.");
  if (rows[0].status !== "pending") return Response.json({ status: rows[0].status });

  if (stripe && rows[0].stripe_session_id) {
    try {
      await stripe.checkout.sessions.expire(rows[0].stripe_session_id);
    } catch {
      // La sessione è già completata o scaduta: lascia decidere al webhook.
      const s = await stripe.checkout.sessions.retrieve(rows[0].stripe_session_id);
      if (s.status === "complete")
        return apiError(409, "ALREADY_PAID", "Il pagamento risulta già completato.");
    }
  }
  await releaseBooking(pool, id, "cancelled");
  return Response.json({ status: "cancelled" });
}
