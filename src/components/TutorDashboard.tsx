"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Euro,
  ExternalLink,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { formatEur, formatSlotRange, getInitials } from "@/lib/format";
import { NextLessonCard } from "@/components/NextLessonCard";

interface TutorSummary {
  id: string;
  name: string;
  email: string;
  university: string;
  degree: string;
  bio: string;
  subjects: string[];
  avatar_color: string;
  telegram_link_token: string;
  telegram_connected: boolean;
  google_connected: boolean;
  available_slots: number;
  confirmed_bookings: number;
  total_revenue_cents: number;
}

interface TutorSlot {
  id: string;
  subject: string;
  title: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string;
  start_time: string;
  end_time: string;
  price_cents: number;
  status: "AVAILABLE" | "HELD" | "BOOKED" | "CANCELLED";
}

interface TutorBooking {
  id: string;
  slot_id: string;
  student_name: string;
  student_email: string;
  student_notes: string;
  status: string;
  amount_cents: number;
  google_event_id: string | null;
  google_event_link: string | null;
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
  failure_reason: string | null;
  subject: string;
  start_time: string;
  end_time: string;
}

interface HealthInfo {
  integrations: {
    stripe: string;
    telegram: boolean;
    telegramBotUsername: string | null;
    googleCalendar: boolean;
  };
}

function getDefaultTomorrowDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function TutorDashboard() {
  const searchParams = useSearchParams();
  const initialTutorParam = searchParams.get("tutorId");
  const gcalStatus = searchParams.get("gcal");

  const [tutors, setTutors] = useState<TutorSummary[]>([]);
  const [selectedTutorId, setSelectedTutorId] = useState<string>("");
  const [slots, setSlots] = useState<TutorSlot[]>([]);
  const [bookings, setBookings] = useState<TutorBooking[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error" | "info"; text: string } | null>(
    null
  );

  // Create Slot Form State
  const [subject, setSubject] = useState("Analisi Matematica 1");
  const [title, setTitle] = useState("");
  const [dateStr, setDateStr] = useState(getDefaultTomorrowDate);
  const [startTimeStr, setStartTimeStr] = useState("15:00");
  const [durationMin, setDurationMin] = useState<number>(60);
  const [mode, setMode] = useState<"ONLINE" | "IN_PERSON">("ONLINE");
  const [location, setLocation] = useState("");
  const [priceEur, setPriceEur] = useState("18");
  const [creatingSlot, setCreatingSlot] = useState(false);

  // Telegram manual chat ID link state
  const [tutorChatId, setTutorChatId] = useState("");
  const [busyIntegration, setBusyIntegration] = useState(false);

  // New Tutor Dialog
  const newTutorDialogRef = useRef<HTMLDialogElement | null>(null);
  const [newTutorName, setNewTutorName] = useState("");
  const [newTutorEmail, setNewTutorEmail] = useState("");
  const [newTutorDegree, setNewTutorDegree] = useState("");
  const [creatingTutor, setCreatingTutor] = useState(false);

  const selectedTutor = tutors.find((t) => t.id === selectedTutorId) ?? null;

  useEffect(() => {
    if (gcalStatus === "connected") {
      setBanner({
        type: "success",
        text: "Google Calendar collegato! Ogni nuova prenotazione creerà automaticamente l'evento sul calendario del tutor con invito allo studente.",
      });
    } else if (gcalStatus === "not_configured") {
      setBanner({
        type: "info",
        text: "Per attivare Google OAuth imposta GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET in .env.local. Il link rapido Google Calendar e il file .ics funzionano comunque subito!",
      });
    } else if (gcalStatus === "error") {
      setBanner({
        type: "error",
        text: "Errore durante il collegamento a Google Calendar. Verifica i redirect URI nella Google Cloud Console.",
      });
    }
  }, [gcalStatus]);

  const loadTutorsAndHealth = useCallback(async (preferredId?: string) => {
    const [tRes, hRes] = await Promise.all([
      fetch("/api/tutors", { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
    ]);

    if (hRes.ok) {
      setHealth((await hRes.json()) as HealthInfo);
    }

    if (tRes.ok) {
      const data = (await tRes.json()) as { tutors: TutorSummary[] };
      setTutors(data.tutors);
      setSelectedTutorId((prev) => {
        if (preferredId && data.tutors.some((t) => t.id === preferredId)) return preferredId;
        if (prev && data.tutors.some((t) => t.id === prev)) return prev;
        return data.tutors[0]?.id ?? "";
      });
    }
  }, []);

  const loadTutorData = useCallback(async (tutorId: string) => {
    if (!tutorId) return;
    const [sRes, bRes] = await Promise.all([
      fetch(`/api/slots?tutorId=${encodeURIComponent(tutorId)}&includeAll=true`, {
        cache: "no-store",
      }),
      fetch(`/api/bookings?tutorId=${encodeURIComponent(tutorId)}`, {
        cache: "no-store",
      }),
    ]);

    if (sRes.ok) {
      const data = (await sRes.json()) as { slots: TutorSlot[] };
      setSlots(data.slots);
    }
    if (bRes.ok) {
      const data = (await bRes.json()) as { bookings: TutorBooking[] };
      setBookings(data.bookings);
    }
  }, []);

  useEffect(() => {
    loadTutorsAndHealth(initialTutorParam ?? undefined).finally(() => setLoading(false));
  }, [loadTutorsAndHealth, initialTutorParam]);

  useEffect(() => {
    if (selectedTutorId) {
      void loadTutorData(selectedTutorId);
    }
  }, [selectedTutorId, loadTutorData]);

  const handleCreateSlot = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedTutorId || creatingSlot) return;

    const form = e.currentTarget;
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    setCreatingSlot(true);
    setBanner(null);

    try {
      const start = new Date(`${dateStr}T${startTimeStr}:00`);
      const end = new Date(start.getTime() + durationMin * 60_000);
      const priceCents = Math.round(Number(priceEur.replace(",", ".")) * 100);

      const res = await fetch("/api/slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tutorId: selectedTutorId,
          subject: subject.trim(),
          title: title.trim(),
          mode,
          location: location.trim() || undefined,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          priceCents,
        }),
      });

      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setBanner({ type: "error", text: data.message ?? "Impossibile creare lo slot." });
        return;
      }

      setTitle("");
      setBanner({
        type: "success",
        text: "Slot pubblicato! Ora è immediatamente prenotabile nella pagina studenti.",
      });
      await Promise.all([loadTutorData(selectedTutorId), loadTutorsAndHealth(selectedTutorId)]);
    } finally {
      setCreatingSlot(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    setBanner(null);
    const res = await fetch(`/api/slots/${slotId}`, { method: "DELETE" });
    const data = (await res.json()) as { message?: string };
    if (!res.ok) {
      setBanner({ type: "error", text: data.message ?? "Impossibile eliminare lo slot." });
      return;
    }
    setBanner({ type: "info", text: "Slot rimosso." });
    await Promise.all([loadTutorData(selectedTutorId), loadTutorsAndHealth(selectedTutorId)]);
  };

  const handleSendReminder = async (bookingId: string) => {
    setBusyIntegration(true);
    setBanner(null);
    try {
      const res = await fetch("/api/reminders/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, force: true }),
      });
      const json = (await res.json()) as { results?: Array<{ detail?: string }> };
      setBanner({
        type: "success",
        text: json.results?.[0]?.detail ?? "Promemoria inviato!",
      });
      await loadTutorData(selectedTutorId);
    } finally {
      setBusyIntegration(false);
    }
  };

  const handleLinkTutorTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTutorId || !tutorChatId.trim() || busyIntegration) return;
    setBusyIntegration(true);
    setBanner(null);
    try {
      const res = await fetch("/api/telegram/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual_tutor",
          tutorId: selectedTutorId,
          chatId: tutorChatId.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; testSent?: boolean };
      setTutorChatId("");
      setBanner({
        type: "success",
        text: data.testSent
          ? "Telegram tutor collegato e messaggio di verifica inviato!"
          : "Chat ID Telegram salvato sul profilo tutor.",
      });
      await loadTutorsAndHealth(selectedTutorId);
    } finally {
      setBusyIntegration(false);
    }
  };

  const handlePollTelegram = async () => {
    setBusyIntegration(true);
    setBanner(null);
    try {
      const res = await fetch("/api/telegram/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "poll" }),
      });
      const data = (await res.json()) as { ok?: boolean; processed?: number; message?: string };
      setBanner({
        type: data.ok ? "success" : "error",
        text: data.ok
          ? `Bot sincronizzato (${data.processed ?? 0} comandi elaborati).`
          : data.message ?? "Impossibile sincronizzare il bot.",
      });
      await loadTutorsAndHealth(selectedTutorId);
    } finally {
      setBusyIntegration(false);
    }
  };

  const handleCreateTutor = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (creatingTutor) return;
    setCreatingTutor(true);
    try {
      const res = await fetch("/api/tutors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newTutorName.trim(),
          email: newTutorEmail.trim(),
          degree: newTutorDegree.trim(),
        }),
      });
      const data = (await res.json()) as { tutor?: { id: string }; message?: string };
      if (!res.ok || !data.tutor) {
        setBanner({ type: "error", text: data.message ?? "Errore creazione tutor." });
        return;
      }
      newTutorDialogRef.current?.close();
      setNewTutorName("");
      setNewTutorEmail("");
      setNewTutorDegree("");
      await loadTutorsAndHealth(data.tutor.id);
      setBanner({ type: "success", text: `Profilo tutor "${newTutorName}" creato!` });
    } finally {
      setCreatingTutor(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#D5DAE8] bg-white p-8 text-center text-sm text-slate-600">
        Caricamento Dashboard Tutor...
      </div>
    );
  }

  const botUsername = health?.integrations.telegramBotUsername;
  const tutorTelegramDeepLink =
    botUsername && selectedTutor
      ? `https://t.me/${botUsername}?start=${encodeURIComponent(selectedTutor.telegram_link_token)}`
      : null;

  return (
    <div className="space-y-6">
      {/* Header & Tutor Switcher */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[#D5DAE8] bg-white p-5 shadow-xs md:flex-row md:items-center md:justify-between">
        <div>
            <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#1B2140]">
              Dashboard Tutor
            </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Pubblica slot prenotabili, monitora incassi e sincronizza Google Calendar e Telegram.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="tutor-select" className="text-xs font-semibold text-slate-600">
              Profilo attivo:
            </label>
            <select
              id="tutor-select"
              value={selectedTutorId}
              onChange={(e) => setSelectedTutorId(e.target.value)}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
            >
              {tutors.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => newTutorDialogRef.current?.showModal()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Nuovo tutor
          </button>
        </div>
      </section>

      {banner && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : banner.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-[#C3CEF0] bg-[#EAEFFC] text-[#1B2140]"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Chiudi avviso"
            className="text-current opacity-60 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Prossima lezione in evidenza */}
      {selectedTutor && (
        <NextLessonCard
          bookings={bookings}
          slots={slots}
          busy={busyIntegration}
          onSendReminder={handleSendReminder}
        />
      )}

      {/* KPI Cards */}
      {selectedTutor && (
        <section aria-label="Metriche tutor" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#D5DAE8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Slot disponibili</span>
              <Clock className="h-4 w-4 text-[#16246B]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {selectedTutor.available_slots}
            </p>
          </div>

          <div className="rounded-2xl border border-[#D5DAE8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Lezioni confermate</span>
              <Users className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {selectedTutor.confirmed_bookings}
            </p>
          </div>

          <div className="rounded-2xl border border-[#D5DAE8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Incasso confermato</span>
              <Euro className="h-4 w-4 text-amber-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {formatEur(selectedTutor.total_revenue_cents)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#D5DAE8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Integrazioni</span>
              <CheckCircle2 className="h-4 w-4 text-sky-600" aria-hidden="true" />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
              <span
                className={`rounded-md px-2 py-0.5 ${
                  selectedTutor.google_connected
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                Calendar {selectedTutor.google_connected ? "ON" : "OFF"}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 ${
                  selectedTutor.telegram_connected
                    ? "bg-sky-50 text-sky-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                Telegram {selectedTutor.telegram_connected ? "ON" : "OFF"}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Main 2-Column Workspace: Create Slot + Integrations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Publish New Slot Form */}
        <section className="rounded-2xl border border-[#D5DAE8] bg-white p-6 shadow-xs lg:col-span-7">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Plus className="h-5 w-5 text-[#16246B]" aria-hidden="true" />
            Pubblica un nuovo slot
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Apparirà subito nella bacheca studenti e sarà protetto da lock transazionale.
          </p>

          <form onSubmit={handleCreateSlot} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="slot-subject" className="mb-1 block text-sm font-semibold text-slate-800">
                  Materia <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id="slot-subject"
                  type="text"
                  required
                  minLength={2}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Es. Analisi Matematica 1"
                  className="field-input min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="slot-price" className="mb-1 block text-sm font-semibold text-slate-800">
                  Prezzo (€) <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id="slot-price"
                  type="number"
                  min={1}
                  max={500}
                  step="0.50"
                  required
                  value={priceEur}
                  onChange={(e) => setPriceEur(e.target.value)}
                  className="field-input min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2"
                />
              </div>
            </div>

            <div>
              <label htmlFor="slot-title" className="mb-1 block text-sm font-semibold text-slate-800">
                Argomento / descrizione breve
              </label>
              <input
                id="slot-title"
                type="text"
                maxLength={180}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Es. Ripasso integrali, limiti notevoli ed esercizi d'esame"
                className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="slot-date" className="mb-1 block text-sm font-semibold text-slate-800">
                  Data <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id="slot-date"
                  type="date"
                  required
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="slot-time" className="mb-1 block text-sm font-semibold text-slate-800">
                  Ora di inizio <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id="slot-time"
                  type="time"
                  required
                  value={startTimeStr}
                  onChange={(e) => setStartTimeStr(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold text-slate-800">Durata</legend>
                <div className="flex gap-2">
                  {[30, 60, 90].map((m) => (
                    <label
                      key={m}
                      className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold transition ${
                        durationMin === m
                          ? "border-[#16246B] bg-[#EAEFFC] text-[#16246B]"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="duration"
                        value={m}
                        checked={durationMin === m}
                        onChange={() => setDurationMin(m)}
                        className="visually-hidden"
                      />
                      {m} min
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold text-slate-800">Modalità</legend>
                <div className="flex gap-2">
                  {(
                    [
                      { id: "ONLINE", label: "Online" },
                      { id: "IN_PERSON", label: "In presenza" },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold transition ${
                        mode === opt.id
                          ? "border-[#16246B] bg-[#EAEFFC] text-[#16246B]"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="mode"
                        value={opt.id}
                        checked={mode === opt.id}
                        onChange={() => setMode(opt.id)}
                        className="visually-hidden"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <div>
              <label htmlFor="slot-location" className="mb-1 block text-sm font-semibold text-slate-800">
                Luogo o link videochiamata <span className="font-normal text-slate-500">(opzionale)</span>
              </label>
              <input
                id="slot-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={
                  mode === "ONLINE"
                    ? "Google Meet (link automatico dopo conferma)"
                    : "Es. Biblioteca Matematica — Sapienza"
                }
                className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={creatingSlot}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#16246B] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#121D57] disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {creatingSlot ? "Pubblicazione in corso..." : "Pubblica slot"}
            </button>
          </form>
        </section>

        {/* Integrations Panel (Google Calendar + Telegram Bot) */}
        <aside className="space-y-4 lg:col-span-5">
          {/* Google Calendar Integration */}
          <section className="rounded-2xl border border-[#D5DAE8] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Calendar className="h-5 w-5 text-[#16246B]" aria-hidden="true" />
                Sync Google Calendar
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  selectedTutor?.google_connected
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {selectedTutor?.google_connected ? "Collegato" : "Non collegato"}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Collega il calendario Google del tutor: appena uno studente paga, l&apos;evento viene
              creato automaticamente con invito email.
            </p>
            {selectedTutor && (
              <a
                href={`/api/google/auth?tutorId=${encodeURIComponent(selectedTutor.id)}`}
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#C3CEF0] bg-[#EAEFFC] px-4 text-sm font-semibold text-[#16246B] hover:bg-[#DCE3F8]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {selectedTutor.google_connected
                  ? "Ricollega Google Calendar"
                  : "Collega Google Calendar"}
              </a>
            )}
          </section>

          {/* Telegram Bot Integration */}
          <section className="rounded-2xl border border-[#D5DAE8] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Send className="h-5 w-5 text-sky-600" aria-hidden="true" />
                Notifiche Bot Telegram
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  selectedTutor?.telegram_connected
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {selectedTutor?.telegram_connected ? "Collegato" : "Da collegare"}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Ricevi avvisi istantanei su Telegram per ogni prenotazione pagata e i promemoria prima
              della lezione.
            </p>

            <div className="mt-4 space-y-2.5">
              {tutorTelegramDeepLink && (
                <div className="flex gap-2">
                  <a
                    href={tutorTelegramDeepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Collega via Bot
                  </a>
                  <button
                    type="button"
                    onClick={handlePollTelegram}
                    disabled={busyIntegration}
                    title="Sincronizza bot in locale"
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-3 text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              <form onSubmit={handleLinkTutorTelegram} className="flex gap-2">
                <label htmlFor="tutor-tg-id" className="visually-hidden">
                  Telegram Chat ID del tutor
                </label>
                <input
                  id="tutor-tg-id"
                  type="text"
                  placeholder="Oppure inserisci Chat ID Telegram"
                  value={tutorChatId}
                  onChange={(e) => setTutorChatId(e.target.value)}
                  className="min-h-10 flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={busyIntegration || !tutorChatId.trim()}
                  className="min-h-10 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  Salva
                </button>
              </form>
            </div>
          </section>

          {/* Environment Status Overview */}
          {health && (
            <section className="rounded-2xl border border-[#D5DAE8] bg-slate-50 p-4 text-xs text-slate-600">
              <p className="font-bold text-slate-800">Stato ambiente</p>
              <ul className="mt-2 space-y-1">
                <li>
                  • Stripe:{" "}
                  <strong className="text-slate-900">
                    {health.integrations.stripe === "stripe_test"
                      ? "Stripe Test Mode attivo"
                      : "Simulatore locale (aggiungi STRIPE_SECRET_KEY)"}
                  </strong>
                </li>
                <li>
                  • Telegram Bot:{" "}
                  <strong className="text-slate-900">
                    {health.integrations.telegram
                      ? `Attivo (@${health.integrations.telegramBotUsername ?? "bot"})`
                      : "In attesa di TELEGRAM_BOT_TOKEN"}
                  </strong>
                </li>
                <li>
                  • Google OAuth:{" "}
                  <strong className="text-slate-900">
                    {health.integrations.googleCalendar
                      ? "Configurato"
                      : "In attesa di GOOGLE_CLIENT_ID"}
                  </strong>
                </li>
              </ul>
            </section>
          )}
        </aside>
      </div>

      {/* Published Slots Table */}
      <section className="rounded-2xl border border-[#D5DAE8] bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            I tuoi slot pubblicati ({slots.length})
          </h2>
          <button
            type="button"
            onClick={() => void loadTutorData(selectedTutorId)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#D5DAE8] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Aggiorna
          </button>
        </div>

        {slots.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            Nessuno slot pubblicato ancora. Usa il modulo sopra per creare il primo!
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#D5DAE8] text-xs font-semibold text-slate-500 uppercase">
                  <th className="py-2.5 pr-4">Materia & Argomento</th>
                  <th className="py-2.5 pr-4">Data e ora</th>
                  <th className="py-2.5 pr-4">Prezzo</th>
                  <th className="py-2.5 pr-4">Stato</th>
                  <th className="py-2.5 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {slots.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900">{s.subject}</p>
                      <p className="text-xs text-slate-500">{s.title || s.location}</p>
                    </td>
                    <td className="py-3 pr-4 text-slate-700 capitalize">
                      {formatSlotRange(s.start_time, s.end_time)}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {formatEur(s.price_cents)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          s.status === "AVAILABLE"
                            ? "bg-emerald-50 text-emerald-700"
                            : s.status === "BOOKED"
                            ? "bg-[#EAEFFC] text-[#16246B]"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {s.status === "AVAILABLE"
                          ? "Disponibile"
                          : s.status === "BOOKED"
                          ? "Prenotato"
                          : s.status === "HELD"
                          ? "In pagamento"
                          : "Annullato"}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {s.status !== "BOOKED" ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteSlot(s.id)}
                          aria-label={`Elimina slot ${s.subject}`}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Elimina
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Bloccato</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bookings & Reminders Table */}
      <section className="rounded-2xl border border-[#D5DAE8] bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          Prenotazioni ricevute ({bookings.length})
        </h2>

        {bookings.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            Nessuna prenotazione ricevuta ancora per questo tutor.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#D5DAE8] text-xs font-semibold text-slate-500 uppercase">
                  <th className="py-2.5 pr-4">Studente</th>
                  <th className="py-2.5 pr-4">Lezione</th>
                  <th className="py-2.5 pr-4">Importo</th>
                  <th className="py-2.5 pr-4">Stato</th>
                  <th className="py-2.5 text-right">Promemoria & Dettagli</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900">{b.student_name}</p>
                      <p className="text-xs text-slate-500">{b.student_email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">{b.subject}</p>
                      <p className="text-xs text-slate-500 capitalize">
                        {formatSlotRange(b.start_time, b.end_time)}
                      </p>
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {formatEur(b.amount_cents)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          b.status === "CONFIRMED"
                            ? "bg-emerald-50 text-emerald-700"
                            : b.status === "PAYMENT_FAILED"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {b.status === "CONFIRMED"
                          ? "Confermata"
                          : b.status === "PAYMENT_FAILED"
                          ? "Carta rifiutata"
                          : b.status === "PENDING_PAYMENT"
                          ? "In attesa"
                          : b.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {b.status === "CONFIRMED" && (
                          <button
                            type="button"
                            disabled={busyIntegration}
                            onClick={() => handleSendReminder(b.id)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                          >
                            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                            {b.reminder_sent_at ? "Re-invia" : "Invia promemoria"}
                          </button>
                        )}
                        <Link
                          href={`/booking/${b.id}`}
                          className="inline-flex min-h-9 items-center rounded-lg border border-[#D5DAE8] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Apri
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Native <dialog> to create a new tutor */}
      <dialog
        ref={newTutorDialogRef}
        aria-labelledby="new-tutor-title"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="rounded-2xl bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <h1 id="new-tutor-title" className="text-lg font-bold text-slate-900">
              Crea profilo tutor
            </h1>
            <button
              type="button"
              onClick={() => newTutorDialogRef.current?.close()}
              aria-label="Chiudi"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleCreateTutor} className="mt-4 space-y-4">
            <div>
              <label htmlFor="nt-name" className="mb-1 block text-sm font-semibold text-slate-800">
                Nome e cognome *
              </label>
              <input
                id="nt-name"
                type="text"
                required
                minLength={2}
                value={newTutorName}
                onChange={(e) => setNewTutorName(e.target.value)}
                placeholder="Es. Matteo Rossi"
                className="field-input min-h-12 w-full rounded-xl border border-slate-300 px-3.5"
              />
            </div>

            <div>
              <label htmlFor="nt-email" className="mb-1 block text-sm font-semibold text-slate-800">
                Email *
              </label>
              <input
                id="nt-email"
                type="email"
                required
                value={newTutorEmail}
                onChange={(e) => setNewTutorEmail(e.target.value)}
                placeholder="matteo.rossi@studenti.uniroma1.it"
                className="field-input min-h-12 w-full rounded-xl border border-slate-300 px-3.5"
              />
            </div>

            <div>
              <label htmlFor="nt-degree" className="mb-1 block text-sm font-semibold text-slate-800">
                Corso di laurea
              </label>
              <input
                id="nt-degree"
                type="text"
                value={newTutorDegree}
                onChange={(e) => setNewTutorDegree(e.target.value)}
                placeholder="Es. Ingegneria Gestionale — 3° anno"
                className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => newTutorDialogRef.current?.close()}
                className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={creatingTutor}
                className="min-h-11 rounded-full bg-[#16246B] px-5 text-sm font-semibold text-white hover:bg-[#121D57] disabled:opacity-50"
              >
                {creatingTutor ? "Salvataggio..." : "Crea tutor"}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
}
