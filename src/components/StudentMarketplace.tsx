"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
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

type GoalId = "exam" | "concepts" | "oral" | "exercises";
type ModePreference = "ALL" | "ONLINE" | "IN_PERSON";

const GOALS: Array<{
  id: GoalId;
  label: string;
  desc: string;
  tag: string;
  icon: typeof Target;
}> = [
  {
    id: "exam",
    label: "Superare un esame imminente",
    desc: "Ripasso mirato su tracce reali ed esercizi più frequenti all'esame.",
    tag: "Preparazione esame mirata",
    icon: Target,
  },
  {
    id: "concepts",
    label: "Sbloccare argomenti difficili",
    desc: "Spiegazione chiara passo-passo senza dare nulla per scontato.",
    tag: "Spiegazione chiara step-by-step",
    icon: Lightbulb,
  },
  {
    id: "oral",
    label: "Simulare un orale o esonero",
    desc: "Domande tipiche, correzione dell'esposizione e feedback pratico.",
    tag: "Simulazione orale con feedback",
    icon: MessageSquare,
  },
  {
    id: "exercises",
    label: "Rivedere esercizi o progetti",
    desc: "Lavoriamo insieme sui tuoi appunti, compiti o casi pratici.",
    tag: "Revisione esercizi guidata",
    icon: FileText,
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
  isExactMatch: boolean;
  reasons: string[];
  slots: PublicSlot[];
}

export function StudentMarketplace({ initialSlots, initialSubjects }: Props) {
  const router = useRouter();
  const [slots, setSlots] = useState<PublicSlot[]>(initialSlots);
  const [subjects, setSubjects] = useState<string[]>(initialSubjects);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // View mode: Unobravo/Serenis guided matching vs direct catalog
  const [viewMode, setViewMode] = useState<"quiz" | "catalog">("quiz");

  // Guided Matching Quiz state (steps 1, 2, 3 -> 4 = results)
  const [quizStep, setQuizStep] = useState<1 | 2 | 3 | 4>(1);
  const [quizSubject, setQuizSubject] = useState<string>("ALL");
  const [quizGoal, setQuizGoal] = useState<GoalId | null>(null);
  const [quizMode, setQuizMode] = useState<ModePreference>("ALL");
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);

  // Catalog filter state
  const [catalogSubject, setCatalogSubject] = useState<string>("ALL");
  const [catalogMode, setCatalogMode] = useState<ModePreference>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Booking modal state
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

  // Move focus to step heading when moving through wizard steps (Modern Web Guidance)
  const goToStep = (next: 1 | 2 | 3 | 4) => {
    setQuizStep(next);
    setTimeout(() => stepHeadingRef.current?.focus(), 0);
  };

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
    if (!studentNotes && quizGoal) {
      const goalObj = GOALS.find((g) => g.id === quizGoal);
      if (goalObj) {
        setStudentNotes(`Obiettivo: ${goalObj.label}`);
      }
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
    setQuizSubject("ALL");
    setQuizGoal(null);
    setQuizMode("ALL");
    setViewMode("quiz");
    goToStep(1);
  };

  // Subject counts for Step 1 cards
  const subjectCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of slots) {
      counts[s.subject] = (counts[s.subject] ?? 0) + 1;
    }
    return counts;
  }, [slots]);

  // Compute ranked tutor matches from quiz answers (Unobravo / Serenis style)
  const matchedTutors = useMemo<MatchedTutorGroup[]>(() => {
    const goalObj = GOALS.find((g) => g.id === quizGoal);

    // Group all slots by tutor
    const byTutor = new Map<string, PublicSlot[]>();
    for (const slot of slots) {
      const arr = byTutor.get(slot.tutor_id) ?? [];
      arr.push(slot);
      byTutor.set(slot.tutor_id, arr);
    }

    const groups: MatchedTutorGroup[] = [];

    for (const [tutorId, tutorSlots] of byTutor.entries()) {
      const first = tutorSlots[0];
      const exactSlots = tutorSlots.filter((s) => {
        const subjOk = quizSubject === "ALL" || s.subject === quizSubject;
        const modeOk = quizMode === "ALL" || s.mode === quizMode;
        return subjOk && modeOk;
      });

      const subjectOnlySlots = tutorSlots.filter(
        (s) => quizSubject === "ALL" || s.subject === quizSubject
      );

      const modeOnlySlots = tutorSlots.filter(
        (s) => quizMode === "ALL" || s.mode === quizMode
      );

      let chosenSlots = exactSlots;
      let score = 98;
      let isExactMatch = true;
      const reasons: string[] = [];

      if (exactSlots.length > 0) {
        if (quizSubject !== "ALL") {
          reasons.push(`Specializzato in ${quizSubject}`);
        } else {
          reasons.push(`Insegna ${Array.from(new Set(exactSlots.map((s) => s.subject))).join(", ")}`);
        }
        if (quizMode === "ONLINE") {
          reasons.push("Disponibile online su Google Meet");
        } else if (quizMode === "IN_PERSON") {
          reasons.push("Disponibile in presenza in università");
        } else {
          reasons.push("Slot disponibili a breve");
        }
        if (goalObj) {
          reasons.push(goalObj.tag);
        }
        // Slight natural variation so top match stands out clearly
        score = exactSlots.length >= 2 ? 98 : 95;
      } else if (subjectOnlySlots.length > 0) {
        chosenSlots = subjectOnlySlots;
        isExactMatch = false;
        score = 89;
        reasons.push(`Insegna ${quizSubject}`);
        reasons.push(
          subjectOnlySlots[0].mode === "ONLINE"
            ? "Alternativa rapida Online disponibile"
            : "Alternativa In presenza disponibile"
        );
        if (goalObj) reasons.push(goalObj.tag);
      } else if (modeOnlySlots.length > 0 && quizSubject === "ALL") {
        chosenSlots = modeOnlySlots;
        isExactMatch = false;
        score = 84;
        reasons.push("Disponibilità compatibile con le tue preferenze");
      } else {
        continue;
      }

      groups.push({
        tutorId,
        tutorName: first.tutor_name,
        tutorUniversity: first.tutor_university,
        tutorDegree: first.tutor_degree,
        tutorBio: first.tutor_bio,
        tutorAvatarColor: first.tutor_avatar_color,
        googleConnected: first.tutor_google_connected,
        telegramConnected: first.tutor_telegram_connected,
        matchScore: score,
        isExactMatch,
        reasons,
        slots: chosenSlots,
      });
    }

    // Fallback: if strict subject filter had no slots at all, show all available tutors as alternatives
    if (groups.length === 0 && slots.length > 0) {
      for (const [tutorId, tutorSlots] of byTutor.entries()) {
        const first = tutorSlots[0];
        groups.push({
          tutorId,
          tutorName: first.tutor_name,
          tutorUniversity: first.tutor_university,
          tutorDegree: first.tutor_degree,
          tutorBio: first.tutor_bio,
          tutorAvatarColor: first.tutor_avatar_color,
          googleConnected: first.tutor_google_connected,
          telegramConnected: first.tutor_telegram_connected,
          matchScore: 82,
          isExactMatch: false,
          reasons: ["Disponibilità immediata", "Tutor universitario verificato"],
          slots: tutorSlots,
        });
      }
    }

    return groups.sort((a, b) => b.matchScore - a.matchScore);
  }, [slots, quizSubject, quizGoal, quizMode]);

  // Catalog filtered slots
  const filteredCatalogSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slots.filter((slot) => {
      if (catalogSubject !== "ALL" && slot.subject !== catalogSubject) return false;
      if (catalogMode !== "ALL" && slot.mode !== catalogMode) return false;
      if (q) {
        const hay =
          `${slot.subject} ${slot.title} ${slot.tutor_name} ${slot.tutor_degree} ${slot.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [slots, catalogSubject, catalogMode, searchQuery]);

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
      {/* Top Mode Switcher + Calm Editorial Hero */}
      <section className="rounded-3xl border border-[#E6DFD5] bg-gradient-to-br from-[#F4EFE6] via-[#FAF8F5] to-[#EAF3EF] p-6 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3.5 py-1 text-xs font-semibold text-[#1E4D40] ring-1 ring-[#D7E6DF]">
              <Sparkles className="h-3.5 w-3.5 text-[#D97746]" aria-hidden="true" />
              Matching guidato · Zero registrazione richiesta
            </span>
            <h1 className="font-editorial text-3xl font-semibold tracking-tight text-[#1C2B27] sm:text-4xl">
              Trova il tutor giusto per il tuo prossimo esame.
            </h1>
            <p className="text-sm text-[#52635E] sm:text-base">
              Rispondi a 3 domande veloci per trovare lo studente tutor più affine al tuo
              obiettivo, oppure sfoglia subito tutti gli slot disponibili.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode("quiz")}
              aria-pressed={viewMode === "quiz"}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition ${
                viewMode === "quiz"
                  ? "bg-[#1E4D40] text-white shadow-xs"
                  : "bg-white text-[#1C2B27] ring-1 ring-[#DDD4C7] hover:bg-[#F3EFE8]"
              }`}
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Questionario matching
            </button>

            <button
              type="button"
              onClick={() => setViewMode("catalog")}
              aria-pressed={viewMode === "catalog"}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition ${
                viewMode === "catalog"
                  ? "bg-[#1E4D40] text-white shadow-xs"
                  : "bg-white text-[#1C2B27] ring-1 ring-[#DDD4C7] hover:bg-[#F3EFE8]"
              }`}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Tutti gli slot ({slots.length})
            </button>
          </div>
        </div>
      </section>

      {/* ==================== VIEW 1: UNOBRAVO / SERENIS GUIDED MATCHING ==================== */}
      {viewMode === "quiz" && (
        <section aria-label="Questionario per trovare il tutor giusto" className="mx-auto max-w-4xl">
          {quizStep < 4 ? (
            <div className="rounded-3xl border border-[#E6DFD5] bg-white p-6 shadow-xs sm:p-8">
              {/* Calm Progress Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <nav aria-label="Avanzamento questionario" className="flex items-center gap-2">
                  {[1, 2, 3].map((stepNum) => {
                    const active = quizStep === stepNum;
                    const done = quizStep > stepNum;
                    return (
                      <div key={stepNum} className="flex items-center gap-2">
                        <span
                          aria-current={active ? "step" : undefined}
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition ${
                            done
                              ? "bg-[#1E4D40] text-white"
                              : active
                              ? "bg-[#EAF3EF] text-[#1E4D40] ring-2 ring-[#1E4D40]"
                              : "bg-[#F3EFE8] text-[#7A8A85]"
                          }`}
                        >
                          {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : stepNum}
                        </span>
                        {stepNum < 3 && (
                          <span
                            className={`h-0.5 w-8 rounded-full ${
                              done ? "bg-[#1E4D40]" : "bg-[#E6DFD5]"
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                  <span className="ml-2 text-xs font-semibold text-[#52635E]">
                    Domanda {quizStep} di 3
                  </span>
                </nav>

                <button
                  type="button"
                  onClick={() => setViewMode("catalog")}
                  className="text-xs font-semibold text-[#52635E] underline decoration-[#CFC6B8] underline-offset-4 hover:text-[#1E4D40]"
                >
                  Salta e vedi tutti gli slot →
                </button>
              </div>

              {/* STEP 1: Subject */}
              {quizStep === 1 && (
                <div className="mt-6 space-y-5">
                  <div>
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="font-editorial text-2xl font-semibold text-[#1C2B27] outline-none sm:text-3xl"
                    >
                      Su quale materia hai bisogno di una mano?
                    </h2>
                    <p className="mt-1 text-sm text-[#52635E]">
                      Seleziona una materia per vedere subito i tutor con slot liberi.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {subjects.map((subj) => (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => {
                          setQuizSubject(subj);
                          goToStep(2);
                        }}
                        className={`group flex min-h-16 items-center justify-between rounded-2xl border px-5 py-4 text-left transition ${
                          quizSubject === subj
                            ? "border-[#1E4D40] bg-[#EAF3EF]"
                            : "border-[#E6DFD5] bg-[#FDFBF8] hover:border-[#1E4D40] hover:bg-[#F3F8F5]"
                        }`}
                      >
                        <div>
                          <span className="block text-base font-semibold text-[#1C2B27]">
                            {subj}
                          </span>
                          <span className="text-xs text-[#52635E]">
                            {subjectCounts[subj] ?? 0}{" "}
                            {(subjectCounts[subj] ?? 0) === 1
                              ? "slot disponibile"
                              : "slot disponibili"}
                          </span>
                        </div>
                        <ArrowRight
                          className="h-4 w-4 text-[#8DA099] transition group-hover:translate-x-0.5 group-hover:text-[#1E4D40]"
                          aria-hidden="true"
                        />
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        setQuizSubject("ALL");
                        goToStep(2);
                      }}
                      className="group flex min-h-16 items-center justify-between rounded-2xl border border-dashed border-[#CFC6B8] bg-white px-5 py-4 text-left transition hover:border-[#1E4D40] hover:bg-[#FAF8F5] sm:col-span-2"
                    >
                      <div>
                        <span className="block text-sm font-semibold text-[#1C2B27]">
                          Non ho ancora deciso / Mostrami tutte le materie
                        </span>
                        <span className="text-xs text-[#52635E]">
                          Confronta tutti i {slots.length} slot disponibili ora
                        </span>
                      </div>
                      <ArrowRight
                        className="h-4 w-4 text-[#8DA099] transition group-hover:translate-x-0.5 group-hover:text-[#1E4D40]"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: Goal */}
              {quizStep === 2 && (
                <div className="mt-6 space-y-5">
                  <div>
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="font-editorial text-2xl font-semibold text-[#1C2B27] outline-none sm:text-3xl"
                    >
                      Qual è il tuo obiettivo principale?
                    </h2>
                    <p className="mt-1 text-sm text-[#52635E]">
                      Lo condivideremo automaticamente con il tutor prima della lezione.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {GOALS.map((goal) => {
                      const Icon = goal.icon;
                      return (
                        <button
                          key={goal.id}
                          type="button"
                          onClick={() => {
                            setQuizGoal(goal.id);
                            goToStep(3);
                          }}
                          className={`group flex items-start gap-4 rounded-2xl border p-5 text-left transition ${
                            quizGoal === goal.id
                              ? "border-[#1E4D40] bg-[#EAF3EF]"
                              : "border-[#E6DFD5] bg-[#FDFBF8] hover:border-[#1E4D40] hover:bg-[#F3F8F5]"
                          }`}
                        >
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3EF] text-[#1E4D40] group-hover:bg-[#1E4D40] group-hover:text-white transition">
                            <Icon className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <div>
                            <span className="block text-base font-semibold text-[#1C2B27]">
                              {goal.label}
                            </span>
                            <span className="mt-1 block text-xs leading-relaxed text-[#52635E]">
                              {goal.desc}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-[#52635E] hover:bg-[#F3EFE8] hover:text-[#1C2B27]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Indietro
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: Mode */}
              {quizStep === 3 && (
                <div className="mt-6 space-y-5">
                  <div>
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="font-editorial text-2xl font-semibold text-[#1C2B27] outline-none sm:text-3xl"
                    >
                      Come preferisci fare lezione?
                    </h2>
                    <p className="mt-1 text-sm text-[#52635E]">
                      Ultimo passaggio: ti mostriamo subito i tutor migliori e i loro orari liberi.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: "ONLINE",
                          title: "Online (Google Meet)",
                          desc: "Comodo da casa, con link automatico subito dopo la conferma.",
                          icon: Video,
                        },
                        {
                          id: "IN_PERSON",
                          title: "In presenza",
                          desc: "In biblioteca o aula studio in università.",
                          icon: MapPin,
                        },
                        {
                          id: "ALL",
                          title: "Indifferente",
                          desc: "Mostrami gli slot più veloci disponibili.",
                          icon: Sparkles,
                        },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setQuizMode(opt.id);
                            goToStep(4);
                          }}
                          className="group flex flex-col justify-between rounded-2xl border border-[#E6DFD5] bg-[#FDFBF8] p-5 text-left transition hover:border-[#1E4D40] hover:bg-[#F3F8F5]"
                        >
                          <div>
                            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF3EF] text-[#1E4D40] transition group-hover:bg-[#1E4D40] group-hover:text-white">
                              <Icon className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <span className="mt-4 block text-base font-semibold text-[#1C2B27]">
                              {opt.title}
                            </span>
                            <span className="mt-1 block text-xs leading-relaxed text-[#52635E]">
                              {opt.desc}
                            </span>
                          </div>
                          <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#1E4D40]">
                            Vedi il mio match
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => goToStep(2)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-[#52635E] hover:bg-[#F3EFE8] hover:text-[#1C2B27]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Indietro
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ==================== STEP 4: UNOBRAVO / SERENIS MATCH REVEAL ==================== */
            <div className="space-y-6">
              {/* Summary Strip of User's Choices */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D7E6DF] bg-[#EAF3EF] px-5 py-4">
                <div className="space-y-1">
                  <p className="text-xs font-bold tracking-wide text-[#1E4D40] uppercase">
                    Il tuo profilo di studio
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#1C2B27]">
                    <span className="rounded-full bg-white px-3 py-1 ring-1 ring-[#D7E6DF]">
                      {quizSubject === "ALL" ? "Tutte le materie" : quizSubject}
                    </span>
                    {selectedGoalObj && (
                      <span className="rounded-full bg-white px-3 py-1 ring-1 ring-[#D7E6DF]">
                        {selectedGoalObj.label}
                      </span>
                    )}
                    <span className="rounded-full bg-white px-3 py-1 ring-1 ring-[#D7E6DF]">
                      {quizMode === "ONLINE"
                        ? "Online"
                        : quizMode === "IN_PERSON"
                        ? "In presenza"
                        : "Online o in presenza"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetQuiz}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#1E4D40] ring-1 ring-[#C6DCD2] hover:bg-[#F4FAF7]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Rifai il questionario
                  </button>
                  <button
                    type="button"
                    onClick={refreshSlots}
                    disabled={isRefreshing}
                    aria-label="Aggiorna disponibilità"
                    className="inline-flex min-h-10 items-center justify-center rounded-full bg-white px-3 text-[#1E4D40] ring-1 ring-[#C6DCD2] hover:bg-[#F4FAF7]"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-editorial text-2xl font-semibold text-[#1C2B27] outline-none sm:text-3xl"
                >
                  {matchedTutors.length > 0
                    ? "Ecco i tutor più compatibili per te"
                    : "Al momento non ci sono slot disponibili"}
                </h2>
                <p className="text-sm text-[#52635E]">
                  Scegli uno degli orari qui sotto per bloccare subito il posto e pagare in sicurezza.
                </p>
              </div>

              {/* Matched Tutor Cards */}
              <div className="space-y-5">
                {matchedTutors.map((group, idx) => (
                  <article
                    key={group.tutorId}
                    className={`rounded-3xl border bg-white p-6 shadow-xs transition ${
                      idx === 0
                        ? "border-[#1E4D40] ring-1 ring-[#1E4D40]/15"
                        : "border-[#E6DFD5]"
                    }`}
                  >
                    {/* Top Compatibility Badge */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                          idx === 0
                            ? "bg-[#1E4D40] text-white"
                            : "bg-[#EAF3EF] text-[#1E4D40]"
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {idx === 0 ? "Miglior match per te" : "Ottima scelta"} · {group.matchScore}% compatibile
                      </span>

                      {!group.isExactMatch && (
                        <span className="rounded-full bg-[#FDF3EC] px-3 py-1 text-xs font-semibold text-[#A44D23]">
                          Alternativa più vicina disponibile
                        </span>
                      )}
                    </div>

                    {/* Tutor Profile */}
                    <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">
                      <div
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-xs"
                        style={{ backgroundColor: group.tutorAvatarColor }}
                        aria-hidden="true"
                      >
                        {getInitials(group.tutorName)}
                      </div>

                      <div className="flex-1 space-y-2">
                        <div>
                          <h3 className="font-editorial text-xl font-semibold text-[#1C2B27]">
                            {group.tutorName}
                          </h3>
                          <p className="text-sm font-medium text-[#52635E]">
                            {group.tutorDegree || group.tutorUniversity}
                          </p>
                        </div>

                        {group.tutorBio && (
                          <p className="text-sm leading-relaxed text-[#3E504B]">
                            &ldquo;{group.tutorBio}&rdquo;
                          </p>
                        )}

                        {/* Why we matched you */}
                        <ul className="flex flex-wrap gap-2 pt-1">
                          {group.reasons.map((reason) => (
                            <li
                              key={reason}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F2EB] px-3 py-1 text-xs font-medium text-[#2A3F39]"
                            >
                              <Check className="h-3.5 w-3.5 text-[#1E4D40]" aria-hidden="true" />
                              {reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Direct Bookable Slots inside the Matched Tutor Card */}
                    <div className="mt-5 border-t border-[#EFEAE1] pt-4">
                      <p className="mb-3 text-xs font-bold tracking-wide text-[#52635E] uppercase">
                        Slot liberi con {group.tutorName.split(" ")[0]} ({group.slots.length})
                      </p>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {group.slots.map((slot) => {
                          const duration = getDurationMinutes(slot.start_time, slot.end_time);
                          return (
                            <div
                              key={slot.id}
                              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5] p-4 transition hover:border-[#1E4D40]"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#1E4D40] ring-1 ring-[#E2DCD2]">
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

                                <p className="mt-2 text-sm font-semibold text-[#1C2B27]">
                                  {slot.title || `Sessione di ${slot.subject}`}
                                </p>

                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#52635E]">
                                  <span className="inline-flex items-center gap-1 font-semibold text-[#1C2B27] capitalize">
                                    <Calendar className="h-3.5 w-3.5 text-[#1E4D40]" aria-hidden="true" />
                                    {formatSlotDate(slot.start_time)}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                    {formatSlotTime(slot.start_time)} – {formatSlotTime(slot.end_time)} ({duration}m)
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-3 pt-1">
                                <span className="text-lg font-bold text-[#1C2B27]">
                                  {formatEur(slot.price_cents)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openBookingModal(slot)}
                                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#1E4D40] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#163B31]"
                                >
                                  Prenota
                                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setViewMode("catalog")}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#D8CFC1] bg-white px-6 text-sm font-semibold text-[#1C2B27] hover:bg-[#F3EFE8]"
                >
                  Esplora tutti i {slots.length} slot disponibili
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== VIEW 2: FULL SLOT CATALOG ==================== */}
      {viewMode === "catalog" && (
        <div className="space-y-5">
          <search aria-label="Filtra gli slot disponibili">
            <div className="space-y-3 rounded-3xl border border-[#E6DFD5] bg-white p-4 shadow-xs sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <label htmlFor="slot-search" className="visually-hidden">
                    Cerca materia, argomento o tutor
                  </label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#7A8A85]"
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
                    className="min-h-12 w-full rounded-full border border-[#DDD4C7] bg-[#FAF8F5] py-2.5 pr-4 pl-11 text-[#1C2B27] placeholder:text-[#7A8A85]"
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
                      aria-pressed={catalogMode === opt.id}
                      onClick={() => setCatalogMode(opt.id)}
                      className={`min-h-10 rounded-full px-4 text-sm font-semibold transition ${
                        catalogMode === opt.id
                          ? "bg-[#1E4D40] text-white shadow-xs"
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
                  aria-pressed={catalogSubject === "ALL"}
                  onClick={() => setCatalogSubject("ALL")}
                  className={`min-h-9 rounded-full px-4 text-xs font-semibold transition ${
                    catalogSubject === "ALL"
                      ? "bg-[#1C2B27] text-white"
                      : "bg-[#F3EFE8] text-[#3E504B] hover:bg-[#E7E0D5]"
                  }`}
                >
                  Tutte le materie ({slots.length})
                </button>
                {subjects.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    aria-pressed={catalogSubject === subj}
                    onClick={() => setCatalogSubject(subj)}
                    className={`min-h-9 rounded-full px-4 text-xs font-semibold transition ${
                      catalogSubject === subj
                        ? "bg-[#1E4D40] text-white"
                        : "bg-[#F3EFE8] text-[#3E504B] hover:bg-[#E7E0D5]"
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
            </div>
          </search>

          <div className="flex items-center justify-between text-sm text-[#52635E]" aria-live="polite">
            <span>
              <strong className="font-semibold text-[#1C2B27]">
                {filteredCatalogSlots.length}
              </strong>{" "}
              {filteredCatalogSlots.length === 1 ? "slot disponibile" : "slot disponibili"}
            </span>
            <button
              type="button"
              onClick={refreshSlots}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E4D40] hover:underline"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Aggiorna
            </button>
          </div>

          {filteredCatalogSlots.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D8CFC1] bg-white p-10 text-center">
              <p className="font-editorial text-lg font-semibold text-[#1C2B27]">
                Nessuno slot corrisponde a questi filtri
              </p>
              <p className="mt-1 text-sm text-[#52635E]">
                Rimuovi i filtri oppure prova il questionario guidato.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredCatalogSlots.map((slot) => {
                const duration = getDurationMinutes(slot.start_time, slot.end_time);
                return (
                  <article
                    key={slot.id}
                    className="flex flex-col justify-between rounded-3xl border border-[#E6DFD5] bg-white p-5 shadow-xs transition hover:border-[#1E4D40] hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center rounded-full bg-[#EAF3EF] px-3 py-1 text-xs font-semibold text-[#1E4D40]">
                          {slot.subject}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                            slot.mode === "ONLINE"
                              ? "bg-[#F3EFE8] text-[#1E4D40]"
                              : "bg-[#FDF3EC] text-[#A44D23]"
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

                      <h2 className="mt-3 text-base font-bold text-[#1C2B27]">
                        {slot.title || `Ripetizione di ${slot.subject}`}
                      </h2>

                      <div className="mt-3 rounded-2xl bg-[#FAF8F5] p-3 text-sm">
                        <div className="flex items-center gap-2 font-semibold text-[#1C2B27]">
                          <Calendar className="h-4 w-4 text-[#1E4D40]" aria-hidden="true" />
                          <span className="capitalize">{formatSlotDate(slot.start_time)}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-xs text-[#52635E]">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Clock className="h-3.5 w-3.5 text-[#7A8A85]" aria-hidden="true" />
                            {formatSlotTime(slot.start_time)} – {formatSlotTime(slot.end_time)}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-medium text-[#3E504B] ring-1 ring-[#E6DFD5]">
                            {duration} min
                          </span>
                        </div>
                        <p className="mt-1.5 truncate text-xs text-[#6B7B76]" title={slot.location}>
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
                          <p className="truncate text-sm font-semibold text-[#1C2B27]">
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
                        <span className="block text-xs text-[#6B7B76]">Totale lezione</span>
                        <span className="text-xl font-bold text-[#1C2B27]">
                          {formatEur(slot.price_cents)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openBookingModal(slot)}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#1E4D40] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#163B31]"
                      >
                        Prenota ora
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Trust Bar */}
      <section
        aria-label="Garanzie della piattaforma"
        className="grid grid-cols-1 gap-3 rounded-3xl border border-[#E6DFD5] bg-white p-4 text-xs text-[#52635E] sm:grid-cols-3 sm:p-5"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EAF3EF] text-[#1E4D40]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold text-[#1C2B27]">Posto bloccato in esclusiva</p>
            <p>Zero doppie prenotazioni grazie al lock transazionale.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EAF3EF] text-[#1E4D40]">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold text-[#1C2B27]">Pagamento protetto Stripe</p>
            <p>Conferma immediata e rilascio automatico se annulli.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EAF3EF] text-[#1E4D40]">
            <Send className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold text-[#1C2B27]">Conferma &amp; promemoria automatici</p>
            <p>Sincronizzazione su Google Calendar e Bot Telegram.</p>
          </div>
        </div>
      </section>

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
          <div className="max-h-[90dvh] overflow-y-auto rounded-3xl border border-[#E6DFD5] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 id="booking-dialog-title" className="font-editorial text-2xl font-semibold text-[#1C2B27]">
                  Prenota la tua lezione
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
            <div className="mt-4 rounded-2xl border border-[#D7E6DF] bg-[#EAF3EF]/75 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#1C2B27]">{activeSlot.subject}</span>
                <span className="text-base font-bold text-[#1E4D40]">
                  {formatEur(activeSlot.price_cents)}
                </span>
              </div>
              <p className="mt-1 text-[#2E423D]">
                Tutor: <strong>{activeSlot.tutor_name}</strong>
              </p>
              <p className="mt-0.5 text-[#2E423D] capitalize">
                {formatSlotRange(activeSlot.start_time, activeSlot.end_time)}
              </p>
              <p className="mt-0.5 text-xs text-[#52635E]">{activeSlot.location}</p>
            </div>

            {/* Server Error Banner (e.g. 409 Slot already taken) */}
            {bookingError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-3 rounded-2xl border border-[#F1C5C2] bg-[#FDF2F2] p-3.5 text-sm text-[#8F231D]"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#C83E37]" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {bookingError.code === "SLOT_ALREADY_TAKEN"
                      ? "Slot appena prenotato da un altro studente"
                      : "Attenzione"}
                  </p>
                  <p>{bookingError.message}</p>
                  {bookingError.code === "SLOT_ALREADY_TAKEN" && (
                    <button
                      type="button"
                      onClick={closeBookingModal}
                      className="mt-1 inline-flex text-xs font-bold text-[#8F231D] underline"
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
                  className="field-input min-h-12 w-full rounded-xl border border-[#D8CFC1] bg-white px-3.5 py-2.5 text-[#1C2B27]"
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
                  className="field-input min-h-12 w-full rounded-xl border border-[#D8CFC1] bg-white px-3.5 py-2.5 text-[#1C2B27]"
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
                  Note per il tutor <span className="font-normal text-[#52635E]">(opzionale)</span>
                </label>
                <textarea
                  id="student-notes"
                  name="studentNotes"
                  rows={2}
                  maxLength={400}
                  placeholder="Es. Vorrei ripassare integrali e limiti notevoli per l'appello."
                  value={studentNotes}
                  onChange={(e) => setStudentNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#D8CFC1] bg-white px-3.5 py-2.5 text-[#1C2B27]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#FAF8F5] px-3.5 py-2.5 text-xs text-[#52635E]">
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5 text-[#1E4D40]" aria-hidden="true" />
                  Stripe sicuro
                </span>
                <span className="inline-flex items-center gap-1">
                  <Send className="h-3.5 w-3.5 text-[#1E4D40]" aria-hidden="true" />
                  Promemoria Telegram
                </span>
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#1E4D40]" aria-hidden="true" />
                  Sync Calendar
                </span>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeBookingModal}
                  disabled={isSubmitting}
                  className="min-h-12 rounded-full border border-[#D8CFC1] bg-white px-5 text-sm font-semibold text-[#3E504B] hover:bg-[#FAF8F5]"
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
