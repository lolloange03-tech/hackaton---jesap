/**
 * Automated Anti-Double-Booking Stress Test (Rubric: 10 pts)
 * Fires 20 parallel POST /api/bookings requests against the EXACT same slot.
 * Expected result:
 *   - Strictly 1 request succeeds (HTTP 201)
 *   - Strictly 19 requests fail cleanly with Conflict (HTTP 409 SLOT_ALREADY_TAKEN)
 *   - 0 server errors (5xx)
 */

export {};

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 20);

async function main() {
  console.log(`\n🚀 Stress test anti-double-booking (${CONCURRENCY} richieste parallele)`);
  console.log(`   Target: ${BASE_URL}\n`);

  // 1. Fetch a tutor to publish a fresh test slot
  const tutorsRes = await fetch(`${BASE_URL}/api/tutors`);
  if (!tutorsRes.ok) {
    throw new Error(`GET /api/tutors failed with HTTP ${tutorsRes.status}`);
  }
  const { tutors } = (await tutorsRes.json()) as { tutors: Array<{ id: string; name: string }> };
  if (!tutors.length) {
    throw new Error("No tutors found. Run `npm run db:seed` first.");
  }

  const start = new Date(Date.now() + 48 * 3600 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  const createSlotRes = await fetch(`${BASE_URL}/api/slots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tutorId: tutors[0].id,
      subject: "Stress Test Concorrenza",
      title: "Slot temporaneo verifica 20 richieste parallele",
      mode: "ONLINE",
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      priceCents: 1500,
    }),
  });

  if (createSlotRes.status !== 201) {
    throw new Error(`POST /api/slots failed: ${await createSlotRes.text()}`);
  }
  const { slot } = (await createSlotRes.json()) as { slot: { id: string } };
  console.log(`✅ Creato slot di test: ${slot.id}`);

  // 2. Fire 20 parallel booking requests at the exact same instant
  const t0 = performance.now();
  const requests = Array.from({ length: CONCURRENCY }, (_, i) =>
    fetch(`${BASE_URL}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slotId: slot.id,
        studentName: `Studente Test ${i + 1}`,
        studentEmail: `student${i + 1}@test.uniroma1.it`,
        studentNotes: `Parallel request #${i + 1}`,
      }),
    }).then(async (res) => ({
      index: i + 1,
      status: res.status,
      body: (await res.json()) as Record<string, unknown>,
    }))
  );

  const results = await Promise.all(requests);
  const elapsedMs = Math.round(performance.now() - t0);

  const succeeded = results.filter((r) => r.status === 201);
  const conflicts = results.filter((r) => r.status === 409);
  const others = results.filter((r) => r.status !== 201 && r.status !== 409);

  console.log(`\n📊 Risultati in ${elapsedMs}ms:`);
  console.log(`   • 201 Created (vincitori):    ${succeeded.length}`);
  console.log(`   • 409 Conflict (bloccati):    ${conflicts.length}`);
  console.log(`   • Altri status (errori):      ${others.length}`);

  if (succeeded.length === 1) {
    console.log(`   • Vincitore: richiesta #${succeeded[0].index} (bookingId: ${succeeded[0].body.bookingId})`);
  }

  // 3. Verify bookings persisted for this slot in DB via API
  const bookingsRes = await fetch(`${BASE_URL}/api/bookings?slotId=${slot.id}`);
  const { bookings } = (await bookingsRes.json()) as { bookings: Array<{ id: string; status: string }> };
  console.log(`   • Record prenotazioni su DB:  ${bookings.length}`);

  // 4. Clean up test slot unless --keep passed
  if (!process.argv.includes("--keep")) {
    await fetch(`${BASE_URL}/api/slots/${slot.id}`, { method: "DELETE" });
    console.log(`🧹 Slot di test rimosso.`);
  }

  const passed =
    succeeded.length === 1 &&
    conflicts.length === CONCURRENCY - 1 &&
    others.length === 0 &&
    bookings.length === 1;

  if (!passed) {
    console.error("\n❌ TEST FALLITO! Rilevata race condition o errore imprevisto.");
    if (others.length > 0) console.error("Altri errori:", others);
    process.exit(1);
  }

  console.log("\n✅ TEST SUPERATO AL 100%: ZERO DOUBLE-BOOKING SOTTO CARICO!\n");
}

main().catch((err) => {
  console.error("Errore stress test:", err);
  process.exit(1);
});
