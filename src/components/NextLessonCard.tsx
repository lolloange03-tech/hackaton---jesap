"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  Clock,
  Mail,
  MapPin,
  MessageSquareQuote,
  Send,
  Video,
} from "lucide-react";
import { formatEur, formatSlotRange, formatSlotTime, getInitials } from "@/lib/format";

interface LessonBooking {
  id: string;
  slot_id: string;
  student_name: string;
  student_email: string;
  student_notes: string;
  status: string;
  amount_cents: number;
  google_event_link: string | null;
  reminder_sent_at: string | null;
  subject: string;
  start_time: string;
  end_time: string;
  student_telegram_chat_id?: string | null;
}

interface LessonSlot {
  id: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string;
}

/** "tra 2 giorni", "tra 3 h 15 min", "tra 8 min", "In corso". */
function countdownLabel(startMs: number, endMs: number, now: number): { text: string; live: boolean } {
  if (now >= startMs && now < endMs) return { text: "In corso ora", live: true };
  const diffMin = Math.max(0, Math.round((startMs - now) / 60_000));
  if (diffMin < 60) return { text: `tra ${diffMin} min`, live: false };
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) {
    const min = diffMin % 60;
    return { text: min ? `tra ${hours} h ${min} min` : `tra ${hours} h`, live: false };
  }
  const days = Math.round(hours / 24);
  return { text: days === 1 ? "domani" : `tra ${days} giorni`, live: false };
}

/**
 * Riquadro "Prossima lezione" della dashboard tutor: la prima lezione confermata non ancora finita,
 * con conto alla rovescia, studente, modalità, stato del promemoria e collegamenti al calendario.
 */
export function NextLessonCard({
  bookings,
  slots,
  busy,
  onSendReminder,
}: {
  bookings: LessonBooking[];
  slots: LessonSlot[];
  busy: boolean;
  onSendReminder: (bookingId: string) => void;
}) {
  const [now, setNow] = useState<number | null>(null);

  // Il conto alla rovescia si aggiorna ogni 30 secondi (calcolato solo nel browser).
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  if (now === null) return null;

  const upcoming = bookings
    .filter((b) => b.status === "CONFIRMED" && new Date(b.end_time).getTime() > now)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  if (upcoming.length === 0) {
    return (
      <section
        aria-label="Prossima lezione"
        className="flex items-center gap-4 rounded-2xl border border-dashed border-[#C3CEF0] bg-[#F6F8FE] p-5"
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#16246B]">
          <Calendar className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-semibold text-[#1B2140]">Nessuna lezione in programma</p>
          <p className="text-sm text-slate-600">
            Appena uno studente prenota e paga uno dei tuoi slot, la lezione compare qui.
          </p>
        </div>
      </section>
    );
  }

  const next = upcoming[0];
  const later = upcoming.slice(1, 3);
  const slot = slots.find((s) => s.id === next.slot_id);
  const startMs = new Date(next.start_time).getTime();
  const endMs = new Date(next.end_time).getTime();
  const countdown = countdownLabel(startMs, endMs, now);
  const online = (slot?.mode ?? "ONLINE") === "ONLINE";

  return (
    <section
      aria-label="Prossima lezione"
      className="overflow-hidden rounded-2xl border border-[#C3CEF0] bg-white shadow-xs"
    >
      <div className="flex flex-col gap-5 p-5 md:flex-row md:items-start md:justify-between md:p-6">
        {/* Lezione */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold tracking-wide text-[#16246B] uppercase">
              Prossima lezione
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                countdown.live ? "bg-emerald-50 text-emerald-700" : "bg-[#EAEFFC] text-[#1B2140]"
              }`}
            >
              {countdown.live ? (
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
              ) : (
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {countdown.text}
            </span>
          </div>

          <h2 className="font-editorial mt-2 text-2xl font-semibold tracking-tight text-[#1B2140]">
            {next.subject}
          </h2>
          <p className="mt-1 text-sm font-medium text-slate-700 capitalize">
            {formatSlotRange(next.start_time, next.end_time)}
          </p>
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-600">
            {online ? (
              <Video className="h-4 w-4" aria-hidden="true" />
            ) : (
              <MapPin className="h-4 w-4" aria-hidden="true" />
            )}
            {online ? "Online" : "In presenza"}
            {slot?.location ? ` · ${slot.location}` : ""}
          </p>

          {/* Studente */}
          <div className="mt-4 flex items-center gap-3">
            <div
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16246B] text-sm font-bold text-white"
            >
              {getInitials(next.student_name)}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{next.student_name}</p>
              <a
                href={`mailto:${next.student_email}`}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-[#16246B] hover:underline"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                {next.student_email}
              </a>
            </div>
          </div>

          {next.student_notes?.trim() && (
            <blockquote className="mt-3 flex gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span>{next.student_notes}</span>
            </blockquote>
          )}
        </div>

        {/* Stato e azioni */}
        <div className="flex w-full shrink-0 flex-col gap-2.5 md:w-64">
          <div className="rounded-xl border border-[#D5DAE8] p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Pagamento</span>
              <span className="font-semibold text-emerald-700">{formatEur(next.amount_cents)} ✓</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between">
              <span className="text-slate-600">Promemoria</span>
              {next.reminder_sent_at ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                  inviato {formatSlotTime(next.reminder_sent_at)}
                </span>
              ) : (
                <span className="font-semibold text-amber-700">da inviare</span>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between">
              <span className="text-slate-600">Telegram studente</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  next.student_telegram_chat_id ? "text-sky-700" : "text-slate-500"
                }`}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {next.student_telegram_chat_id ? "collegato" : "non collegato"}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => onSendReminder(next.id)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16246B] px-4 text-sm font-semibold text-white hover:bg-[#1B2140] disabled:opacity-50"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {next.reminder_sent_at ? "Re-invia promemoria" : "Invia promemoria ora"}
          </button>

          {next.google_event_link ? (
            <a
              href={next.google_event_link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#D5DAE8] px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              Apri in Google Calendar
            </a>
          ) : (
            <a
              href={`/api/bookings/${next.id}/ics`}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#D5DAE8] px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Aggiungi al calendario (.ics)
            </a>
          )}

          <Link
            href={`/booking/${next.id}`}
            className="text-center text-xs font-semibold text-[#16246B] hover:underline"
          >
            Dettagli prenotazione
          </Link>
        </div>
      </div>

      {later.length > 0 && (
        <div className="border-t border-[#D5DAE8] bg-[#F6F8FE] px-5 py-3 md:px-6">
          <p className="text-xs font-semibold text-slate-500 uppercase">Poi in programma</p>
          <ul className="mt-1.5 space-y-1">
            {later.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-slate-900">
                  {b.subject} <span className="font-normal text-slate-600">con {b.student_name}</span>
                </span>
                <span className="text-slate-600 capitalize">{formatSlotRange(b.start_time, b.end_time)}</span>
              </li>
            ))}
          </ul>
          {upcoming.length > 3 && (
            <p className="mt-1 text-xs text-slate-500">
              e altre {upcoming.length - 3} lezioni: le trovi nella scheda &quot;Prenotazioni&quot;.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
