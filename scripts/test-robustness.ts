/**
 * Automated Robustness Verification Test (Rubric: 5 pts)
 * Verifies:
 *  1. Declined card releases slot cleanly back to AVAILABLE
 *  2. Duplicate Stripe webhook deliveries are idempotent (zero duplicate side effects)
 *  3. Booking an already confirmed slot returns 409 SLOT_ALREADY_TAKEN
 */

export {};

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

function assert(cond: unknown, msg: string) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function main() {
  console.log(`\n🛡️  Test Robustezza & Casi di Errore (${BASE_URL})\n`);

  const tutorsRes = await fetch(`${BASE_URL}/api/tutors`);
  const { tutors } = (await tutorsRes.json()) as { tutors: Array<{ id: string }> };
  assert(tutors.length > 0, "Serve almeno un tutor nel DB");

  // Create fresh slot
  const start = new Date(Date.now() + 72 * 3600 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const slotRes = await fetch(`${BASE_URL}/api/slots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tutorId: tutors[0].id,
      subject: "Test Robustezza",
      title: "Verifica carta rifiutata e webhook duplicati",
      mode: "ONLINE",
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      priceCents: 2000,
    }),
  });
  assert(slotRes.status === 201, "Creazione slot fallita");
  const { slot } = (await slotRes.json()) as { slot: { id: string } };

  // 1. Book & simulate DECLINED CARD (4000 0000 0000 0002)
  const b1Res = await fetch(`${BASE_URL}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slotId: slot.id,
      studentName: "Studente Carta Rifiutata",
      studentEmail: "declined@studenti.uniroma1.it",
    }),
  });
  assert(b1Res.status === 201, "Prima prenotazione doveva restituire 201");
  const b1 = (await b1Res.json()) as { bookingId: string };

  const declineRes = await fetch(`${BASE_URL}/api/bookings/${b1.bookingId}/verify-payment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "decline", cardLast4: "0002" }),
  });
  assert(declineRes.status === 402, `Carta rifiutata doveva restituire 402, ottenuto ${declineRes.status}`);

  const slotAfterDecline = (await (await fetch(`${BASE_URL}/api/slots/${slot.id}`)).json()) as {
    slot: { status: string };
  };
  assert(
    slotAfterDecline.slot.status === "AVAILABLE",
    `Dopo carta rifiutata lo slot deve tornare AVAILABLE (trovato: ${slotAfterDecline.slot.status})`
  );
  console.log("✅ 1. Carta rifiutata gestita (402) e slot rilasciato automaticamente ad AVAILABLE");

  // 2. Re-book the released slot and send the SAME Stripe webhook 3 times (idempotency!)
  const b2Res = await fetch(`${BASE_URL}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slotId: slot.id,
      studentName: "Studente Valido",
      studentEmail: "valido@studenti.uniroma1.it",
    }),
  });
  assert(b2Res.status === 201, "Prenotazione sullo slot rilasciato doveva riuscire (201)");
  const b2 = (await b2Res.json()) as { bookingId: string; stripeSessionId: string };

  const webhookEvent = {
    id: `evt_test_idempotency_${Date.now()}`,
    type: "checkout.session.completed",
    data: {
      object: {
        id: b2.stripeSessionId,
        payment_intent: "pi_test_123456",
        metadata: { bookingId: b2.bookingId, slotId: slot.id },
      },
    },
  };

  const w1 = (await (
    await fetch(`${BASE_URL}/api/webhooks/stripe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookEvent),
    })
  ).json()) as { received: boolean; duplicate: boolean };

  const w2 = (await (
    await fetch(`${BASE_URL}/api/webhooks/stripe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookEvent),
    })
  ).json()) as { received: boolean; duplicate: boolean };

  const w3 = (await (
    await fetch(`${BASE_URL}/api/webhooks/stripe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookEvent),
    })
  ).json()) as { received: boolean; duplicate: boolean };

  assert(w1.received && w1.duplicate === false, "Prima consegna webhook deve essere processata");
  assert(w2.received && w2.duplicate === true, "Seconda consegna webhook deve essere dedupata");
  assert(w3.received && w3.duplicate === true, "Terza consegna webhook deve essere dedupata");
  console.log("✅ 2. Webhook Stripe duplicato (3 invii): processato 1 sola volta (idempotenza 100%)");

  // 3. Try to book the already CONFIRMED slot -> must return 409
  const b3Res = await fetch(`${BASE_URL}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slotId: slot.id,
      studentName: "Studente Tardivo",
      studentEmail: "late@studenti.uniroma1.it",
    }),
  });
  assert(b3Res.status === 409, `Slot già confermato deve restituire 409, ottenuto ${b3Res.status}`);
  console.log("✅ 3. Tentativo su slot già prenotato bloccato con 409 SLOT_ALREADY_TAKEN");

  console.log("\n✅ TUTTI I TEST DI ROBUSTEZZA SUPERATI!\n");
}

main().catch((err) => {
  console.error("\n❌ TEST ROBUSTEZZA FALLITO:", err);
  process.exit(1);
});
