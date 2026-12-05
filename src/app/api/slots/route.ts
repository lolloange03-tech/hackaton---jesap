import { NextResponse } from "next/server";
import { z } from "zod";
import { query, releaseExpiredHolds } from "@/lib/db";
import { requireTutor } from "@/lib/tutor-auth";

const createSlotSchema = z.object({
  tutorId: z.string().uuid("Tutor non valido"),
  subject: z.string().trim().min(2, "Inserisci la materia").max(100),
  title: z.string().trim().max(180).optional().default(""),
  mode: z.enum(["ONLINE", "IN_PERSON"]).default("ONLINE"),
  location: z.string().trim().max(180).optional(),
  startTime: z.string().datetime({ offset: true, message: "Data/ora inizio non valida" }),
  endTime: z.string().datetime({ offset: true, message: "Data/ora fine non valida" }),
  priceCents: z.number().int().min(100, "Prezzo minimo €1,00").max(50000, "Prezzo massimo €500,00"),
});

export async function GET(req: Request) {
  try {
    await releaseExpiredHolds();

    const { searchParams } = new URL(req.url);
    const subject = searchParams.get("subject")?.trim();
    const mode = searchParams.get("mode")?.trim();
    const tutorId = searchParams.get("tutorId")?.trim();
    const includeAll = searchParams.get("includeAll") === "true";
    const q = searchParams.get("q")?.trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!includeAll) {
      conditions.push(`s.status = 'AVAILABLE'`);
      conditions.push(`s.start_time > NOW() - INTERVAL '15 minutes'`);
    }

    if (tutorId) {
      params.push(tutorId);
      conditions.push(`s.tutor_id = $${params.length}`);
    }

    if (subject && subject !== "ALL") {
      params.push(subject);
      conditions.push(`s.subject = $${params.length}`);
    }

    if (mode && (mode === "ONLINE" || mode === "IN_PERSON")) {
      params.push(mode);
      conditions.push(`s.mode = $${params.length}`);
    }

    if (q) {
      params.push(`%${q}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(s.subject ILIKE ${p} OR s.title ILIKE ${p} OR t.name ILIKE ${p} OR t.degree ILIKE ${p})`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const { rows } = await query(
      `
      SELECT
        s.id,
        s.tutor_id,
        s.subject,
        s.title,
        s.mode,
        s.location,
        s.start_time,
        s.end_time,
        s.price_cents,
        s.status,
        s.held_until,
        s.created_at,
        t.name AS tutor_name,
        t.email AS tutor_email,
        t.university AS tutor_university,
        t.degree AS tutor_degree,
        t.bio AS tutor_bio,
        t.avatar_color AS tutor_avatar_color,
        (t.google_access_token IS NOT NULL OR t.google_refresh_token IS NOT NULL) AS tutor_google_connected,
        (t.telegram_chat_id IS NOT NULL) AS tutor_telegram_connected
      FROM slots s
      JOIN tutors t ON t.id = s.tutor_id
      ${where}
      ORDER BY s.start_time ASC
      `,
      params
    );

    const { rows: subjectRows } = await query<{ subject: string }>(
      `SELECT DISTINCT subject FROM slots WHERE status = 'AVAILABLE' ORDER BY subject ASC`
    );

    return NextResponse.json({
      slots: rows,
      subjects: subjectRows.map((r) => r.subject),
    });
  } catch (err) {
    console.error("GET /api/slots error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Impossibile caricare gli slot disponibili" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = createSlotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Dati dello slot non validi",
        },
        { status: 400 }
      );
    }

    const { tutorId, subject, title, mode, startTime, endTime, priceCents } = parsed.data;

    const denied = requireTutor(req, tutorId);
    if (denied) return denied;
    const start = new Date(startTime);
    const end = new Date(endTime);

    if (end.getTime() <= start.getTime()) {
      return NextResponse.json(
        {
          error: "INVALID_TIME_RANGE",
          message: "L'orario di fine deve essere successivo all'orario di inizio.",
        },
        { status: 400 }
      );
    }

    if (start.getTime() < Date.now()) {
      return NextResponse.json(
        {
          error: "SLOT_IN_PAST",
          message: "Non puoi pubblicare uno slot nel passato: scegli una data e un orario futuri.",
        },
        { status: 400 }
      );
    }

    const location =
      parsed.data.location?.trim() ||
      (mode === "ONLINE"
        ? "Google Meet (link automatico dopo conferma)"
        : "Biblioteca Universitaria — Sapienza");

    const { rows: tutorCheck } = await query(`SELECT id FROM tutors WHERE id = $1`, [tutorId]);
    if (tutorCheck.length === 0) {
      return NextResponse.json(
        { error: "TUTOR_NOT_FOUND", message: "Tutor non trovato." },
        { status: 404 }
      );
    }

    const { rows } = await query(
      `
      INSERT INTO slots (tutor_id, subject, title, mode, location, start_time, end_time, price_cents)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
      `,
      [tutorId, subject, title, mode, location, start.toISOString(), end.toISOString(), priceCents]
    );

    return NextResponse.json({ slot: rows[0] }, { status: 201 });
  } catch (err) {
    console.error("POST /api/slots error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Impossibile creare lo slot" },
      { status: 500 }
    );
  }
}
