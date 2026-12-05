import { NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { getAppUrl } from "@/lib/stripe";
import { getTelegramDeepLink } from "@/lib/telegram";
import {
  buildTutorAccessLink,
  getSessionTutorId,
  isDemoMode,
  isTutorAuthConfigured,
  requireTutor,
  setTutorSessionCookie,
} from "@/lib/tutor-auth";

const createTutorSchema = z.object({
  name: z.string().trim().min(2, "Inserisci il nome del tutor").max(120),
  email: z.string().trim().email("Inserisci un'email valida"),
  university: z.string().trim().max(160).default("Sapienza Università di Roma"),
  degree: z.string().trim().max(160).default(""),
  bio: z.string().trim().max(500).default(""),
  subjects: z.array(z.string().trim().min(1)).default([]),
});

const patchTutorSchema = z.object({
  tutorId: z.string().uuid(),
  telegramChatId: z.string().trim().max(64).optional(),
  disconnectGoogle: z.boolean().optional(),
});

const AVATAR_COLORS = ["#4F46E5", "#0D9488", "#D97706", "#7C3AED", "#E11D48", "#2563EB"];

export async function GET(req: Request) {
  try {
    const { rows } = await query<{
      id: string;
      name: string;
      email: string;
      university: string;
      degree: string;
      bio: string;
      subjects: string[];
      avatar_color: string;
      telegram_chat_id: string | null;
      telegram_link_token: string;
      google_connected: boolean;
      available_slots_count: number;
      confirmed_bookings_count: number;
      revenue_cents: number;
    }>(`
      SELECT
        t.id, t.name, t.email, t.university, t.degree, t.bio, t.subjects,
        t.avatar_color, t.telegram_chat_id, t.telegram_link_token,
        (t.google_access_token IS NOT NULL OR t.google_refresh_token IS NOT NULL) AS google_connected,
        COALESCE(SUM(CASE WHEN s.status = 'AVAILABLE' AND s.start_time > NOW() - INTERVAL '15 minutes' THEN 1 ELSE 0 END), 0)::int AS available_slots_count,
        COALESCE(COUNT(DISTINCT CASE WHEN b.status = 'CONFIRMED' THEN b.id END), 0)::int AS confirmed_bookings_count,
        COALESCE(SUM(CASE WHEN b.status = 'CONFIRMED' THEN b.amount_cents ELSE 0 END), 0)::int AS revenue_cents
      FROM tutors t
      LEFT JOIN slots s ON s.tutor_id = t.id
      LEFT JOIN bookings b ON b.slot_id = s.id AND b.status = 'CONFIRMED'
      GROUP BY t.id
      ORDER BY t.created_at ASC
    `);

    const demo = isDemoMode();
    const sessionTutorId = getSessionTutorId(req);
    const appUrl = getAppUrl(req);

    const tutors = rows.map((t) => {
      // Dati privati (token Telegram, chat ID, incassi) solo a chi può gestire il tutor
      const { telegram_link_token, telegram_chat_id, revenue_cents, ...publicFields } = t;
      const isOwner = t.id === sessionTutorId;
      const canManage = demo || isOwner;

      const base = {
        ...publicFields,
        // Nomi usati dalla Dashboard Tutor (TutorSummary): senza questi le metriche risultavano vuote / "NaN €"
        available_slots: t.available_slots_count,
        confirmed_bookings: t.confirmed_bookings_count,
        telegram_connected: Boolean(telegram_chat_id),
        can_manage: canManage,
      };
      if (!canManage) return base;

      return {
        ...base,
        telegram_chat_id,
        telegram_link_token,
        telegram_deep_link: getTelegramDeepLink(telegram_link_token),
        revenue_cents,
        total_revenue_cents: revenue_cents,
        // Il link di accesso si mostra solo al tutor stesso (mai in modalità demo a tutti)
        access_link: isOwner ? buildTutorAccessLink(appUrl, t.id) : null,
      };
    });

    return NextResponse.json({ tutors });
  } catch (err) {
    console.error("GET /api/tutors error:", err);
    return NextResponse.json({ error: "Errore caricamento tutor" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = createTutorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Dati tutor non validi",
        },
        { status: 400 }
      );
    }

    if (!isDemoMode() && !isTutorAuthConfigured()) {
      return NextResponse.json(
        {
          error: "TUTOR_AUTH_NOT_CONFIGURED",
          message: "Accesso tutor non configurato: imposta TUTOR_AUTH_SECRET sul server.",
        },
        { status: 503 }
      );
    }

    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const { name, email, university, degree, bio, subjects } = parsed.data;

    const { rows } = await query(
      `
      INSERT INTO tutors (name, email, university, degree, bio, subjects, avatar_color)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
      `,
      [name, email.toLowerCase(), university, degree, bio, subjects, color]
    );

    // Chi crea il profilo viene collegato subito come quel tutor e riceve il suo link personale
    const tutorId = (rows[0] as { id: string }).id;
    const res = NextResponse.json(
      { tutor: rows[0], accessLink: buildTutorAccessLink(getAppUrl(req), tutorId) },
      { status: 201 }
    );
    setTutorSessionCookie(res, tutorId);
    return res;
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === "23505") {
      return NextResponse.json(
        { error: "EMAIL_EXISTS", message: "Esiste già un tutor registrato con questa email." },
        { status: 409 }
      );
    }
    console.error("POST /api/tutors error:", err);
    return NextResponse.json({ error: "Errore creazione profilo tutor" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const parsed = patchTutorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
    }

    const { tutorId, telegramChatId, disconnectGoogle } = parsed.data;

    const denied = requireTutor(req, tutorId);
    if (denied) return denied;

    if (disconnectGoogle) {
      await query(
        `UPDATE tutors SET google_access_token = NULL, google_refresh_token = NULL, google_token_expiry = NULL WHERE id = $1`,
        [tutorId]
      );
    }

    if (telegramChatId !== undefined) {
      await query(`UPDATE tutors SET telegram_chat_id = $1 WHERE id = $2`, [
        telegramChatId || null,
        tutorId,
      ]);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/tutors error:", err);
    return NextResponse.json({ error: "Errore aggiornamento tutor" }, { status: 500 });
  }
}
