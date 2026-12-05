"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookingForm } from "@/components/BookingForm";
import { euro, when } from "@/components/format";

type Slot = { id: number; subject: string; startAt: string; endAt: string; priceCents: number; tutorName: string };

// TODO(C): landing page vera (value proposition, CTA) + design. Questa è solo la lista slot.
export default function Home() {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/slots", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => !cancelled && setSlots(data.slots))
      .catch(() => !cancelled && setError("Impossibile caricare gli slot. Ricarica la pagina."));
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return (
    <main className="mx-auto w-full max-w-3xl p-6">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Trova un tutor</h1>
        <Link href="/tutor" className="text-sm underline">Sei un tutor?</Link>
      </header>

      {error && <p role="alert" className="text-red-600">{error}</p>}
      {!slots && !error && <p>Caricamento…</p>}
      {slots?.length === 0 && <p>Nessuno slot disponibile al momento.</p>}

      <ul className="grid gap-4 sm:grid-cols-2">
        {slots?.map((s) => (
          <li key={s.id} className="rounded-lg border p-4">
            <p className="font-semibold">{s.subject}</p>
            <p className="text-sm text-gray-600">con {s.tutorName}</p>
            <p className="mt-1 text-sm">{when(s.startAt)}</p>
            <p className="mt-1 font-medium">{euro(s.priceCents)}</p>
            {open === s.id ? (
              <BookingForm slotId={s.id} onTaken={reload} />
            ) : (
              <button onClick={() => setOpen(s.id)} className="mt-3 rounded border px-4 py-2">
                Prenota
              </button>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
