// Test anti double-booking (come quello dei giudici): N richieste parallele sullo STESSO slot.
// Deve passarne esattamente una.
// Uso: npm run test:load                       (crea uno slot nuovo su http://localhost:3000)
//      BASE_URL=https://xxx.vercel.app N=20 npm run test:load
//      SLOT_ID=42 npm run test:load             (usa uno slot esistente)

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const N = Number(process.env.N ?? 20);

async function createSlot() {
  const start = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const res = await fetch(`${BASE_URL}/api/slots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tutorName: "Load Test Tutor",
      tutorEmail: "loadtest.tutor@example.com",
      subject: `Load test ${Date.now()}`,
      startAt: start.toISOString(),
      endAt: new Date(start.getTime() + 3600 * 1000).toISOString(),
      priceCents: 1000,
    }),
  });
  if (!res.ok) throw new Error(`Creazione slot fallita: ${res.status} ${await res.text()}`);
  return (await res.json()).id;
}

const slotId = process.env.SLOT_ID ? Number(process.env.SLOT_ID) : await createSlot();
console.log(`Slot ${slotId}: invio ${N} richieste parallele a ${BASE_URL} ...`);

const results = await Promise.all(
  Array.from({ length: N }, (_, i) =>
    fetch(`${BASE_URL}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slotId, name: `Studente ${i}`, email: `studente${i}@example.com` }),
    })
      .then((r) => r.status)
      .catch(() => "network-error"),
  ),
);

const tally = results.reduce((acc, s) => ({ ...acc, [s]: (acc[s] ?? 0) + 1 }), {});
console.log("Risultati (status HTTP -> quante):", tally);
const ok = results.filter((s) => s === 201).length;
if (ok === 1 && tally[409] === N - 1) {
  console.log("✅ PASS: una sola prenotazione riuscita, tutte le altre 409.");
} else {
  console.log(`❌ FAIL: ${ok} prenotazioni riuscite (attesa 1).`);
  process.exit(1);
}
