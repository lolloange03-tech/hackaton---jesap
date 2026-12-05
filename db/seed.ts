import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { neonConfig, Pool as NeonPool } from "@neondatabase/serverless";
import { Pool as PgPool } from "pg";
import ws from "ws";

function loadEnvLocal() {
  try {
    const envPath = resolve(process.cwd(), ".env.local");
    const raw = readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // .env.local optional if DATABASE_URL already exported
  }
}

loadEnvLocal();

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}

const urlObj = new URL(rawUrl);
urlObj.searchParams.delete("channel_binding");
const DATABASE_URL = urlObj.toString();

const isNeon = DATABASE_URL.includes("neon.tech");
const isLocal =
  DATABASE_URL.includes("localhost") || DATABASE_URL.includes("127.0.0.1");

if (isNeon) {
  neonConfig.webSocketConstructor = ws;
}

const pool = (
  isNeon
    ? new NeonPool({ connectionString: DATABASE_URL })
    : new PgPool({
        connectionString: DATABASE_URL,
        ssl: isLocal ? false : { rejectUnauthorized: false },
      })
) as PgPool;

function futureSlot(daysAhead: number, hour: number, durationMin = 60) {
  const start = new Date();
  start.setDate(start.getDate() + daysAhead);
  start.setHours(hour, 0, 0, 0);
  const end = new Date(start.getTime() + durationMin * 60_000);
  return { start: start.toISOString(), end: end.toISOString() };
}

async function main() {
  const schemaSql = readFileSync(resolve(process.cwd(), "db/schema.sql"), "utf8");
  await pool.query(schemaSql);
  console.log("Schema applied.");

  const tutors = [
    {
      name: "Giulia Ferretti",
      email: "giulia.ferretti@studenti.uniroma1.it",
      university: "Sapienza Università di Roma",
      degree: "Magistrale in Ingegneria Informatica (Media 29.4)",
      bio: "Tutor peer per Algoritmi, Basi di Dati e Programmazione. Spiegazioni pratiche con esercizi d'esame reali.",
      subjects: ["Algoritmi e Strutture Dati", "Basi di Dati", "Programmazione Python"],
      avatar_color: "#0E5A4B",
    },
    {
      name: "Marco De Santis",
      email: "marco.desantis@studenti.uniroma1.it",
      university: "Sapienza Università di Roma",
      degree: "Magistrale in Matematica Applicata (30L Analisi)",
      bio: "Aiuto studenti del primo e secondo anno a superare Analisi 1, Analisi 2 e Fisica 1 con metodo step-by-step.",
      subjects: ["Analisi Matematica 1", "Fisica 1", "Algebra Lineare"],
      avatar_color: "#2F6B5E",
    },
    {
      name: "Sofia Conti",
      email: "sofia.conti@studenti.uniroma1.it",
      university: "Sapienza Università di Roma",
      degree: "Magistrale in Finanza e Mercati (Media 29.1)",
      bio: "Sessioni mirate su bilanci, microeconomia e statistica inferenziale con simulazione delle prove scritte.",
      subjects: ["Economia Aziendale", "Microeconomia", "Statistica"],
      avatar_color: "#8A5A32",
    },
    {
      name: "Luca Moretti",
      email: "luca.moretti@studenti.uniroma1.it",
      university: "Sapienza Università di Roma",
      degree: "Giurisprudenza — 5° anno",
      bio: "Ripasso schemi e simulazioni orali per Diritto Privato e Diritto Commerciale. Zero teoria dispersiva.",
      subjects: ["Diritto Privato", "Diritto Commerciale"],
      avatar_color: "#3F5368",
    },
  ];

  const tutorIds: Record<string, string> = {};

  for (const t of tutors) {
    const res = await pool.query<{ id: string }>(
      `
      INSERT INTO tutors (name, email, university, degree, bio, subjects, avatar_color)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (email) DO UPDATE
      SET name = EXCLUDED.name,
          university = EXCLUDED.university,
          degree = EXCLUDED.degree,
          bio = EXCLUDED.bio,
          subjects = EXCLUDED.subjects,
          avatar_color = EXCLUDED.avatar_color
      RETURNING id
      `,
      [t.name, t.email, t.university, t.degree, t.bio, t.subjects, t.avatar_color]
    );
    tutorIds[t.email] = res.rows[0].id;
  }

  const { rows: existingSlots } = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM slots`
  );

  if (Number(existingSlots[0].count) === 0) {
    const seedSlots = [
      {
        tutorEmail: "giulia.ferretti@studenti.uniroma1.it",
        subject: "Algoritmi e Strutture Dati",
        title: "Grafi, Dijkstra e programmazione dinamica (esercizi d'esame)",
        mode: "ONLINE",
        location: "Google Meet (link automatico dopo conferma)",
        ...futureSlot(1, 15, 60),
        price_cents: 1800,
      },
      {
        tutorEmail: "giulia.ferretti@studenti.uniroma1.it",
        subject: "Basi di Dati",
        title: "Normalizzazione, SQL avanzato e transazioni ACID",
        mode: "ONLINE",
        location: "Google Meet (link automatico dopo conferma)",
        ...futureSlot(1, 17, 60),
        price_cents: 1600,
      },
      {
        tutorEmail: "marco.desantis@studenti.uniroma1.it",
        subject: "Analisi Matematica 1",
        title: "Studio di funzione, integrali impropri e serie numeriche",
        mode: "ONLINE",
        location: "Google Meet (link automatico dopo conferma)",
        ...futureSlot(1, 10, 60),
        price_cents: 1500,
      },
      {
        tutorEmail: "marco.desantis@studenti.uniroma1.it",
        subject: "Fisica 1",
        title: "Dinamica dei sistemi, lavoro ed energia meccanica",
        mode: "IN_PERSON",
        location: "Biblioteca Matematica — Città Universitaria",
        ...futureSlot(2, 11, 90),
        price_cents: 2200,
      },
      {
        tutorEmail: "sofia.conti@studenti.uniroma1.it",
        subject: "Statistica",
        title: "Test di ipotesi, intervalli di confidenza e regressione",
        mode: "ONLINE",
        location: "Google Meet (link automatico dopo conferma)",
        ...futureSlot(1, 14, 60),
        price_cents: 1700,
      },
      {
        tutorEmail: "sofia.conti@studenti.uniroma1.it",
        subject: "Economia Aziendale",
        title: "Partita doppia, scritture di assestamento e bilancio",
        mode: "IN_PERSON",
        location: "Aula Studio Facoltà di Economia",
        ...futureSlot(2, 16, 60),
        price_cents: 1600,
      },
      {
        tutorEmail: "luca.moretti@studenti.uniroma1.it",
        subject: "Diritto Privato",
        title: "Simulazione orale: obbligazioni, contratti e responsabilità",
        mode: "ONLINE",
        location: "Google Meet (link automatico dopo conferma)",
        ...futureSlot(2, 18, 60),
        price_cents: 1500,
      },
      {
        tutorEmail: "giulia.ferretti@studenti.uniroma1.it",
        subject: "Programmazione Python",
        title: "Ripasso funzioni, strutture dati e preparazione esonero",
        mode: "ONLINE",
        location: "Google Meet (link automatico dopo conferma)",
        ...futureSlot(3, 15, 60),
        price_cents: 1500,
      },
    ];

    for (const s of seedSlots) {
      await pool.query(
        `
        INSERT INTO slots (tutor_id, subject, title, mode, location, start_time, end_time, price_cents)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `,
        [
          tutorIds[s.tutorEmail],
          s.subject,
          s.title,
          s.mode,
          s.location,
          s.start,
          s.end,
          s.price_cents,
        ]
      );
    }
    console.log(`Seeded ${tutors.length} tutors and ${seedSlots.length} available slots.`);
  } else {
    console.log(`Tutors upserted; ${existingSlots[0].count} slots already exist.`);
  }
}

main()
  .then(() => pool.end())
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  });
