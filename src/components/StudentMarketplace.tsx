"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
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

export interface PublicSlot {
  id: string;
  tutor_id: string;
  subject: string;
  title: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string;
  start_time: string;
  end_time: string;
  price_cents: number;
  status: string;
  tutor_name: string;
  tutor_university: string;
  tutor_degree: string;
  tutor_bio: string;
  tutor_avatar_color: string;
  tutor_google_connected: boolean;
  tutor_telegram_connected: boolean;
}

interface Props {
  initialSlots: PublicSlot[];
  initialSubjects: string[];
}

export function StudentMarketplace({ initialSlots, initialSubjects }: Props) {
  const router = useRouter();
  const [slots, setSlots] = useState<PublicSlot[]>(initialSlots);
  const [subjects, setSubjects] = useState<string[]>(initialSubjects);
  const [selectedSubject, setSelectedSubject] = useState<string>("ALL");
  const [selectedMode, setSelectedMode] = useState<"ALL" | "ONLINE" | "IN_PERSON">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Booking dialog state
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [activeSlot, setActiveSlot] = useState<PublicSlot | null>(null);
  const [studentName, setStudentName] = useState("");
  const [studentEmail, setStudentEmail] = useState("");
  const [studentNotes, setStudentNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<{
    code?: string;
    message: string;
  } | null>(null);

  const refreshSlots = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/slots", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          slots: PublicSlot[];
          subjects: string[];
        };
        setSlots(data.slots);
        setSubjects(data.subjects);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  // Light-dismiss fallback for browsers without native <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e) && !isSubmitting) {
        dialog.close();
      }
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, [isSubmitting]);

  const openBookingModal = (slot: PublicSlot) => {
    setActiveSlot(slot);
    setBookingError(null);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      setTimeout(() => nameInputRef.current?.focus(), 0);
    }
  };

  const closeBookingModal = () => {
    if (isSubmitting) return;
    dialogRef.current?.close();
    setActiveSlot(null);
    setBookingError(null);
  };

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slots.filter((slot) => {
      if (selectedSubject !== "ALL" && slot.subject !== selectedSubject) return false;
      if (selectedMode !== "ALL" && slot.mode !== selectedMode) return false;
      if (q) {
        const hay =
          `${slot.subject} ${slot.title} ${slot.tutor_name} ${slot.tutor_degree} ${slot.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [slots, selectedSubject, selectedMode, searchQuery]);

  const handleBookingSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeSlot || isSubmitting) return;

    const form = e.currentTarget;
    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      firstInvalid?.focus();
      form.reportValidity();
      return;
    }

    setIsSubmitting(true);
    setBookingError(null);

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slotId: activeSlot.id,
          studentName: studentName.trim(),
          studentEmail: studentEmail.trim(),
          studentNotes: studentNotes.trim(),
        }),
      });

      const data = (await res.json()) as {
        bookingId?: string;
        checkoutUrl?: string;
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        setBookingError({
          code: data.error,
          message:
            data.message ?? "Impossibile completare la prenotazione. Riprova.",
        });
        if (res.status === 409) {
          // Immediately refresh slot availability when another student grabbed it
          void refreshSlots();
        }
        return;
      }

      if (data.checkoutUrl) {
        dialogRef.current?.close();
        if (data.checkoutUrl.startsWith("http")) {
          window.location.href = data.checkoutUrl;
        } else {
          router.push(data.checkoutUrl);
        }
      }
    } catch {
      setBookingError({
        message: "Errore di connessione. Controlla la rete e riprova.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Flow Header — Clear, zero-friction onboarding */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nessuna registrazione richiesta · Prenoti in 30 secondi</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Scegli uno slot e prenota la tua lezione
            </h1>
            <p className="max-w-2xl text-sm text-slate-600 sm:text-base">
              Slot pubblicati in tempo reale da tutor universitari verificati.
              Blocco anti-doppia prenotazione garantito, pagamento sicuro con Stripe
              e conferma automatica su Calendar e Telegram.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              No double-booking
            </span>
            <button
              type="button"
              onClick={refreshSlots}
              disabled={isRefreshing}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Aggiorna slot
            </button>
          </div>
        </div>

        {/* Step Indicator */}
        <ol
          aria-label="Come funziona"
          className="mt-5 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 text-xs text-slate-600 sm:grid-cols-3"
        >
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
              1
            </span>
            <span>
              <strong className="text-slate-900">Scegli lo slot</strong> per materia e orario
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
              2
            </span>
            <span>
              <strong className="text-slate-900">Inserisci nome ed email</strong> e paga con Stripe
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
              3
            </span>
            <span>
              <strong className="text-slate-900">Conferma immediata</strong> + promemoria automatici
            </span>
          </li>
        </ol>
      </section>

      {/* Search & Filters */}
      <search aria-label="Filtra gli slot disponibili">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <label htmlFor="slot-search" className="visually-hidden">
                Cerca materia, argomento o tutor
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="slot-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca materia, argomento o nome tutor (es. Analisi, Algoritmi)..."
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-slate-900 placeholder:text-slate-400"
              />
            </div>

            <fieldset className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <legend className="visually-hidden">Modalità lezione</legend>
              {(
                [
                  { id: "ALL", label: "Tutte" },
                  { id: "ONLINE", label: "Online" },
                  { id: "IN_PERSON", label: "In presenza" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selectedMode === opt.id}
                  onClick={() => setSelectedMode(opt.id)}
                  className={`min-h-10 rounded-lg px-3.5 text-sm font-medium transition ${
                    selectedMode === opt.id
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </fieldset>
          </div>

          {/* Subject Pills */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtra per materia">
            <button
              type="button"
              aria-pressed={selectedSubject === "ALL"}
              onClick={() => setSelectedSubject("ALL")}
              className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition ${
                selectedSubject === "ALL"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Tutte le materie ({slots.length})
            </button>
            {subjects.map((subj) => (
              <button
                key={subj}
                type="button"
                aria-pressed={selectedSubject === subj}
                onClick={() => setSelectedSubject(subj)}
                className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition ${
                  selectedSubject === subj
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {subj}
              </button>
            ))}
          </div>
        </div>
      </search>

      {/* Live Results Count */}
      <div className="flex items-center justify-between text-sm text-slate-600" aria-live="polite">
        <span>
          <strong className="font-semibold text-slate-900">{filteredSlots.length}</strong>{" "}
          {filteredSlots.length === 1 ? "slot disponibile" : "slot disponibili"}
        </span>
        {(selectedSubject !== "ALL" || selectedMode !== "ALL" || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setSelectedSubject("ALL");
              setSelectedMode("ALL");
              setSearchQuery("");
            }}
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            Rimuovi filtri
          </button>
        )}
      </div>

      {/* Slots Grid */}
      {filteredSlots.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-900">
            Nessuno slot disponibile con questi filtri
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Prova a rimuovere i filtri oppure pubblica un nuovo slot dalla Dashboard Tutor.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredSlots.map((slot) => {
            const duration = getDurationMinutes(slot.start_time, slot.end_time);
            return (
              <article
                key={slot.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
              >
                <div>
                  {/* Top Row: Subject + Mode */}
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                      {slot.subject}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                        slot.mode === "ONLINE"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {slot.mode === "ONLINE" ? (
                        <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {slot.mode === "ONLINE" ? "Online" : "In presenza"}
                    </span>
                  </div>

                  {/* Title */}
                  <h2 className="mt-3 text-base font-bold text-slate-900">
                    {slot.title || `Ripetizione di ${slot.subject}`}
                  </h2>

                  {/* Date & Time Highlight */}
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
                    <div className="flex items-center gap-2 font-semibold text-slate-900">
                      <Calendar className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                      <span className="capitalize">{formatSlotDate(slot.start_time)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {formatSlotTime(slot.start_time)} – {formatSlotTime(slot.end_time)}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
                        {duration} min
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-xs text-slate-500" title={slot.location}>
                      {slot.location}
                    </p>
                  </div>

                  {/* Tutor Info */}
                  <div className="mt-4 flex items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ backgroundColor: slot.tutor_avatar_color }}
                      aria-hidden="true"
                    >
                      {getInitials(slot.tutor_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {slot.tutor_name}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {slot.tutor_degree || slot.tutor_university}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Price + CTA */}
                <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div>
                    <span className="block text-xs text-slate-500">Totale lezione</span>
                    <span className="text-xl font-bold text-slate-900">
                      {formatEur(slot.price_cents)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openBookingModal(slot)}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 active:scale-[0.99]"
                  >
                    Prenota ora
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Native Accessible <dialog> Booking Modal (Modern Web Guidance) */}
      <dialog
        ref={dialogRef}
        aria-labelledby="booking-dialog-title"
        {...({ closedby: "any" } as Record<string, string>)}
        onCancel={(e) => {
          if (isSubmitting) e.preventDefault();
        }}
      >
        {activeSlot && (
          <div className="max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 id="booking-dialog-title" className="text-xl font-bold text-slate-900">
                  Completa la prenotazione
                </h1>
                <p className="mt-0.5 text-sm text-slate-600">
                  Blocchiamo lo slot per 10 minuti durante il pagamento.
                </p>
              </div>
              <button
                type="button"
                onClick={closeBookingModal}
                disabled={isSubmitting}
                aria-label="Chiudi finestra prenotazione"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Selected Slot Summary */}
            <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-indigo-950">{activeSlot.subject}</span>
                <span className="text-base font-bold text-indigo-700">
                  {formatEur(activeSlot.price_cents)}
                </span>
              </div>
              <p className="mt-1 text-slate-700">
                Tutor: <strong>{activeSlot.tutor_name}</strong>
              </p>
              <p className="mt-0.5 text-slate-700 capitalize">
                {formatSlotRange(activeSlot.start_time, activeSlot.end_time)}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">{activeSlot.location}</p>
            </div>

            {/* Server Error Banner (e.g. 409 Slot already taken) */}
            {bookingError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {bookingError.code === "SLOT_ALREADY_TAKEN"
                      ? "Slot non più disponibile"
                      : "Attenzione"}
                  </p>
                  <p>{bookingError.message}</p>
                  {bookingError.code === "SLOT_ALREADY_TAKEN" && (
                    <button
                      type="button"
                      onClick={closeBookingModal}
                      className="mt-1 inline-flex text-xs font-bold text-red-800 underline"
                    >
                      Torna agli altri slot disponibili
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Booking Form */}
            <form onSubmit={handleBookingSubmit} className="mt-5 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="student-name"
                  className="mb-1 block text-sm font-semibold text-slate-800"
                >
                  Nome e cognome <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  ref={nameInputRef}
                  id="student-name"
                  name="studentName"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="name"
                  enterKeyHint="next"
                  placeholder="Es. Chiara Bianchi"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="field-input min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
                <div className="field-error">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Inserisci il tuo nome e cognome (almeno 2 caratteri).</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-email"
                  className="mb-1 block text-sm font-semibold text-slate-800"
                >
                  Email <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <p id="email-hint" className="mb-1 text-xs text-slate-500">
                  Usata per la ricevuta e l&apos;invito su Google Calendar.
                </p>
                <input
                  id="student-email"
                  name="studentEmail"
                  type="email"
                  required
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-describedby="email-hint"
                  placeholder="chiara.bianchi@studenti.uniroma1.it"
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  className="field-input min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
                <div className="field-error">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Inserisci un indirizzo email valido (es. nome@universita.it).</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-notes"
                  className="mb-1 block text-sm font-semibold text-slate-800"
                >
                  Argomenti da ripassare <span className="font-normal text-slate-500">(opzionale)</span>
                </label>
                <textarea
                  id="student-notes"
                  name="studentNotes"
                  rows={2}
                  maxLength={400}
                  placeholder="Es. Ho difficoltà sugli integrali per parti e lo studio delle serie."
                  value={studentNotes}
                  onChange={(e) => setStudentNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  Pagamento sicuro Stripe
                </span>
                <span className="inline-flex items-center gap-1">
                  <Send className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                  Promemoria Telegram
                </span>
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Sync Calendar
                </span>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeBookingModal}
                  disabled={isSubmitting}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Blocco slot e avvio Stripe..."
                    : `Paga ${formatEur(activeSlot.price_cents)} con Stripe`}
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>
    </div>
  );
}
