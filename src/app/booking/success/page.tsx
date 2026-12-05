"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { euro, when } from "@/components/format";

type Booking = { status: string; subject: string; tutorName: string; startAt: string; priceCents: number };

/** Dopo Stripe: il webhook può arrivare qualche secondo dopo, quindi facciamo polling. */
export default function Success() {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("booking");
    if (!id) return;
    let tries = 0;
    let stop = false;
    async function poll() {
      const res = await fetch(`/api/bookings/${id}`, { cache: "no-store" });
      if (res.ok) {
        const data: Booking = await res.json();
        setBooking(data);
        if (data.status !== "pending") return;
      }
      if (++tries >= 15) return setTimedOut(true);
      if (!stop) setTimeout(poll, 1500);
    }
    poll();
    return () => {
      stop = true;
    };
  }, []);

  return (
    <main className="mx-auto w-full max-w-lg p-6 text-center">
      {booking?.status === "paid" ? (
        <>
          <h1 className="text-2xl font-bold">Prenotazione confermata 🎉</h1>
          <p className="mt-4">
            <b>{booking.subject}</b> con {booking.tutorName}
            <br />
            {when(booking.startAt)} · {euro(booking.priceCents)}
          </p>
          <p className="mt-2 text-sm text-gray-600">Ti abbiamo inviato la conferma. Riceverai un promemoria prima della lezione.</p>
        </>
      ) : timedOut ? (
        <p>Stiamo ancora aspettando la conferma del pagamento. Riceverai un messaggio appena arriva.</p>
      ) : booking && booking.status !== "pending" ? (
        <p>Questa prenotazione non è andata a buon fine ({booking.status}). Nessun addebito è stato effettuato.</p>
      ) : (
        <p>Stiamo confermando il pagamento…</p>
      )}
      <Link href="/" className="mt-6 inline-block underline">Torna agli slot</Link>
    </main>
  );
}
