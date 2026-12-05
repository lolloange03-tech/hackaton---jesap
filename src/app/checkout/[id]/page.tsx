"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CreditCard,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { formatEur, formatSlotRange } from "@/lib/format";

interface BookingResponse {
  booking: {
    id: string;
    subject: string;
    title: string;
    tutor_name: string;
    student_name: string;
    student_email: string;
    location: string;
    start_time: string;
    end_time: string;
    amount_cents: number;
    status: string;
  };
}

export default function LocalStripeCheckoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [data, setData] = useState<BookingResponse["booking"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [cardNumber, setCardNumber] = useState("4242 4242 4242 4242");
  const [cardExp, setCardExp] = useState("12/28");
  const [cardCvc, setCardCvc] = useState("424");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [slotReleased, setSlotReleased] = useState(false);

  useEffect(() => {
    fetch(`/api/bookings/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((res: BookingResponse | null) => {
        if (res?.booking) {
          setData(res.booking);
          if (res.booking.status === "CONFIRMED") {
            router.replace(`/booking/${id}`);
          }
        }
      })
      .finally(() => setLoading(false));
  }, [id, router]);

  const submitPayment = async (action: "succeed" | "decline" | "cancel") => {
    if (processing) return;
    setProcessing(true);
    setErrorMsg(null);

    try {
      const cleaned = cardNumber.replace(/\s+/g, "");
      const effectiveAction =
        action === "cancel"
          ? "cancel"
          : cleaned.endsWith("0002")
          ? "decline"
          : action;

      const res = await fetch(`/api/bookings/${id}/verify-payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: effectiveAction,
          cardLast4: cleaned.slice(-4) || "4242",
        }),
      });

      const body = (await res.json()) as {
        status?: string;
        message?: string;
      };

      if (effectiveAction === "cancel") {
        router.push("/?cancelled=1");
        return;
      }

      if (!res.ok || effectiveAction === "decline") {
        setErrorMsg(
          body.message ??
            "Carta rifiutata dalla banca (card_declined). Lo slot è stato rilasciato."
        );
        setSlotReleased(true);
        return;
      }

      router.push(`/booking/${id}`);
    } catch {
      setErrorMsg("Errore di rete durante il pagamento. Riprova.");
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Caricamento checkout Stripe Test Mode...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="font-semibold text-slate-900">Prenotazione non trovata</p>
        <Link href="/" className="mt-4 inline-block text-sm font-semibold text-indigo-600 underline">
          Torna agli slot disponibili
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => submitPayment("cancel")}
          disabled={processing}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Annulla e rilascia slot
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
          Stripe Test Mode (Simulatore Locale)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-5">
        {/* Order Summary */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:col-span-2">
          <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Riepilogo ordine
          </h2>
          <p className="mt-2 text-lg font-bold text-slate-900">{data.subject}</p>
          <p className="mt-1 text-sm text-slate-600">Tutor: {data.tutor_name}</p>
          <p className="mt-1 text-xs text-slate-600 capitalize">
            {formatSlotRange(data.start_time, data.end_time)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{data.location}</p>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-slate-600">Totale dovuto</span>
              <span className="text-2xl font-bold text-slate-900">
                {formatEur(data.amount_cents)}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Studente: <strong>{data.student_name}</strong> ({data.student_email})
            </p>
          </div>
        </section>

        {/* Payment Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs md:col-span-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-bold text-slate-900">Paga con carta</h1>
            <Lock className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>

          <p className="mt-1 text-xs text-slate-500">
            Imposta <code className="rounded bg-slate-100 px-1">STRIPE_SECRET_KEY</code> in{" "}
            <code className="rounded bg-slate-100 px-1">.env.local</code> per usare Stripe Checkout
            reale. Qui puoi testare sia carta valida che carta rifiutata.
          </p>

          {/* Quick test card presets */}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setCardNumber("4242 4242 4242 4242");
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Carta valida (4242)
            </button>
            <button
              type="button"
              onClick={() => {
                setCardNumber("4000 0000 0000 0002");
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Carta rifiutata (0002)
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <div className="space-y-2">
                <p className="font-semibold">Pagamento non riuscito</p>
                <p>{errorMsg}</p>
                {slotReleased && (
                  <Link
                    href="/"
                    className="inline-flex min-h-9 items-center rounded-lg bg-red-700 px-3.5 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    Torna agli slot e riprova
                  </Link>
                )}
              </div>
            </div>
          )}

          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submitPayment("succeed");
            }}
          >
            <div>
              <label htmlFor="cc-number" className="mb-1 block text-sm font-semibold text-slate-800">
                Numero carta
              </label>
              <div className="relative">
                <CreditCard
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="cc-number"
                  type="text"
                  inputMode="numeric"
                  autoComplete="cc-number"
                  required
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cc-exp" className="mb-1 block text-sm font-semibold text-slate-800">
                  Scadenza
                </label>
                <input
                  id="cc-exp"
                  type="text"
                  autoComplete="cc-exp"
                  required
                  value={cardExp}
                  onChange={(e) => setCardExp(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="cc-csc" className="mb-1 block text-sm font-semibold text-slate-800">
                  CVC
                </label>
                <input
                  id="cc-csc"
                  type="text"
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  required
                  value={cardCvc}
                  onChange={(e) => setCardCvc(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={processing || slotReleased}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {processing ? "Elaborazione pagamento..." : `Paga ${formatEur(data.amount_cents)}`}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
