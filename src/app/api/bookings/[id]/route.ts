import type { NextRequest } from "next/server";
import { pool } from "@/lib/db";
import { getBookingDetails } from "@/lib/bookings";
import { apiError } from "@/lib/http";

/** GET /api/bookings/:id -> stato della prenotazione (la pagina di successo fa polling finché arriva il webhook). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/bookings/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return apiError(400, "INVALID_ID", "Prenotazione non valida.");
  const status = await pool.query<{ status: string }>("SELECT status FROM bookings WHERE id = $1", [id]);
  if (status.rowCount === 0) return apiError(404, "NOT_FOUND", "Prenotazione non trovata.");
  const d = await getBookingDetails(pool, id);
  return Response.json({
    status: status.rows[0].status,
    subject: d?.subject,
    tutorName: d?.tutorName,
    startAt: d?.startAt,
    endAt: d?.endAt,
    priceCents: d?.priceCents,
  });
}
