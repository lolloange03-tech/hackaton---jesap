import { connection } from "next/server";
import { query, releaseExpiredHolds } from "@/lib/db";
import { PublicSlot, StudentMarketplace } from "@/components/StudentMarketplace";
import { LandingHero } from "@/components/landing/LandingHero";
import { LandingSections } from "@/components/landing/LandingSections";

export default async function HomePage() {
  await connection();
  await releaseExpiredHolds();

  const { rows } = await query<PublicSlot>(`
    SELECT
      s.id,
      s.tutor_id,
      s.subject,
      s.title,
      s.mode,
      s.location,
      s.start_time::text AS start_time,
      s.end_time::text AS end_time,
      s.price_cents,
      s.status,
      t.name AS tutor_name,
      t.university AS tutor_university,
      t.degree AS tutor_degree,
      t.bio AS tutor_bio,
      t.avatar_color AS tutor_avatar_color,
      (t.google_access_token IS NOT NULL OR t.google_refresh_token IS NOT NULL) AS tutor_google_connected,
      (t.telegram_chat_id IS NOT NULL) AS tutor_telegram_connected
    FROM slots s
    JOIN tutors t ON t.id = s.tutor_id
    WHERE s.status = 'AVAILABLE'
      AND s.start_time > NOW() - INTERVAL '15 minutes'
    ORDER BY s.start_time ASC
  `);

  const subjects = Array.from(new Set(rows.map((r) => r.subject))).sort();

  return (
    <>
      <LandingHero slots={rows} />
      <div id="prenota" className="scroll-mt-20 pt-12 lg:pt-16">
        <StudentMarketplace initialSlots={rows} initialSubjects={subjects} />
      </div>
      <div className="mt-20">
        <LandingSections />
      </div>
    </>
  );
}
