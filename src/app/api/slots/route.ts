import type { NextRequest } from "next/server";
import { pool } from "@/lib/db";
import { upsertUser } from "@/lib/bookings";
import { apiError, isEmail, nonEmpty } from "@/lib/http";

/** GET /api/slots -> slot prenotabili (liberi o con hold scaduto), futuri, in ordine di data. */
export async function GET(req: NextRequest) {
  const subject = req.nextUrl.searchParams.get("subject");
  const { rows } = await pool.query(
    `SELECT s.id, s.subject, s.start_at, s.end_at, s.price_cents, t.name AS tutor_name
       FROM slots s JOIN users t ON t.id = s.tutor_id
      WHERE s.start_at > now()
        AND (s.status = 'available' OR (s.status = 'held' AND s.held_until < now()))
        AND ($1::text IS NULL OR s.subject ILIKE '%' || $1 || '%')
      ORDER BY s.start_at
      LIMIT 200`,
    [subject],
  );
  return Response.json({
    slots: rows.map((r) => ({
      id: Number(r.id),
      subject: r.subject,
      startAt: r.start_at,
      endAt: r.end_at,
      priceCents: r.price_cents,
      tutorName: r.tutor_name,
    })),
  });
}

/**
 * POST /api/slots -> il tutor pubblica uno slot.
 * Body: { tutorName, tutorEmail, subject, startAt (ISO), endAt (ISO), priceCents }
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return apiError(400, "INVALID_JSON", "Richiesta non valida.");
  const { tutorName, tutorEmail, subject, startAt, endAt, priceCents } = body;

  if (!nonEmpty(tutorName) || !isEmail(tutorEmail))
    return apiError(400, "INVALID_TUTOR", "Inserisci nome ed email validi.");
  if (!nonEmpty(subject)) return apiError(400, "INVALID_SUBJECT", "Indica la materia.");
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start)
    return apiError(400, "INVALID_DATES", "L'orario di fine deve essere dopo quello di inizio.");
  if (start <= new Date()) return apiError(400, "PAST_SLOT", "Lo slot deve essere nel futuro.");
  if (!Number.isInteger(priceCents) || priceCents < 50)
    return apiError(400, "INVALID_PRICE", "Il prezzo minimo è 0,50 €.");

  const tutorId = await upsertUser(pool, tutorName, tutorEmail);
  const { rows } = await pool.query(
    `INSERT INTO slots (tutor_id, subject, start_at, end_at, price_cents)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [tutorId, subject.trim(), start, end, priceCents],
  );
  return Response.json({ id: Number(rows[0].id) }, { status: 201 });
}
