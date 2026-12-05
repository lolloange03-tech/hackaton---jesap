"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import {
  formatEur,
  formatSlotDate,
  formatSlotRange,
  formatSlotTime,
  getDurationMinutes,
  getInitials,
} from "@/lib/format";
import { getTutorPhoto } from "@/lib/tutor-avatars";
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
  access_link?: string | null;
}

interface TutorSessionInfo {
  demoMode: boolean;
  authConfigured: boolean;
  tutorId: string | null;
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

function getDateTileParts(iso: string): { weekday: string; day: string; month: string } {
  const d = new Date(iso);
  const weekday = new Intl.DateTimeFormat("it-IT", {
    weekday: "short",
    timeZone: "Europe/Rome",
  }).format(d);
  const day = new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    timeZone: "Europe/Rome",
  }).format(d);
  const month = new Intl.DateTimeFormat("it-IT", {
    month: "short",
    timeZone: "Europe/Rome",
  }).format(d);
  return { weekday, day, month };
}

export function TutorDashboard() {
  const searchParams = useSearchParams();
  const initialTutorParam = searchParams.get("tutorId");
  const gcalStatus = searchParams.get("gcal");
  const accessStatus = searchParams.get("access");

  const [session, setSession] = useState<TutorSessionInfo | null>(null);
  const [tutors, setTutors] = useState<TutorSummary[]>([]);
  const [selectedTutorId, setSelectedTutorId] = useState<string>("");
  const [slots, setSlots] = useState<TutorSlot[]>([]);
  const [bookings, setBookings] = useState<TutorBooking[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<"slots" | "bookings">("slots");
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

  // Integrations state
  const [tutorChatId, setTutorChatId] = useState("");
  const [busyIntegration, setBusyIntegration] = useState(false);
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  const [deletingSlotId, setDeletingSlotId] = useState<string | null>(null);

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
        text: "Google Calendar collegato. Ogni nuova prenotazione creerà automaticamente l'evento con invito email allo studente.",
      });
    } else if (gcalStatus === "not_configured") {
      setBanner({
        type: "info",
        text: "Per attivare Google OAuth imposta GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nelle variabili d'ambiente.",
      });
    } else if (gcalStatus === "error") {
      setBanner({
        type: "error",
        text: "Collegamento a Google Calendar non completato. Riprova e conferma i permessi richiesti.",
      });
    }
  }, [gcalStatus]);

  useEffect(() => {
    if (accessStatus === "invalid") {
      setBanner({
        type: "error",
        text: "Link di accesso non valido o scaduto. Controlla di aver copiato il link completo.",
      });
    }
  }, [accessStatus]);

  const loadTutorsAndHealth = useCallback(async (preferredId?: string) => {
    const [tRes, hRes, sRes] = await Promise.all([
      fetch("/api/tutors", { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
      fetch("/api/tutor-session", { cache: "no-store" }),
    ]);

    if (hRes.ok) {
      setHealth((await hRes.json()) as HealthInfo);
    }

    // Se lo stato della sessione non è disponibile si assume "non collegato" (il server controlla comunque)
    const sess: TutorSessionInfo = sRes.ok
      ? ((await sRes.json()) as TutorSessionInfo)
      : { demoMode: false, authConfigured: true, tutorId: null };
    setSession(sess);

    if (tRes.ok) {
      const data = (await tRes.json()) as { tutors: TutorSummary[] };
      // Fuori dalla modalità demo ogni tutor vede e gestisce solo se stesso
      const visible = sess.demoMode
        ? data.tutors
        : data.tutors.filter((t) => t.id === sess.tutorId);
      setTutors(visible);
      setSelectedTutorId((prev) => {
        if (preferredId && visible.some((t) => t.id === preferredId)) return preferredId;
        if (prev && visible.some((t) => t.id === prev)) return prev;
        return visible[0]?.id ?? "";
      });
    }
  }, []);

  const loadTutorData = useCallback(async (tutorId: string) => {
    if (!tutorId) return;
    setRefreshing(true);
    try {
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
    } finally {
      setRefreshing(false);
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

  // Pre-fill subject from the selected tutor's primary subject when switching
  useEffect(() => {
    if (selectedTutor?.subjects?.[0]) {
      setSubject(selectedTutor.subjects[0]);
    }
  }, [selectedTutor?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateSlot = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedTutorId || creatingSlot) return;

    const form = e.currentTarget;
    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      firstInvalid?.focus();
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
        setBanner({ type: "error", text: data.message ?? "Impossibile pubblicare lo slot." });
        return;
      }

      setTitle("");
      setActiveTab("slots");
      setBanner({
        type: "success",
        text: "Slot pubblicato. È già visibile e prenotabile dagli studenti.",
      });
      await Promise.all([loadTutorData(selectedTutorId), loadTutorsAndHealth(selectedTutorId)]);
    } finally {
      setCreatingSlot(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    setDeletingSlotId(slotId);
    setBanner(null);
    try {
      const res = await fetch(`/api/slots/${slotId}`, { method: "DELETE" });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setBanner({ type: "error", text: data.message ?? "Impossibile rimuovere lo slot." });
        return;
      }
      setBanner({ type: "info", text: "Slot rimosso dal calendario." });
      await Promise.all([loadTutorData(selectedTutorId), loadTutorsAndHealth(selectedTutorId)]);
    } finally {
      setDeletingSlotId(null);
    }
  };

  const handleSendReminder = async (bookingId: string) => {
    setSendingReminderId(bookingId);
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
        text: json.results?.[0]?.detail ?? "Promemoria inviato.",
      });
      await loadTutorData(selectedTutorId);
    } finally {
      setSendingReminderId(null);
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
          ? "Telegram collegato e messaggio di verifica inviato in chat."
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
          ? `Bot sincronizzato (${data.processed ?? 0} aggiornamenti elaborati).`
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
      const data = (await res.json()) as {
        tutor?: { id: string };
        accessLink?: string | null;
        message?: string;
      };
      if (!res.ok || !data.tutor) {
        setBanner({ type: "error", text: data.message ?? "Errore nella creazione del profilo." });
        return;
      }
      newTutorDialogRef.current?.close();
      const createdName = newTutorName.trim();
      setNewTutorName("");
      setNewTutorEmail("");
      setNewTutorDegree("");
      await loadTutorsAndHealth(data.tutor.id);
      setBanner({
        type: "success",
        text: data.accessLink
          ? `Profilo tutor "${createdName}" creato. Salva questo link personale per rientrare in futuro: ${data.accessLink}`
          : `Profilo tutor "${createdName}" creato e selezionato.`,
      });
    } finally {
      setCreatingTutor(false);
    }
  };

  const handleCopyAccessLink = async () => {
    const link = selectedTutor?.access_link;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setBanner({
        type: "success",
        text: "Link di accesso copiato. Tienilo privato: chi lo ha può gestire il tuo profilo.",
      });
    } catch {
      setBanner({ type: "info", text: `Il tuo link di accesso personale: ${link}` });
    }
  };

  const handleLogout = async () => {
    await fetch("/api/tutor-session", { method: "DELETE" });
    setSlots([]);
    setBookings([]);
    setBanner(null);
    await loadTutorsAndHealth();
  };

  // Skeleton state (Operate mode: zero centered spinners)
  if (loading) {
    return (
      <div className="space-y-8 animate-pulse" aria-busy="true" aria-label="Caricamento Area Tutor">
        <div className="flex gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-11 w-36 rounded-full bg-[#F2F4FB]" />
          ))}
        </div>
        <div className="h-32 rounded-3xl bg-[#F2F4FB]" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="h-96 rounded-3xl bg-[#F2F4FB] lg:col-span-7" />
          <div className="h-96 rounded-3xl bg-[#F2F4FB] lg:col-span-5" />
        </div>
      </div>
    );
  }

  const botUsername = health?.integrations.telegramBotUsername;
  const tutorTelegramDeepLink =
    botUsername && selectedTutor
      ? `https://t.me/${botUsername}?start=${encodeURIComponent(selectedTutor.telegram_link_token)}`
      : null;

  const selectedPhoto = selectedTutor ? getTutorPhoto(selectedTutor.name) : null;
  const firstName = selectedTutor?.name.split(" ")[0] ?? "";
  const demoMode = session?.demoMode ?? false;
  const needsLogin = session !== null && !session.demoMode && !session.tutorId;

  return (
    <div className="space-y-8">
      {needsLogin ? (
        /* =========================================================
            0. ACCESSO TUTOR (nessuna sessione e modalità demo spenta)
           ========================================================= */
        <section className="mx-auto max-w-xl space-y-5 py-10 text-center">
          <h1 className="font-editorial text-3xl text-[#151A30]">Area tutor</h1>
          {banner && (
            <p
              role={banner.type === "error" ? "alert" : "status"}
              className={`rounded-2xl border px-4 py-3 text-sm ${
                banner.type === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-950"
                  : "border-[#D3DCF7] bg-[#E8EDFC] text-[#151A30]"
              }`}
            >
              {banner.text}
            </p>
          )}
          {session?.authConfigured === false ? (
            <p className="text-[#5A607A]">
              L&apos;accesso dei tutor non è ancora configurato su questo server
              (manca la variabile <code>TUTOR_AUTH_SECRET</code>).
            </p>
          ) : (
            <>
              <p className="text-[#5A607A]">
                Per gestire i tuoi slot e le prenotazioni apri il <strong>link di accesso
                personale</strong> che hai ricevuto quando hai creato il profilo.
              </p>
              <p className="text-sm text-[#5A607A]">Non sei ancora un tutor?</p>
              <button
                type="button"
                onClick={() => newTutorDialogRef.current?.showModal()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#1F3FAE] px-6 text-sm font-semibold text-white transition hover:bg-[#18338F]"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Crea il tuo profilo tutor
              </button>
            </>
          )}
        </section>
      ) : (
      <>
      {/* =========================================================
          1. TUTOR PROFILE SWITCHER STRIP
         ========================================================= */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Seleziona profilo tutor">
          {tutors.map((t) => {
            const active = t.id === selectedTutorId;
            const photo = getTutorPhoto(t.name);
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedTutorId(t.id)}
                className={`inline-flex min-h-11 items-center gap-2.5 rounded-full border pr-4 pl-1.5 text-sm font-medium transition ${
                  active
                    ? "border-[#1F3FAE] bg-[#E8EDFC] font-semibold text-[#151A30]"
                    : "border-[#DFE2EC] bg-white text-[#5A607A] hover:border-[#1F3FAE]/50 hover:text-[#151A30]"
                }`}
              >
                {photo ? (
                  <img
                    src={photo}
                    alt=""
                    className="h-8 w-8 rounded-full object-cover"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white"
                    style={{ backgroundColor: t.avatar_color }}
                  >
                    {getInitials(t.name)}
                  </span>
                )}
                <span>{t.name}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedTutor?.access_link && (
            <button
              type="button"
              onClick={handleCopyAccessLink}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#DFE2EC] bg-white px-4 text-sm font-medium text-[#151A30] transition hover:border-[#1F3FAE] hover:text-[#1F3FAE]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Copia link di accesso
            </button>
          )}
          {demoMode ? (
            <button
              type="button"
              onClick={() => newTutorDialogRef.current?.showModal()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#DFE2EC] bg-white px-4 text-sm font-medium text-[#151A30] transition hover:border-[#1F3FAE] hover:text-[#1F3FAE]"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Nuovo tutor
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#DFE2EC] bg-white px-4 text-sm font-medium text-[#151A30] transition hover:border-[#1F3FAE] hover:text-[#1F3FAE]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Esci
            </button>
          )}
        </div>
      </div>

      {/* =========================================================
          2. TUTOR IDENTITY + UNIFIED METRICS BAR
         ========================================================= */}
      {selectedTutor && (
        <section className="flex flex-col justify-between gap-6 border-b border-[#DFE2EC] pb-8 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4">
            {selectedPhoto ? (
              <img
                src={selectedPhoto}
                alt={`Ritratto di ${selectedTutor.name}`}
                className="h-16 w-16 shrink-0 rounded-2xl object-cover ring-1 ring-[#DFE2EC]"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white"
                style={{ backgroundColor: selectedTutor.avatar_color }}
              >
                {getInitials(selectedTutor.name)}
              </div>
            )}

            <div className="min-w-0">
              <h1 className="font-editorial text-2xl text-[#151A30] sm:text-3xl">
                Area tutor di <span className="hl-mark">{firstName}</span>
              </h1>
              <p className="mt-0.5 truncate text-sm text-[#5A607A]">
                {selectedTutor.degree || selectedTutor.university} · {selectedTutor.email}
              </p>
            </div>
          </div>

          {/* Unified Restrained Metrics Strip */}
          <dl className="grid grid-cols-3 divide-x divide-[#DFE2EC] rounded-2xl bg-[#F2F4FB] px-2 py-3.5 sm:px-4">
            <div className="px-3 sm:px-5">
              <dt className="text-xs font-medium text-[#5A607A]">Slot liberi</dt>
              <dd className="tabular-nums mt-1 text-2xl font-bold text-[#151A30]">
                {selectedTutor.available_slots}
              </dd>
            </div>
            <div className="px-3 sm:px-5">
              <dt className="text-xs font-medium text-[#5A607A]">Lezioni pagate</dt>
              <dd className="tabular-nums mt-1 text-2xl font-bold text-[#151A30]">
                {selectedTutor.confirmed_bookings}
              </dd>
            </div>
            <div className="px-3 sm:px-5">
              <dt className="text-xs font-medium text-[#5A607A]">Incasso</dt>
              <dd className="tabular-nums mt-1 text-2xl font-bold text-[#1F3FAE]">
                {formatEur(selectedTutor.total_revenue_cents)}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Status Toast / Feedback Banner */}
      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-950"
              : banner.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-950"
              : "border-[#D3DCF7] bg-[#E8EDFC] text-[#151A30]"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Chiudi notifica"
            className="rounded-full p-1 opacity-65 transition hover:opacity-100"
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

      {/* =========================================================
          3. MAIN 2-COLUMN OPERATE WORKSPACE
         ========================================================= */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Tabbed Agenda & Bookings */}
        <section className="space-y-4 lg:col-span-7">
          {/* Clean Segmented Tabs + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Sezioni agenda tutor"
              className="inline-flex rounded-full bg-[#F2F4FB] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "slots"}
                onClick={() => setActiveTab("slots")}
                className={`tabular-nums min-h-10 rounded-full px-4 text-sm font-medium transition ${
                  activeTab === "slots"
                    ? "bg-white font-semibold text-[#151A30] shadow-xs"
                    : "text-[#5A607A] hover:text-[#151A30]"
                }`}
              >
                Slot pubblicati ({slots.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "bookings"}
                onClick={() => setActiveTab("bookings")}
                className={`tabular-nums min-h-10 rounded-full px-4 text-sm font-medium transition ${
                  activeTab === "bookings"
                    ? "bg-white font-semibold text-[#151A30] shadow-xs"
                    : "text-[#5A607A] hover:text-[#151A30]"
                }`}
              >
                Prenotazioni ({bookings.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (selectedTutorId) {
                  void Promise.all([
                    loadTutorData(selectedTutorId),
                    loadTutorsAndHealth(selectedTutorId),
                  ]);
                }
              }}
              disabled={refreshing}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#5A607A] transition hover:bg-[#F2F4FB] hover:text-[#151A30] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Aggiorna
            </button>
          </div>

          {/* TAB 1: PUBLISHED SLOTS */}
          {activeTab === "slots" && (
            <div className="overflow-hidden rounded-3xl border border-[#DFE2EC] bg-white">
              {slots.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-base font-semibold text-[#151A30]">
                    Nessuno slot ancora in calendario
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-[#5A607A]">
                    Pubblica il tuo primo orario nel pannello a destra: apparirà subito nella
                    ricerca degli studenti.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#DFE2EC]">
                  {slots.map((s) => {
                    const tile = getDateTileParts(s.start_time);
                    const duration = getDurationMinutes(s.start_time, s.end_time);
                    const isDeleting = deletingSlotId === s.id;
                    return (
                      <li
                        key={s.id}
                        className="flex flex-col justify-between gap-4 p-4 transition hover:bg-[#F9FAFE] sm:flex-row sm:items-center sm:px-5"
                      >
                        <div className="flex items-start gap-4">
                          {/* Compact Date Tile */}
                          <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#F2F4FB] py-2 text-center">
                            <span className="text-[11px] font-semibold text-[#5A607A] capitalize">
                              {tile.weekday}
                            </span>
                            <span className="tabular-nums text-lg leading-tight font-bold text-[#151A30]">
                              {tile.day}
                            </span>
                            <span className="text-[11px] text-[#5A607A] capitalize">
                              {tile.month}
                            </span>
                          </div>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-[15px] font-semibold text-[#151A30]">
                                {s.subject}
                              </p>
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                  s.status === "AVAILABLE"
                                    ? "bg-emerald-50 text-emerald-800"
                                    : s.status === "BOOKED"
                                    ? "bg-[#E8EDFC] text-[#1F3FAE]"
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
                            </div>

                            {s.title && (
                              <p className="text-sm text-[#5A607A]">{s.title}</p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5A607A]">
                              <span className="tabular-nums inline-flex items-center gap-1 font-medium text-[#151A30]">
                                <Clock className="h-3.5 w-3.5 text-[#5A607A]" aria-hidden="true" />
                                {formatSlotTime(s.start_time)} – {formatSlotTime(s.end_time)} ({duration}m)
                              </span>
                              <span className="inline-flex items-center gap-1">
                                {s.mode === "ONLINE" ? (
                                  <Video className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                {s.mode === "ONLINE" ? "Online" : s.location}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:shrink-0 sm:justify-end">
                          <span className="tabular-nums text-base font-bold text-[#151A30]">
                            {formatEur(s.price_cents)}
                          </span>

                          {s.status !== "BOOKED" ? (
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDeleteSlot(s.id)}
                              aria-label={`Elimina slot di ${s.subject} del ${formatSlotDate(s.start_time)}`}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#5A607A] transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          ) : (
                            <span
                              title="Slot già pagato e confermato"
                              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#E8EDFC] text-[#1F3FAE]"
                            >
                              <Check className="h-4 w-4" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* TAB 2: RECEIVED BOOKINGS */}
          {activeTab === "bookings" && (
            <div className="overflow-hidden rounded-3xl border border-[#DFE2EC] bg-white">
              {bookings.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-base font-semibold text-[#151A30]">
                    Nessuna prenotazione ricevuta finora
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-[#5A607A]">
                    Appena uno studente completa il pagamento su Stripe, la lezione apparirà qui con
                    link Calendar e pulsante per il promemoria Telegram.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#DFE2EC]">
                  {bookings.map((b) => {
                    const isSending = sendingReminderId === b.id;
                    return (
                      <li
                        key={b.id}
                        className="flex flex-col gap-4 p-4 transition hover:bg-[#F9FAFE] sm:px-5"
                      >
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                          <div className="flex items-start gap-3.5">
                            <span
                              aria-hidden="true"
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8EDFC] text-xs font-bold text-[#1F3FAE]"
                            >
                              {getInitials(b.student_name)}
                            </span>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-[#151A30]">
                                  {b.student_name}
                                </p>
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                    b.status === "CONFIRMED"
                                      ? "bg-emerald-50 text-emerald-800"
                                      : b.status === "PAYMENT_FAILED"
                                      ? "bg-rose-50 text-rose-800"
                                      : "bg-amber-50 text-amber-800"
                                  }`}
                                >
                                  {b.status === "CONFIRMED"
                                    ? "Confermata"
                                    : b.status === "PAYMENT_FAILED"
                                    ? "Carta rifiutata"
                                    : b.status === "PENDING_PAYMENT"
                                    ? "In pagamento"
                                    : b.status}
                                </span>
                              </div>
                              <p className="text-xs text-[#5A607A]">{b.student_email}</p>
                              <p className="tabular-nums pt-1 text-sm font-medium text-[#151A30]">
                                {b.subject} ·{" "}
                                <span className="font-normal text-[#5A607A] capitalize">
                                  {formatSlotRange(b.start_time, b.end_time)}
                                </span>
                              </p>
                              {b.student_notes && (
                                <p className="mt-1 rounded-xl bg-[#F2F4FB] px-3 py-1.5 text-xs text-[#383F5B]">
                                  {b.student_notes}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
                            <span className="tabular-nums text-base font-bold text-[#151A30]">
                              {formatEur(b.amount_cents)}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {b.google_event_link && (
                                <a
                                  href={b.google_event_link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[#E8EDFC] px-3 text-xs font-semibold text-[#1F3FAE] hover:bg-[#D8E1FA]"
                                >
                                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                  Evento
                                </a>
                              )}
                              {b.status === "CONFIRMED" && (
                                <button
                                  type="button"
                                  disabled={isSending}
                                  onClick={() => handleSendReminder(b.id)}
                                  className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#DFE2EC] bg-white px-3 text-xs font-semibold text-[#151A30] transition hover:border-[#1F3FAE] hover:text-[#1F3FAE] disabled:opacity-50"
                                >
                                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                                  {isSending
                                    ? "Invio..."
                                    : b.reminder_sent_at
                                    ? "Re-invia"
                                    : "Promemoria"}
                                </button>
                              )}
                              <Link
                                href={`/booking/${b.id}`}
                                className="inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold text-[#5A607A] hover:bg-[#F2F4FB] hover:text-[#151A30]"
                              >
                                Dettagli
                              </Link>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (5 cols, sticky): Slot Composer + Compact Automations */}
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-5">
          {/* Quick Slot Composer */}
          <section className="rounded-3xl bg-[#F2F4FB] p-6">
            <h2 className="text-lg font-bold text-[#151A30]">Pubblica un nuovo slot</h2>
            <p className="mt-0.5 text-pretty text-sm text-[#5A607A]">
              Disponibile subito per la prenotazione con blocco anti&nbsp;double-booking.
            </p>

            {/* Quick Subject Presets from Tutor's Subjects */}
            {selectedTutor && selectedTutor.subjects.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Materie rapide">
                {selectedTutor.subjects.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSubject(subj)}
                    className={`min-h-8 rounded-full px-3 text-xs font-medium transition ${
                      subject === subj
                        ? "bg-[#1F3FAE] text-white"
                        : "bg-white text-[#151A30] ring-1 ring-[#DFE2EC] hover:ring-[#1F3FAE]"
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleCreateSlot} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="slot-subject" className="mb-1 block text-xs font-semibold text-[#151A30]">
                    Materia <span aria-hidden="true" className="text-[#B8332A]">*</span>
                  </label>
                  <input
                    id="slot-subject"
                    type="text"
                    required
                    minLength={2}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Es. Analisi Matematica 1"
                    className="field-input min-h-11 w-full rounded-xl border border-[#D4D8E6] bg-white px-3.5 text-sm text-[#151A30]"
                  />
                </div>

                <div>
                  <label htmlFor="slot-price" className="mb-1 block text-xs font-semibold text-[#151A30]">
                    Prezzo (€) <span aria-hidden="true" className="text-[#B8332A]">*</span>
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
                    className="field-input tabular-nums min-h-11 w-full rounded-xl border border-[#D4D8E6] bg-white px-3 text-sm text-[#151A30]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="slot-title" className="mb-1 block text-xs font-semibold text-[#151A30]">
                  Argomento o traccia d&apos;esame
                </label>
                <input
                  id="slot-title"
                  type="text"
                  maxLength={180}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Es. Ripasso integrali e simulazione scritto"
                  className="min-h-11 w-full rounded-xl border border-[#D4D8E6] bg-white px-3.5 text-sm text-[#151A30] placeholder:text-[#5A607A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="slot-date" className="mb-1 block text-xs font-semibold text-[#151A30]">
                    Data <span aria-hidden="true" className="text-[#B8332A]">*</span>
                  </label>
                  <input
                    id="slot-date"
                    type="date"
                    required
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="tabular-nums min-h-11 w-full rounded-xl border border-[#D4D8E6] bg-white px-3 text-sm text-[#151A30]"
                  />
                </div>

                <div>
                  <label htmlFor="slot-time" className="mb-1 block text-xs font-semibold text-[#151A30]">
                    Ora inizio <span aria-hidden="true" className="text-[#B8332A]">*</span>
                  </label>
                  <input
                    id="slot-time"
                    type="time"
                    required
                    value={startTimeStr}
                    onChange={(e) => setStartTimeStr(e.target.value)}
                    className="tabular-nums min-h-11 w-full rounded-xl border border-[#D4D8E6] bg-white px-3 text-sm text-[#151A30]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <fieldset>
                  <legend className="mb-1 text-xs font-semibold text-[#151A30]">Durata</legend>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-white p-1 ring-1 ring-[#D4D8E6]">
                    {[30, 60, 90].map((m) => (
                      <label
                        key={m}
                        className={`tabular-nums flex min-h-9 cursor-pointer items-center justify-center rounded-lg text-xs font-semibold transition ${
                          durationMin === m
                            ? "bg-[#1F3FAE] text-white"
                            : "text-[#5A607A] hover:text-[#151A30]"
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
                        {m}m
                      </label>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className="mb-1 text-xs font-semibold text-[#151A30]">Modalità</legend>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 ring-1 ring-[#D4D8E6]">
                    {(
                      [
                        { id: "ONLINE", label: "Online" },
                        { id: "IN_PERSON", label: "Presenza" },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex min-h-9 cursor-pointer items-center justify-center rounded-lg text-xs font-semibold transition ${
                          mode === opt.id
                            ? "bg-[#1F3FAE] text-white"
                            : "text-[#5A607A] hover:text-[#151A30]"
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
                <label htmlFor="slot-location" className="mb-1 block text-xs font-semibold text-[#151A30]">
                  Luogo o link stanza <span className="font-normal text-[#5A607A]">(opzionale)</span>
                </label>
                <input
                  id="slot-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={
                    mode === "ONLINE"
                      ? "Google Meet (link automatico dopo conferma)"
                      : "Es. Biblioteca Matematica, Sapienza"
                  }
                  className="min-h-11 w-full rounded-xl border border-[#D4D8E6] bg-white px-3.5 text-sm text-[#151A30] placeholder:text-[#5A607A]"
                />
              </div>

              <button
                type="submit"
                disabled={creatingSlot}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1F3FAE] px-5 text-sm font-semibold text-white transition hover:bg-[#18338F] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {creatingSlot ? "Pubblicazione in corso..." : "Pubblica slot"}
              </button>
            </form>
          </section>

          {/* Compact Automations Panel (Google Calendar + Telegram Bot) */}
          <section className="overflow-hidden rounded-3xl border border-[#DFE2EC] bg-white">
            <div className="border-b border-[#DFE2EC] px-5 py-4">
              <h2 className="text-sm font-bold text-[#151A30]">Automazioni collegate</h2>
              <p className="mt-0.5 text-xs text-[#5A607A]">
                Sincronizza calendario e notifiche istantanee sulle prenotazioni.
              </p>
            </div>

            <div className="divide-y divide-[#DFE2EC]">
              {/* Row 1: Google Calendar */}
              <div className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[#1F3FAE]" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[#151A30]">Google Calendar</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        selectedTutor?.google_connected
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-[#F2F4FB] text-[#5A607A]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${
                          selectedTutor?.google_connected ? "bg-emerald-600" : "bg-[#9AA0B8]"
                        }`}
                      />
                      {selectedTutor?.google_connected ? "Attivo" : "Off"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#5A607A]">
                    Crea eventi automatici con invito allo studente.
                  </p>
                </div>

                {selectedTutor && (
                  <a
                    href={`/api/google/auth?tutorId=${encodeURIComponent(selectedTutor.id)}`}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#DFE2EC] bg-white px-4 text-xs font-semibold text-[#151A30] transition hover:border-[#1F3FAE] hover:text-[#1F3FAE]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {selectedTutor.google_connected ? "Ricollega" : "Collega"}
                  </a>
                )}
              </div>

              {/* Row 2: Telegram Bot */}
              <div className="space-y-3 px-5 py-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Send className="h-4 w-4 text-[#1F3FAE]" aria-hidden="true" />
                      <span className="text-sm font-semibold text-[#151A30]">
                        Telegram {botUsername ? `@${botUsername}` : ""}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          selectedTutor?.telegram_connected
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-[#F2F4FB] text-[#5A607A]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            selectedTutor?.telegram_connected ? "bg-emerald-600" : "bg-[#9AA0B8]"
                          }`}
                        />
                        {selectedTutor?.telegram_connected ? "Attivo" : "Off"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#5A607A]">
                      Avvisi istantanei alla prenotazione e promemoria.
                    </p>
                  </div>

                  {tutorTelegramDeepLink && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <a
                        href={tutorTelegramDeepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#E8EDFC] px-4 text-xs font-semibold text-[#1F3FAE] transition hover:bg-[#D8E1FA]"
                      >
                        Collega bot
                      </a>
                      <button
                        type="button"
                        onClick={handlePollTelegram}
                        disabled={busyIntegration}
                        title="Sincronizza collegamento Telegram"
                        aria-label="Sincronizza collegamento Telegram"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DFE2EC] text-[#5A607A] hover:border-[#1F3FAE] hover:text-[#1F3FAE]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Progressive Disclosure for manual Chat ID */}
                <details className="text-xs text-[#5A607A]">
                  <summary className="cursor-pointer font-medium hover:text-[#151A30]">
                    Inserisci Chat ID manualmente
                  </summary>
                  <form onSubmit={handleLinkTutorTelegram} className="mt-2.5 flex gap-2">
                    <label htmlFor="tutor-tg-id" className="visually-hidden">
                      Chat ID Telegram del tutor
                    </label>
                    <input
                      id="tutor-tg-id"
                      type="text"
                      placeholder="Es. 123456789"
                      value={tutorChatId}
                      onChange={(e) => setTutorChatId(e.target.value)}
                      className="min-h-10 flex-1 rounded-xl border border-[#D4D8E6] bg-[#F9FAFE] px-3 text-sm text-[#151A30]"
                    />
                    <button
                      type="submit"
                      disabled={busyIntegration || !tutorChatId.trim()}
                      className="min-h-10 rounded-full bg-[#151A30] px-4 text-xs font-semibold text-white hover:bg-[#1F3FAE] disabled:opacity-45"
                    >
                      Salva
                    </button>
                  </form>
                </details>
              </div>
            </div>
          </section>
        </aside>
      </div>
      </>
      )}

      {/* =========================================================
          NATIVE <dialog> FOR CREATING A NEW TUTOR
         ========================================================= */}
      <dialog
        ref={newTutorDialogRef}
        aria-labelledby="new-tutor-title"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="rounded-3xl border border-[#DFE2EC] bg-white p-6 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 id="new-tutor-title" className="font-editorial text-2xl text-[#151A30]">
                Nuovo profilo tutor
              </h1>
              <p className="mt-0.5 text-sm text-[#5A607A]">
                Aggiungi uno studente tutor per pubblicare subito nuovi slot.
              </p>
            </div>
            <button
              type="button"
              onClick={() => newTutorDialogRef.current?.close()}
              aria-label="Chiudi"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#5A607A] hover:bg-[#F2F4FB] hover:text-[#151A30]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleCreateTutor} className="mt-5 space-y-4">
            <div>
              <label htmlFor="nt-name" className="mb-1 block text-sm font-medium text-[#151A30]">
                Nome e cognome <span aria-hidden="true" className="text-[#B8332A]">*</span>
              </label>
              <input
                id="nt-name"
                type="text"
                required
                minLength={2}
                value={newTutorName}
                onChange={(e) => setNewTutorName(e.target.value)}
                placeholder="Matteo Rossi"
                className="field-input min-h-12 w-full rounded-xl border border-[#D4D8E6] px-3.5 text-[#151A30]"
              />
            </div>

            <div>
              <label htmlFor="nt-email" className="mb-1 block text-sm font-medium text-[#151A30]">
                Email universitaria <span aria-hidden="true" className="text-[#B8332A]">*</span>
              </label>
              <input
                id="nt-email"
                type="email"
                required
                autoCorrect="off"
                autoCapitalize="none"
                value={newTutorEmail}
                onChange={(e) => setNewTutorEmail(e.target.value)}
                placeholder="matteo.rossi@studenti.uniroma1.it"
                className="field-input min-h-12 w-full rounded-xl border border-[#D4D8E6] px-3.5 text-[#151A30]"
              />
            </div>

            <div>
              <label htmlFor="nt-degree" className="mb-1 block text-sm font-medium text-[#151A30]">
                Corso di laurea
              </label>
              <input
                id="nt-degree"
                type="text"
                value={newTutorDegree}
                onChange={(e) => setNewTutorDegree(e.target.value)}
                placeholder="Ingegneria Gestionale — 3° anno"
                className="min-h-12 w-full rounded-xl border border-[#D4D8E6] px-3.5 text-[#151A30]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => newTutorDialogRef.current?.close()}
                className="min-h-11 rounded-full border border-[#DFE2EC] px-5 text-sm font-medium text-[#151A30] hover:bg-[#F2F4FB]"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={creatingTutor}
                className="min-h-11 rounded-full bg-[#1F3FAE] px-6 text-sm font-semibold text-white transition hover:bg-[#18338F] disabled:opacity-50"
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
