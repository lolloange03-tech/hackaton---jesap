"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";
import { formatEur, formatSlotRange } from "@/lib/format";

interface BookingDetailPayload {
  booking: {
    id: string;
    slot_id: string;
    student_name: string;
    student_email: string;
    student_notes: string;
    student_telegram_chat_id: string | null;
    telegram_link_token: string;
    status: "PENDING_PAYMENT" | "CONFIRMED" | "PAYMENT_FAILED" | "EXPIRED" | "CANCELLED";
    amount_cents: number;
    google_event_id: string | null;
    google_event_link: string | null;
    confirmation_sent_at: string | null;
    reminder_sent_at: string | null;
    failure_reason: string | null;
    subject: string;
    title: string;
    mode: "ONLINE" | "IN_PERSON";
    location: string;
    start_time: string;
    end_time: string;
    tutor_name: string;
    tutor_email: string;
  };
  notifications: Array<{
    id: string;
    channel: string;
    kind: string;
    recipient: string;
    status: string;
    detail: string;
    created_at: string;
  }>;
  links: {
    googleCalendarWebUrl: string;
    icsUrl: string;
    telegramDeepLink: string | null;
    telegramConfigured: boolean;
  };
}

export default function BookingConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const cancelled = searchParams.get("cancelled") === "1";

  const [payload, setPayload] = useState<BookingDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [chatIdInput, setChatIdInput] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const loadBooking = useCallback(async () => {
    const res = await fetch(`/api/bookings/${id}`, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as BookingDetailPayload;
      setPayload(json);
    }
  }, [id]);

  useEffect(() => {
    const init = async () => {
      try {
        if (cancelled) {
          await fetch(`/api/bookings/${id}`, { method: "DELETE" });
        } else if (sessionId) {
          await fetch(`/api/bookings/${id}/verify-payment`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId }),
          });
        }
        await loadBooking();
      } finally {
        setLoading(false);
      }
    };
    void init();
  }, [id, sessionId, cancelled, loadBooking]);

  const handleLinkManualChatId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatIdInput.trim() || busyAction) return;
    setBusyAction(true);
    setActionMessage(null);
    try {
      const res = await fetch("/api/telegram/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual_booking",
          bookingId: id,
          chatId: chatIdInput.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; sent?: boolean };
      setActionMessage(
        json.sent
          ? "Telegram collegato e messaggio di conferma inviato!"
          : "Chat ID salvato sulla prenotazione."
      );
      setChatIdInput("");
      await loadBooking();
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendReminderNow = async () => {
    if (busyAction) return;
    setBusyAction(true);
    setActionMessage(null);
    try {
      const res = await fetch("/api/reminders/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: id, force: true }),
      });
      const json = (await res.json()) as { results?: Array<{ detail?: string }> };
      setActionMessage(json.results?.[0]?.detail ?? "Promemoria inviato!");
      await loadBooking();
    } finally {
      setBusyAction(false);
    }
  };

  const handlePollTelegram = async () => {
    if (busyAction) return;
    setBusyAction(true);
    setActionMessage(null);
    try {
      const res = await fetch("/api/telegram/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "poll" }),
      });
      const json = (await res.json()) as { ok?: boolean; processed?: number; message?: string };
      setActionMessage(
        json.ok
          ? `Sincronizzazione Telegram completata (${json.processed ?? 0} aggiornamenti elaborati).`
          : json.message ?? "Bot Telegram non configurato."
      );
      await loadBooking();
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Verifica stato prenotazione e pagamento...
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="font-semibold text-slate-900">Prenotazione non trovata</p>
        <Link href="/" className="mt-4 inline-block text-sm font-semibold text-indigo-600 underline">
          Torna alla ricerca slot
        </Link>
      </div>
    );
  }

  const { booking, notifications, links } = payload;
  const isConfirmed = booking.status === "CONFIRMED";
  const isFailed =
    booking.status === "PAYMENT_FAILED" ||
    booking.status === "CANCELLED" ||
    booking.status === "EXPIRED";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Status Banner */}
      <section
        className={`rounded-2xl border p-6 shadow-xs ${
          isConfirmed
            ? "border-emerald-200 bg-emerald-50/70"
            : isFailed
            ? "border-rose-200 bg-rose-50/70"
            : "border-amber-200 bg-amber-50/70"
        }`}
      >
        <div className="flex items-start gap-4">
          {isConfirmed ? (
            <CheckCircle2 className="h-9 w-9 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : isFailed ? (
            <XCircle className="h-9 w-9 shrink-0 text-rose-600" aria-hidden="true" />
          ) : (
            <Clock className="h-9 w-9 shrink-0 text-amber-600" aria-hidden="true" />
          )}
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-slate-900">
              {isConfirmed
                ? "Prenotazione confermata!"
                : booking.status === "CANCELLED"
                ? "Pagamento annullato"
                : booking.status === "PAYMENT_FAILED"
                ? "Pagamento rifiutato"
                : booking.status === "EXPIRED"
                ? "Sessione scaduta"
                : "Pagamento in attesa di conferma"}
            </h1>
            <p className="text-sm text-slate-700">
              {isConfirmed
                ? `Grazie ${booking.student_name}! Il tuo posto per ${booking.subject} con ${booking.tutor_name} è riservato e pagato (${formatEur(booking.amount_cents)}).`
                : booking.failure_reason ??
                  "Lo slot è stato rilasciato ed è tornato disponibile per una nuova prenotazione."}
            </p>
            {!isConfirmed && (
              <div className="pt-2">
                <Link
                  href="/"
                  className="inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Scegli uno slot disponibile
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Lesson Details Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <span className="inline-flex rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
              {booking.subject}
            </span>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              {booking.title || `Lezione di ${booking.subject}`}
            </h2>
          </div>
          <div className="text-right">
            <span className="block text-xs text-slate-500">Importo pagato</span>
            <span className="text-xl font-bold text-slate-900">
              {formatEur(booking.amount_cents)}
            </span>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-slate-500 uppercase">Quando</dt>
            <dd className="mt-1 flex items-center gap-2 font-semibold text-slate-900 capitalize">
              <Calendar className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              {formatSlotRange(booking.start_time, booking.end_time)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500 uppercase">Dove</dt>
            <dd className="mt-1 flex items-center gap-2 font-medium text-slate-800">
              <MapPin className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              {booking.location}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500 uppercase">Tutor</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {booking.tutor_name} ({booking.tutor_email})
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500 uppercase">Studente</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {booking.student_name} ({booking.student_email})
            </dd>
          </div>
        </dl>

        {booking.student_notes && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
            <strong className="text-slate-900">Note inviate al tutor:</strong> {booking.student_notes}
          </div>
        )}
      </section>

      {/* Integrations: Google Calendar + Telegram */}
      {isConfirmed && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Google Calendar */}
          <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Calendar className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                  Google Calendar
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    booking.google_event_id
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {booking.google_event_id ? "Sincronizzato API" : "Pronto"}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {booking.google_event_id
                  ? "L'evento è già stato creato automaticamente su Google Calendar con invito alla tua email."
                  : "Aggiungi subito la lezione al tuo Google Calendar o scarica il file .ics con promemoria a 30 minuti."}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={booking.google_event_link ?? links.googleCalendarWebUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {booking.google_event_link ? "Apri evento" : "Aggiungi a Google Calendar"}
              </a>
              <a
                href={links.icsUrl}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                .ics
              </a>
            </div>
          </section>

          {/* Telegram Bot Confirmation & Reminders */}
          <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Send className="h-5 w-5 text-sky-600" aria-hidden="true" />
                  Bot Telegram
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    booking.student_telegram_chat_id
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-sky-50 text-sky-700"
                  }`}
                >
                  {booking.student_telegram_chat_id ? "Collegato" : "Attivabile"}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Ricevi conferma istantanea e promemoria automatico su Telegram prima della lezione.
              </p>
            </div>

            <div className="mt-4 space-y-2.5">
              {links.telegramDeepLink && (
                <div className="flex gap-2">
                  <a
                    href={links.telegramDeepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Apri Bot Telegram
                  </a>
                  <button
                    type="button"
                    onClick={handlePollTelegram}
                    disabled={busyAction}
                    title="Sincronizza collegamento bot in locale"
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-3 text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              <form onSubmit={handleLinkManualChatId} className="flex gap-2">
                <label htmlFor="tg-chat-id" className="visually-hidden">
                  Telegram Chat ID
                </label>
                <input
                  id="tg-chat-id"
                  type="text"
                  placeholder="Chat ID Telegram (opzionale)"
                  value={chatIdInput}
                  onChange={(e) => setChatIdInput(e.target.value)}
                  className="min-h-10 flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={busyAction || !chatIdInput.trim()}
                  className="min-h-10 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  Salva ID
                </button>
              </form>

              <button
                type="button"
                onClick={handleSendReminderNow}
                disabled={busyAction}
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                Invia promemoria adesso (test live)
              </button>
            </div>
          </section>
        </div>
      )}

      {actionMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-900"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* Automatic Notification Audit Trail */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Registro conferme e promemoria automatici
          </h2>
          <Link href="/" className="text-xs font-semibold text-indigo-600 hover:underline">
            Prenota un&apos;altra lezione →
          </Link>
        </div>

        {notifications.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nessun evento registrato.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {notifications.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-semibold text-slate-900">{n.channel}</span>{" "}
                  <span className="text-slate-500">· {n.kind}</span>
                  <p className="text-xs text-slate-600">{n.detail}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    n.status === "SENT"
                      ? "bg-emerald-50 text-emerald-700"
                      : n.status === "FAILED"
                      ? "bg-rose-50 text-rose-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {n.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
