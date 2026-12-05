"use client";

import { useState } from "react";

/** Form di prenotazione: blocca lo slot e manda lo studente su Stripe Checkout. */
export function BookingForm({ slotId, onTaken }: { slotId: number; onTaken: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId, name, email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Qualcosa è andato storto. Riprova.");
        if (res.status === 409) onTaken();
        return;
      }
      window.location.href = data.checkoutUrl;
    } catch {
      setError("Connessione assente. Controlla la rete e riprova.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-2">
      <input required placeholder="Il tuo nome" value={name} onChange={(e) => setName(e.target.value)}
        className="rounded border px-3 py-2" />
      <input required type="email" placeholder="La tua email" value={email} onChange={(e) => setEmail(e.target.value)}
        className="rounded border px-3 py-2" />
      <button disabled={loading} className="rounded bg-black px-4 py-2 font-medium text-white disabled:opacity-50">
        {loading ? "Un attimo…" : "Prenota e paga"}
      </button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
