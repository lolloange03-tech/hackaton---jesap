import type { NextRequest } from "next/server";
import { pool } from "@/lib/db";

/** GET /api/health -> stato dell'app e del database (non espone mai la connection string). */
export async function GET(_req: NextRequest) {
  const url = process.env.DATABASE_URL;
  const config = {
    databaseUrlSet: Boolean(url),
    databaseHost: url ? safeHost(url) : null,
    stripe: Boolean(process.env.STRIPE_SECRET_KEY),
    stripeWebhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
  };
  try {
    const { rows } = await pool.query("SELECT count(*)::int AS slots FROM slots");
    return Response.json({ ok: true, db: "ok", slots: rows[0].slots, ...config });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    return Response.json(
      { ok: false, db: "error", code: e.code ?? null, error: (e.message ?? "").replace(/postgres(ql)?:\/\/\S+/g, "[url]"), ...config },
      { status: 503 },
    );
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "URL non valida";
  }
}
