// Dati demo: 3 tutor con slot nei prossimi giorni.  Uso: npm run db:seed
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const tutors = [
  ["Giulia Rossi", "giulia.tutor@example.com", ["Analisi 1", "Analisi 2"]],
  ["Marco Bianchi", "marco.tutor@example.com", ["Fisica 1", "Python"]],
  ["Sara Conti", "sara.tutor@example.com", ["Statistica", "Machine Learning"]],
];

let count = 0;
for (const [name, email, subjects] of tutors) {
  const { rows } = await client.query(
    `INSERT INTO users (name, email) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [name, email],
  );
  for (let day = 1; day <= 3; day++) {
    for (const [i, subject] of subjects.entries()) {
      const start = new Date();
      start.setDate(start.getDate() + day);
      start.setHours(15 + i * 2, 0, 0, 0);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      await client.query(
        `INSERT INTO slots (tutor_id, subject, start_at, end_at, price_cents) VALUES ($1, $2, $3, $4, $5)`,
        [rows[0].id, subject, start, end, 1500 + i * 500],
      );
      count++;
    }
  }
}
await client.end();
console.log(`✔ creati ${count} slot demo`);
