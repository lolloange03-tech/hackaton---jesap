"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  FileCheck2,
  Lightbulb,
  Lock,
  MapPin,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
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

type ViewMode = "quiz" | "results" | "catalog";
type GoalId = "exam" | "concept" | "oral" | "exercises";
type ModePref = "ONLINE" | "IN_PERSON" | "ANY";

const GOALS: Array<{
  id: GoalId;
  title: string;
  subtitle: string;
  noteText: string;
  icon: typeof Target;
}> = [
  {
    id: "exam",
    title: "Superare un esame imminente",
    subtitle: "Ripasso mirato sugli argomenti chiave e tracce d'esame",
    noteText: "Obiettivo: preparare al meglio un esame imminente con esercizi mirati.",
    icon: Target,
  },
  {
    id: "concept",
    title: "Sbloccare un argomento difficile",
    subtitle: "Spiegazione chiara, calma e passo-passo senza dare nulla per scontato",
    noteText: "Obiettivo: capire bene un argomento su cui mi sono bloccato/a.",
    icon: Lightbulb,
  },
  {
    id: "oral",
    title: "Simulare un orale o un esonero",
    subtitle: "Domande realistiche, correzione immediata e consigli pratici",
    noteText: "Obiettivo: fare una simulazione pratica per orale o esonero.",
    icon: MessageSquare,
  },
  {
    id: "exercises",
    title: "Rivedere esercizi o un progetto",
    subtitle: "Lavoriamo insieme sui tuoi appunti, fogli d'esercizi o codice",
    noteText: "Obiettivo: rivedere e correggere insieme esercizi o progetto.",
    icon: FileCheck2,
  },
];

const MODE_OPTIONS: Array<{
  id: ModePref;
  title: string;
  subtitle: string;
  icon: typeof Video;
}> = [
  {
    id: "ONLINE",
    title: "Online in videochiamata",
    subtitle: "Comodo da casa o dall'aula studio, link automatico dopo la conferma",
    icon: Video,
  },
  {
    id: "IN_PERSON",
    title: "In presenza in università",
    subtitle: "Biblioteca o aula studio vicino alla tua facoltà",
    icon: MapPin,
  },
  {
    id: "ANY",
    title: "Indifferente, il prima possibile",
    subtitle: "Mostrami tutti i tutor migliori sia online che in presenza",
    icon: Sparkles,
  },
];

interface MatchedTutorGroup {
  tutorId: string;
  tutorName: string;
  tutorUniversity: string;
  tutorDegree: string;
  tutorBio: string;
  tutorAvatarColor: string;
  googleConnected: boolean;
  telegramConnected: boolean;
  matchScore: number;
  exactMatch: boolean;
  reasons: string[];
  slots: PublicSlot[];
}

export function StudentMarketplace({ initialSlots, initialSubjects }: Props) {
  const router = useRouter();
  const [slots, setSlots] = useState<PublicSlot[]>(initialSlots);
  const [subjects, setSubjects] = useState<string[]>(initialSubjects);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Unobravo / Serenis guided matching state
  const [viewMode, setViewMode] = useState<ViewMode>("quiz");
  const [quizStep, setQuizStep] = useState<1 | 2 | 3>(1);
  const [quizSubject, setQuizSubject] = useState<string>("ALL");
  const [quizGoal, setQuizGoal] = useState<GoalId | null>(null);
  const [quizMode, setQuizMode] = useState<ModePref>("ANY");
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);

  // Catalog filter state
  const [selectedSubject, setSelectedSubject] = useState<string>("ALL");
  const [selectedMode, setSelectedMode] = useState<"ALL" | "ONLINE" | "IN_PERSON">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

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

  // Move focus to step heading when changing quiz steps (accessibility best practice)
  useEffect(() => {
    if (viewMode === "quiz") {
      stepHeadingRef.current?.focus();
    }
  }, [quizStep, viewMode]);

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

  const subjectCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of slots) {
      counts.set(s.subject, (counts.get(s.subject) ?? 0) + 1);
    }
    return counts;
  }, [slots]);

  // Compute personalized tutor matches from quiz answers
  const matchedTutors = useMemo<MatchedTutorGroup[]>(() => {
    const goalMeta = GOALS.find((g) => g.id === quizGoal);

    const byTutor = new Map<string, PublicSlot[]>();
    for (const slot of slots) {
      const arr = byTutor.get(slot.tutor_id) ?? [];
      arr.push(slot);
      byTutor.set(slot.tutor_id, arr);
    }

    const groups: MatchedTutorGroup[] = [];

    for (const [tutorId, tutorSlots] of byTutor.entries()) {
      const subjectMatches =
        quizSubject === "ALL"
          ? tutorSlots
          : tutorSlots.filter((s) => s.subject === quizSubject);

      if (quizSubject !== "ALL" && subjectMatches.length === 0) {
        continue;
      }

      const modeMatches =
        quizMode === "ANY"
          ? subjectMatches
          : subjectMatches.filter((s) => s.mode === quizMode);

      const hasExactMode = modeMatches.length > 0;
      const chosenSlots = hasExactMode ? modeMatches : subjectMatches;
      const rep = chosenSlots[0];

      let score = 88;
      if (quizSubject === "ALL" || rep.subject === quizSubject) score += 6;
      if (quizMode === "ANY" || hasExactMode) score += 4;
      if (rep.tutor_google_connected || rep.tutor_telegram_connected) score += 1;
      score = Math.min(99, score);

      const reasons: string[] = [];
      if (quizSubject !== "ALL") {
        reasons.push(`Specializzato in ${quizSubject}`);
      } else {
        reasons.push(`Tiene lezioni di ${rep.subject}`);
      }
      if (hasExactMode && quizMode !== "ANY") {
        reasons.push(
          quizMode === "ONLINE"
            ? "Disponibile online su Google Meet"
            : "Disponibile in presenza in università"
        );
      } else if (quizMode !== "ANY") {
        reasons.push(
          rep.mode === "ONLINE"
            ? "Disponibile subito online (alternativa più veloce)"
            : "Disponibile in presenza in ateneo"
        );
      }
      if (goalMeta) {
        reasons.push(`Ideale per: ${goalMeta.title.toLowerCase()}`);
      }

      groups.push({
        tutorId,
        tutorName: rep.tutor_name,
        tutorUniversity: rep.tutor_university,
        tutorDegree: rep.tutor_degree,
        tutorBio: rep.tutor_bio,
        tutorAvatarColor: rep.tutor_avatar_color,
        googleConnected: rep.tutor_google_connected,
        telegramConnected: rep.tutor_telegram_connected,
        matchScore: score,
        exactMatch: hasExactMode,
        reasons,
        slots: chosenSlots,
      });
    }

    return groups.sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return (
        new Date(a.slots[0].start_time).getTime() -
        new Date(b.slots[0].start_time).getTime()
      );
    });
  }, [slots, quizSubject, quizGoal, quizMode]);

  const filteredCatalogSlots = useMemo(() => {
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

  const openBookingModal = (slot: PublicSlot) => {
    setActiveSlot(slot);
    setBookingError(null);
    const goalMeta = GOALS.find((g) => g.id === quizGoal);
    if (goalMeta && !studentNotes) {
      setStudentNotes(goalMeta.noteText);
    }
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

  const resetQuiz = () => {
    setQuizStep(1);
    setQuizSubject("ALL");
    setQuizGoal(null);
    setQuizMode("ANY");
    setViewMode("quiz");
  };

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

  const selectedGoalObj = GOALS.find((g) => g.id === quizGoal);

  return (
    <div className="space-y-8">
      {/* =========================================================
          MODE 1: UNOBRAVO / SERENIS GUIDED MATCHING QUESTIONNAIRE
         ========================================================= */}
      {viewMode === "quiz" && (
        <section className="mx-auto max-w-4xl space-y-6">
          {/* Editorial Intro Header */}
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF3EF] px-3.5 py-1.5 text-xs font-semibold text-[#1E4D40]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Questionario di matching · 20 secondi · Zero registrazione
            </span>
            <h1 className="font-editorial mt-3 text-3xl font-semibold tracking-tight text-[#1C2B27] sm:text-4xl">
              Trova il tutor universitario giusto per te
            </h1>
            <p className="mx-auto mt-2 max-w-xl text-sm text-[#52635E] sm:text-base">
              Rispondi a 3 domande veloci per trovare lo studente tutor più compatibile con la
              tua materia e prenotare subito il tuo slot.
            </p>
          </div>

          {/* Warm Guided Card */}
          <div className="rounded-3xl border border-[#E6DFD5] bg-white p-6 shadow-sm sm:p-8">
            {/* Progress Header */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {quizStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setQuizStep((s) => (s === 3 ? 2 : 1))}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E6DFD5] px-3 text-xs font-semibold text-[#384B46] transition hover:bg-[#F3EFE8]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Indietro
                  </button>
                )}
                <span className="text-xs font-semibold tracking-wide text-[#52635E] uppercase">
                  Domanda {quizStep} di 3
                </span>
              </div>

              <button
                type="button"
                onClick={() => setViewMode("catalog")}
                className="text-xs font-semibold text-[#1E4D40] underline-offset-4 hover:underline"
              >
                Salta e vedi tutti gli slot ({slots.length}) →
              </button>
            </div>

            {/* Smooth Progress Bar */}
            <div
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#F3EFE8]"
              role="progressbar"
              aria-valuenow={quizStep}
              aria-valuemin={1}
              aria-valuemax={3}
              aria-label={`Passaggio ${quizStep} di 3`}
            >
              <div
                className="h-full rounded-full bg-[#1E4D40] transition-all duration-300"
                style={{ width: `${(quizStep / 3) * 100}%` }}
              />
            </div>

            {/* STEP 1: Subject */}
            {quizStep === 1 && (
              <div className="mt-7">
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-editorial text-2xl font-semibold text-[#1C2B27] outline-none"
                >
                  Su quale materia vuoi lavorare oggi?
                </h2>
                <p className="mt-1 text-sm text-[#52635E]">
                  Seleziona un esame per vedere subito i tutor con slot liberi.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {subjects.map((subj) => {
                    const count = subjectCounts.get(subj) ?? 0;
                    const active = quizSubject === subj;
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => {
                          setQuizSubject(subj);
                          setQuizStep(2);
                        }}
                        className={`group flex min-h-16 items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                          active
                            ? "border-[#1E4D40] bg-[#EAF3EF]"
                            : "border-[#E6DFD5] bg-[#FAF8F5]/60 hover:border-[#1E4D40]/60 hover:bg-[#EAF3EF]/50"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1E4D40] shadow-2xs ring-1 ring-[#E6DFD5]">
                            <BookOpen className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <div>
                            <span className="block text-sm font-bold text-[#1C2B27]">
                              {subj}
                            </span>
                            <span className="text-xs text-[#52635E]">
                              {count} {count === 1 ? "slot disponibile" : "slot disponibili"}
                            </span>
                          </div>
                        </div>
                        <ArrowRight
                          className="h-4 w-4 shrink-0 text-[#52635E] transition group-hover:translate-x-0.5 group-hover:text-[#1E4D40]"
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setQuizSubject("ALL");
                      setQuizStep(2);
                    }}
                    className="group flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-dashed border-[#C9C0B3] bg-white p-4 text-left transition hover:border-[#1E4D40] hover:bg-[#F3EFE8]/60 sm:col-span-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3EFE8] text-[#1E4D40]">
                        <Compass className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <span className="block text-sm font-bold text-[#1C2B27]">
                          Mostrami tutte le materie disponibili
                        </span>
                        <span className="text-xs text-[#52635E]">
                          Confronta tutti i {slots.length} slot aperti in piattaforma
                        </span>
                      </div>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#52635E] transition group-hover:translate-x-0.5 group-hover:text-[#1E4D40]"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: Goal */}
            {quizStep === 2 && (
              <div className="mt-7">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F3EFE8] px-3 py-1 text-xs font-semibold text-[#384B46]">
                  Materia scelta: {quizSubject === "ALL" ? "Tutte le materie" : quizSubject}
                </div>
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-editorial mt-3 text-2xl font-semibold text-[#1C2B27] outline-none"
                >
                  Qual è il tuo obiettivo principale?
                </h2>
                <p className="mt-1 text-sm text-[#52635E]">
                  Lo comunicheremo automaticamente al tutor così preparerà la lezione su misura per te.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {GOALS.map((goal) => {
                    const Icon = goal.icon;
                    const active = quizGoal === goal.id;
                    return (
                      <button
                        key={goal.id}
                        type="button"
                        onClick={() => {
                          setQuizGoal(goal.id);
                          setStudentNotes(goal.noteText);
                          setQuizStep(3);
                        }}
                        className={`group flex items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                          active
                            ? "border-[#1E4D40] bg-[#EAF3EF]"
                            : "border-[#E6DFD5] bg-[#FAF8F5]/60 hover:border-[#1E4D40]/60 hover:bg-[#EAF3EF]/50"
                        }`}
                      >
                        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1E4D40] shadow-2xs ring-1 ring-[#E6DFD5]">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="flex-1">
                          <span className="block text-sm font-bold text-[#1C2B27]">
                            {goal.title}
                          </span>
                          <span className="mt-0.5 block text-xs text-[#52635E]">
                            {goal.subtitle}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 3: Mode Preference */}
            {quizStep === 3 && (
              <div className="mt-7">
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-[#F3EFE8] px-3 py-1 text-xs font-semibold text-[#384B46]">
                    {quizSubject === "ALL" ? "Tutte le materie" : quizSubject}
                  </span>
                  {selectedGoalObj && (
                    <span className="rounded-full bg-[#F3EFE8] px-3 py-1 text-xs font-semibold text-[#384B46]">
                      {selectedGoalObj.title}
                    </span>
                  )}
                </div>

                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-editorial mt-3 text-2xl font-semibold text-[#1C2B27] outline-none"
                >
                  Come preferisci svolgere la lezione?
                </h2>
                <p className="mt-1 text-sm text-[#52635E]">
                  Ultimo passaggio: ti mostriamo subito i tutor compatibili con i loro orari liberi.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-3">
                  {MODE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setQuizMode(opt.id);
                          setViewMode("results");
                        }}
                        className="group flex min-h-18 items-center justify-between gap-4 rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5]/60 p-4 text-left transition hover:border-[#1E4D40] hover:bg-[#EAF3EF]/60"
                      >
                        <div className="flex items-center gap-3.5">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#1E4D40] shadow-2xs ring-1 ring-[#E6DFD5]">
                            <Icon className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <div>
                            <span className="block text-sm font-bold text-[#1C2B27]">
                              {opt.title}
                            </span>
                            <span className="block text-xs text-[#52635E]">
                              {opt.subtitle}
                            </span>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E4D40] px-3.5 py-1.5 text-xs font-semibold text-white transition group-hover:bg-[#163B31]">
                          Vedi match
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Trust Footer inside Quiz */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-[#F0EAE0] pt-5 text-xs text-[#52635E]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#1E4D40]" aria-hidden="true" />
                Blocco anti doppia prenotazione
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-[#1E4D40]" aria-hidden="true" />
                Pagamento sicuro con Stripe
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Send className="h-4 w-4 text-[#1E4D40]" aria-hidden="true" />
                Conferma e promemoria Telegram &amp; Calendar
              </span>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================
          MODE 2: PERSONALIZED MATCH RESULTS (SERENIS / UNOBRAVO)
         ========================================================= */}
      {viewMode === "results" && (
        <section className="space-y-6">
          {/* Warm Match Summary Banner */}
          <div className="rounded-3xl border border-[#CFE2DA] bg-[#EAF3EF] p-6 sm:p-7">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#1E4D40] shadow-2xs">
                  <Sparkles className="h-3.5 w-3.5 text-[#D97746]" aria-hidden="true" />
                  Il tuo abbinamento consigliato
                </span>
                <h1 className="font-editorial text-2xl font-semibold text-[#1C2B27] sm:text-3xl">
                  {matchedTutors.length === 1
                    ? "Abbiamo trovato il tutor ideale per te"
                    : `Ecco i ${matchedTutors.length} tutor più compatibili con le tue risposte`}
                </h1>
                <div className="flex flex-wrap gap-2 pt-1">
                  <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#1C2B27]">
                    {quizSubject === "ALL" ? "Tutte le materie" : quizSubject}
                  </span>
                  {selectedGoalObj && (
                    <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#1C2B27]">
                      {selectedGoalObj.title}
                    </span>
                  )}
                  <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#1C2B27]">
                    {quizMode === "ONLINE"
                      ? "Online"
                      : quizMode === "IN_PERSON"
                      ? "In presenza"
                      : "Online o in presenza"}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={resetQuiz}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#1E4D40]/25 bg-white px-4 text-xs font-semibold text-[#1E4D40] hover:bg-[#FAF8F5]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rifai questionario
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("catalog")}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#1E4D40] px-4 text-xs font-semibold text-white hover:bg-[#163B31]"
                >
                  Esplora tutti gli slot ({slots.length})
                </button>
              </div>
            </div>
          </div>

          {/* Matched Tutor Cards */}
          {matchedTutors.length === 0 ? (
            <div className="rounded-3xl border border-[#E6DFD5] bg-white p-8 text-center">
              <p className="font-editorial text-xl font-semibold text-[#1C2B27]">
                Al momento tutti gli slot per questa materia sono prenotati
              </p>
              <p className="mt-1 text-sm text-[#52635E]">
                Esplora tutti gli altri tutor disponibili oppure aggiorna la lista.
              </p>
              <button
                type="button"
                onClick={() => setViewMode("catalog")}
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#1E4D40] px-6 text-sm font-semibold text-white"
              >
                Vedi tutti gli slot disponibili
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {matchedTutors.map((group, idx) => (
                <article
                  key={group.tutorId}
                  className={`rounded-3xl border bg-white p-6 shadow-xs transition ${
                    idx === 0
                      ? "border-[#1E4D40]/45 ring-2 ring-[#1E4D40]/10"
                      : "border-[#E6DFD5]"
                  }`}
                >
                  {/* Top Match Header */}
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex items-start gap-4">
                      <div
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-xs"
                        style={{ backgroundColor: group.tutorAvatarColor }}
                        aria-hidden="true"
                      >
                        {getInitials(group.tutorName)}
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF3EF] px-2.5 py-0.5 text-xs font-bold text-[#1E4D40]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {group.matchScore}% compatibile
                          </span>
                          {idx === 0 && (
                            <span className="rounded-full bg-[#FDF0E7] px-2.5 py-0.5 text-xs font-bold text-[#B55324]">
                              Scelta consigliata
                            </span>
                          )}
                        </div>
                        <h2 className="font-editorial text-2xl font-semibold text-[#1C2B27]">
                          {group.tutorName}
                        </h2>
                        <p className="text-sm font-medium text-[#52635E]">
                          {group.tutorDegree || group.tutorUniversity}
                        </p>
                        {group.tutorBio && (
                          <p className="max-w-2xl pt-1 text-sm text-[#384B46]">
                            {group.tutorBio}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Why we matched you */}
                    <div className="shrink-0 rounded-2xl bg-[#FAF8F5] p-4 lg:w-72">
                      <p className="text-xs font-bold tracking-wide text-[#52635E] uppercase">
                        Perché te lo consigliamo
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-[#1C2B27]">
                        {group.reasons.map((reason) => (
                          <li key={reason} className="flex items-start gap-2">
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E4D40]"
                              aria-hidden="true"
                            />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Direct Clickable Slots for this Matched Tutor */}
                  <div className="mt-5 border-t border-[#F0EAE0] pt-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold tracking-wide text-[#52635E] uppercase">
                        Scegli un orario libero con {group.tutorName.split(" ")[0]}
                      </h3>
                      {!group.exactMatch && quizMode !== "ANY" && (
                        <span className="text-xs font-medium text-[#B55324]">
                          Alternativa più vicina alla modalità scelta
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                      {group.slots.map((slot) => {
                        const duration = getDurationMinutes(slot.start_time, slot.end_time);
                        return (
                          <div
                            key={slot.id}
                            className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5]/70 p-4 sm:flex-row sm:items-center"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md bg-white px-2 py-0.5 text-xs font-bold text-[#1E4D40] ring-1 ring-[#DCECE5]">
                                  {slot.subject}
                                </span>
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#52635E]">
                                  {slot.mode === "ONLINE" ? (
                                    <Video className="h-3.5 w-3.5 text-[#1E4D40]" aria-hidden="true" />
                                  ) : (
                                    <MapPin className="h-3.5 w-3.5 text-[#D97746]" aria-hidden="true" />
                                  )}
                                  {slot.mode === "ONLINE" ? "Online" : "In presenza"}
                                </span>
                              </div>
                              <p className="text-sm font-bold text-[#1C2B27] capitalize">
                                {formatSlotDate(slot.start_time)} · {formatSlotTime(slot.start_time)} –{" "}
                                {formatSlotTime(slot.end_time)}{" "}
                                <span className="font-normal text-[#52635E]">({duration} min)</span>
                              </p>
                              <p className="text-xs text-[#52635E]">
                                {slot.title || slot.location}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => openBookingModal(slot)}
                              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#1E4D40] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#163B31]"
                            >
                              Prenota · {formatEur(slot.price_cents)}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* =========================================================
          MODE 3: FULL CATALOG EXPLORER (DIRECT BROWSE)
         ========================================================= */}
      {viewMode === "catalog" && (
        <section className="space-y-6">
          <div className="flex flex-col gap-4 rounded-3xl border border-[#E6DFD5] bg-white p-6 shadow-xs md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="font-editorial text-2xl font-semibold text-[#1C2B27] sm:text-3xl">
                Tutti gli slot disponibili
              </h1>
              <p className="mt-1 text-sm text-[#52635E]">
                Scegli direttamente un orario o lascia che il questionario ti guidi al tutor migliore.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resetQuiz}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#EAF3EF] px-4 text-xs font-bold text-[#1E4D40] hover:bg-[#DCECE5]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Trova il tutor col questionario
              </button>
              <button
                type="button"
                onClick={refreshSlots}
                disabled={isRefreshing}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E6DFD5] bg-white px-4 text-xs font-semibold text-[#384B46] hover:bg-[#FAF8F5] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Aggiorna
              </button>
            </div>
          </div>

          <search aria-label="Filtra gli slot disponibili">
            <div className="space-y-3 rounded-3xl border border-[#E6DFD5] bg-white p-4 shadow-xs">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <label htmlFor="slot-search" className="visually-hidden">
                    Cerca materia, argomento o tutor
                  </label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#52635E]"
                    aria-hidden="true"
                  />
                  <input
                    id="slot-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca materia, argomento o nome tutor..."
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="min-h-12 w-full rounded-full border border-[#DDD5C8] bg-[#FAF8F5]/60 py-2.5 pr-4 pl-11 text-[#1C2B27] placeholder:text-[#7A8783]"
                  />
                </div>

                <fieldset className="flex shrink-0 items-center gap-1 rounded-full border border-[#E6DFD5] bg-[#FAF8F5] p-1">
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
                      className={`min-h-10 rounded-full px-4 text-xs font-semibold transition ${
                        selectedMode === opt.id
                          ? "bg-[#1E4D40] text-white shadow-2xs"
                          : "text-[#52635E] hover:text-[#1C2B27]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </fieldset>
              </div>

              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Filtra per materia"
              >
                <button
                  type="button"
                  aria-pressed={selectedSubject === "ALL"}
                  onClick={() => setSelectedSubject("ALL")}
                  className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition ${
                    selectedSubject === "ALL"
                      ? "bg-[#1C2B27] text-white"
                      : "bg-[#F3EFE8] text-[#384B46] hover:bg-[#E7E0D5]"
                  }`}
                >
                  Tutte ({slots.length})
                </button>
                {subjects.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    aria-pressed={selectedSubject === subj}
                    onClick={() => setSelectedSubject(subj)}
                    className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition ${
                      selectedSubject === subj
                        ? "bg-[#1E4D40] text-white"
                        : "bg-[#F3EFE8] text-[#384B46] hover:bg-[#E7E0D5]"
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
            </div>
          </search>

          {filteredCatalogSlots.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D6CEC2] bg-white p-10 text-center">
              <p className="font-semibold text-[#1C2B27]">
                Nessuno slot disponibile con questi filtri
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedSubject("ALL");
                  setSelectedMode("ALL");
                  setSearchQuery("");
                }}
                className="mt-3 text-sm font-semibold text-[#1E4D40] underline"
              >
                Mostra tutti gli slot
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredCatalogSlots.map((slot) => {
                const duration = getDurationMinutes(slot.start_time, slot.end_time);
                return (
                  <article
                    key={slot.id}
                    className="flex flex-col justify-between rounded-3xl border border-[#E6DFD5] bg-white p-5 shadow-xs transition hover:border-[#1E4D40]/50 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center rounded-full bg-[#EAF3EF] px-3 py-1 text-xs font-bold text-[#1E4D40]">
                          {slot.subject}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                            slot.mode === "ONLINE"
                              ? "bg-[#F3EFE8] text-[#1E4D40]"
                              : "bg-[#FDF0E7] text-[#B55324]"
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

                      <h2 className="font-editorial mt-3 text-lg font-semibold text-[#1C2B27]">
                        {slot.title || `Lezione di ${slot.subject}`}
                      </h2>

                      <div className="mt-3 rounded-2xl bg-[#FAF8F5] p-3.5 text-sm">
                        <div className="flex items-center gap-2 font-semibold text-[#1C2B27]">
                          <Calendar className="h-4 w-4 text-[#1E4D40]" aria-hidden="true" />
                          <span className="capitalize">{formatSlotDate(slot.start_time)}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-xs text-[#52635E]">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatSlotTime(slot.start_time)} – {formatSlotTime(slot.end_time)}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#384B46] ring-1 ring-[#E6DFD5]">
                            {duration} min
                          </span>
                        </div>
                        <p className="mt-1.5 truncate text-xs text-[#52635E]" title={slot.location}>
                          {slot.location}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                          style={{ backgroundColor: slot.tutor_avatar_color }}
                          aria-hidden="true"
                        >
                          {getInitials(slot.tutor_name)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#1C2B27]">
                            {slot.tutor_name}
                          </p>
                          <p className="truncate text-xs text-[#52635E]">
                            {slot.tutor_degree || slot.tutor_university}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#F0EAE0] pt-4">
                      <div>
                        <span className="block text-xs text-[#52635E]">Totale lezione</span>
                        <span className="text-xl font-bold text-[#1C2B27]">
                          {formatEur(slot.price_cents)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openBookingModal(slot)}
                        className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#1E4D40] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#163B31]"
                      >
                        Prenota ora
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =========================================================
          NATIVE ACCESSIBLE <dialog> BOOKING MODAL
         ========================================================= */}
      <dialog
        ref={dialogRef}
        aria-labelledby="booking-dialog-title"
        {...({ closedby: "any" } as Record<string, string>)}
        onCancel={(e) => {
          if (isSubmitting) e.preventDefault();
        }}
      >
        {activeSlot && (
          <div className="max-h-[90dvh] overflow-y-auto rounded-3xl border border-[#E6DFD5] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1
                  id="booking-dialog-title"
                  className="font-editorial text-2xl font-semibold text-[#1C2B27]"
                >
                  Conferma il tuo slot
                </h1>
                <p className="mt-0.5 text-sm text-[#52635E]">
                  Inserisci solo nome ed email: blocchiamo lo slot per 10 minuti.
                </p>
              </div>
              <button
                type="button"
                onClick={closeBookingModal}
                disabled={isSubmitting}
                aria-label="Chiudi finestra prenotazione"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#52635E] hover:bg-[#F3EFE8] hover:text-[#1C2B27]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Selected Slot Summary */}
            <div className="mt-4 rounded-2xl border border-[#CFE2DA] bg-[#EAF3EF]/70 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#1E4D40]">{activeSlot.subject}</span>
                <span className="text-base font-bold text-[#1C2B27]">
                  {formatEur(activeSlot.price_cents)}
                </span>
              </div>
              <p className="mt-1 text-[#1C2B27]">
                Tutor: <strong>{activeSlot.tutor_name}</strong>
              </p>
              <p className="mt-0.5 text-[#384B46] capitalize">
                {formatSlotRange(activeSlot.start_time, activeSlot.end_time)}
              </p>
              <p className="mt-0.5 text-xs text-[#52635E]">{activeSlot.location}</p>
            </div>

            {/* Server Error Banner (e.g. 409 Slot already taken) */}
            {bookingError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-3 rounded-2xl border border-[#F1C5C2] bg-[#FDF2F2] p-3.5 text-sm text-[#8F241F]"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#C83E37]" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-bold">
                    {bookingError.code === "SLOT_ALREADY_TAKEN"
                      ? "Slot non più disponibile"
                      : "Attenzione"}
                  </p>
                  <p>{bookingError.message}</p>
                  {bookingError.code === "SLOT_ALREADY_TAKEN" && (
                    <button
                      type="button"
                      onClick={closeBookingModal}
                      className="mt-1 inline-flex text-xs font-bold underline"
                    >
                      Scegli un altro orario disponibile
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
                  className="mb-1 block text-sm font-semibold text-[#1C2B27]"
                >
                  Nome e cognome <span aria-hidden="true" className="text-[#C83E37]">*</span>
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
                  className="field-input min-h-12 w-full rounded-xl border border-[#D6CEC2] bg-white px-3.5 py-2.5 text-[#1C2B27]"
                />
                <div className="field-error">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Inserisci il tuo nome e cognome (almeno 2 caratteri).</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-email"
                  className="mb-1 block text-sm font-semibold text-[#1C2B27]"
                >
                  Email <span aria-hidden="true" className="text-[#C83E37]">*</span>
                </label>
                <p id="email-hint" className="mb-1 text-xs text-[#52635E]">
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
                  className="field-input min-h-12 w-full rounded-xl border border-[#D6CEC2] bg-white px-3.5 py-2.5 text-[#1C2B27]"
                />
                <div className="field-error">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Inserisci un indirizzo email valido (es. nome@universita.it).</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-notes"
                  className="mb-1 block text-sm font-semibold text-[#1C2B27]"
                >
                  Nota per il tutor <span className="font-normal text-[#52635E]">(pre-compilata dal questionario)</span>
                </label>
                <textarea
                  id="student-notes"
                  name="studentNotes"
                  rows={2}
                  maxLength={400}
                  placeholder="Es. Vorrei concentrarmi sugli integrali per parti."
                  value={studentNotes}
                  onChange={(e) => setStudentNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#D6CEC2] bg-white px-3.5 py-2.5 text-[#1C2B27]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeBookingModal}
                  disabled={isSubmitting}
                  className="min-h-12 rounded-full border border-[#D6CEC2] bg-white px-5 text-sm font-semibold text-[#384B46] hover:bg-[#FAF8F5]"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#1E4D40] px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-[#163B31] disabled:opacity-60"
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
