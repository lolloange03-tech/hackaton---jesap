"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** Lo studente è tornato indietro da Stripe: liberiamo subito lo slot. */
export default function Cancel() {
  const [done, setDone] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("booking");
    if (!id) return;
    fetch(`/api/bookings/${id}/cancel`, { method: "POST" }).finally(() => setDone(true));
  }, []);

  return (
    <main className="mx-auto w-full max-w-lg p-6 text-center">
      <h1 className="text-2xl font-bold">Pagamento annullato</h1>
      <p className="mt-4">{done ? "Nessun addebito. Lo slot è di nuovo disponibile." : "Un attimo…"}</p>
      <Link href="/" className="mt-6 inline-block underline">Torna agli slot</Link>
    </main>
  );
}
