import type { NextRequest } from "next/server";
import { pool } from "@/lib/db";
import { apiError, isEmail } from "@/lib/http";

/**
 * GET /api/tutor/dashboard?email=... -> slot del tutor con stato e studente, più statistiche.
 * NB: nessuna autenticazione (hackathon). TODO: magic link o password se avanza tempo.
 */
export async function GET(req: NextRequest) {
  const email = req.nextUrl.searchParams.get("email");
  if (!isEmail(email)) return apiError(400, "INVALID_EMAIL", "Inserisci un'email valida.");

  const tutor = await pool.query("SELECT id, name, email FROM users WHERE email = lower($1)", [email]);
  if (!tutor.rows[0]) return apiError(404, "TUTOR_NOT_FOUND", "Nessun tutor con questa email. Pubblica il tuo primo slot!");

  const { rows } = await pool.query(
    `SELECT s.id, s.subject, s.start_at, s.end_at, s.price_cents,
            CASE WHEN s.status = 'held' AND s.held_until < now() THEN 'available' ELSE s.status END AS status,
            u.name AS student_name, u.email AS student_email
       FROM slots s LEFT JOIN users u ON u.id = s.student_id AND s.status = 'booked'
      WHERE s.tutor_id = $1
      ORDER BY s.start_at`,
    [tutor.rows[0].id],
  );
  const slots = rows.map((r) => ({
    id: Number(r.id),
    subject: r.subject,
    startAt: r.start_at,
    endAt: r.end_at,
    priceCents: r.price_cents,
    status: r.status as "available" | "held" | "booked",
    studentName: r.student_name,
    studentEmail: r.student_email,
  }));
  const booked = slots.filter((s) => s.status === "booked");
  return Response.json({
    tutor: { name: tutor.rows[0].name, email: tutor.rows[0].email },
    stats: {
      totalSlots: slots.length,
      bookedSlots: booked.length,
      revenueCents: booked.reduce((sum, s) => sum + s.priceCents, 0),
    },
    slots,
  });
}
