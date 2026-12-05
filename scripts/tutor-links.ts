/**
 * Stampa il link di accesso personale di ogni tutor.
 *
 * Uso:  npm run tutor:links
 * Legge DATABASE_URL, TUTOR_AUTH_SECRET e NEXT_PUBLIC_APP_URL da .env.local
 * (o dalle variabili d'ambiente). TUTOR_AUTH_SECRET deve essere IDENTICO a
 * quello impostato su Vercel, altrimenti i link non funzionano.
 *
 * I link danno accesso completo al profilo del tutor: inviali solo al diretto
 * interessato e non pubblicarli.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getPool, query } from "../src/lib/db";
import { buildTutorAccessLink } from "../src/lib/tutor-auth";

function loadEnvLocal() {
  try {
    const raw = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    // .env.local facoltativo se le variabili sono già esportate
  }
}

async function main() {
  loadEnvLocal();

  if (!process.env.TUTOR_AUTH_SECRET?.trim()) {
    console.error("Manca TUTOR_AUTH_SECRET: usa lo stesso valore impostato su Vercel.");
    process.exit(1);
  }
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

  const { rows } = await query<{ id: string; name: string; email: string }>(
    `SELECT id, name, email FROM tutors ORDER BY created_at ASC`
  );

  console.log(`\nLink di accesso tutor (${rows.length}) — base: ${appUrl}\n`);
  for (const t of rows) {
    console.log(`${t.name} <${t.email}>`);
    console.log(`  ${buildTutorAccessLink(appUrl, t.id)}\n`);
  }

  await (getPool() as unknown as { end: () => Promise<void> }).end();
}

main().catch((err) => {
  console.error("Errore:", err);
  process.exit(1);
});
