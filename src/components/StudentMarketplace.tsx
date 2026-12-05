"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  RefreshCw,
  Search,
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
}> = [
  {
    id: "exam",
    title: "Preparare un esame imminente",
    subtitle: "Ripasso sugli argomenti più chiesti e svolgimento di tracce d'esame",
    noteText: "Obiettivo: preparare un esame imminente con esercizi d'esame.",
  },
  {
    id: "concept",
    title: "Sbloccare un argomento che non torna",
    subtitle: "Spiegazione chiara, con calma, ripartendo dai punti che mancano",
    noteText: "Obiettivo: chiarire un argomento specifico su cui mi sono bloccato/a.",
  },
  {
    id: "oral",
    title: "Simulare un orale o un esonero",
    subtitle: "Domande realistiche e feedback immediato su come esporre meglio",
    noteText: "Obiettivo: fare una simulazione realistica per l'orale o l'esonero.",
  },
  {
    id: "exercises",
    title: "Rivedere esercizi o un progetto",
    subtitle: "Correzione guidata insieme sui tuoi appunti, fogli o codice",
    noteText: "Obiettivo: rivedere e correggere insieme esercizi o progetto.",
  },
];

const MODE_OPTIONS: Array<{
  id: ModePref;
  title: string;
  subtitle: string;
}> = [
  {
    id: "ONLINE",
    title: "Online su Google Meet",
    subtitle: "Da casa o dall'aula studio, con link pronto subito dopo la conferma",
  },
  {
    id: "IN_PERSON",
    title: "In presenza in università",
    subtitle: "Biblioteca o aula studio vicino alla tua facoltà",
  },
  {
    id: "ANY",
    title: "Indifferente, il prima possibile",
    subtitle: "Mostrami il tutor più adatto indipendentemente dalla modalità",
  },
];

interface MatchedTutorGroup {
  tutorId: string;
  tutorName: string;
  tutorUniversity: string;
  tutorDegree: string;
  tutorBio: string;
  tutorAvatarColor: string;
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

  // Guided matching state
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

  useEffect(() => {
    if (viewMode === "quiz" && quizStep > 1) {
      stepHeadingRef.current?.focus();
    }
  }, [quizStep, viewMode]);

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

      if (quizSubject !== "ALL" && subjectMatches.length === 0) continue;

      const modeMatches =
        quizMode === "ANY"
          ? subjectMatches
          : subjectMatches.filter((s) => s.mode === quizMode);

      const hasExactMode = modeMatches.length > 0;
      const chosenSlots = hasExactMode ? modeMatches : subjectMatches;
      const rep = chosenSlots[0];

      let score = 89;
      if (quizSubject === "ALL" || rep.subject === quizSubject) score += 5;
      if (quizMode === "ANY" || hasExactMode) score += 4;
      score = Math.min(98, score);

      const reasons: string[] = [];
      reasons.push(
        quizSubject !== "ALL"
          ? `Segue studenti di ${quizSubject} nel tuo ateneo`
          : `Tiene lezioni di ${rep.subject}`
      );
      if (hasExactMode && quizMode !== "ANY") {
        reasons.push(
          quizMode === "ONLINE"
            ? "Riceve online su Google Meet"
            : "Disponibile in presenza in università"
        );
      } else if (quizMode !== "ANY") {
        reasons.push(
          rep.mode === "ONLINE"
            ? "Primo orario libero online con lo stesso tutor"
            : "Disponibile in presenza in università"
        );
      }
      if (goalMeta) {
        reasons.push(`Adatto per ${goalMeta.title.toLowerCase()}`);
      }

      groups.push({
        tutorId,
        tutorName: rep.tutor_name,
        tutorUniversity: rep.tutor_university,
        tutorDegree: rep.tutor_degree,
        tutorBio: rep.tutor_bio,
        tutorAvatarColor: rep.tutor_avatar_color,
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
    <div className="space-y-12">
      {/* =========================================================
          MODE 1: ASYMMETRIC EDITORIAL SPLIT (UNOBRAVO / SERENIS)
         ========================================================= */}
      {viewMode === "quiz" && (
        <section className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Editorial Column: Headline + Real Candid Photo */}
          <div className="space-y-6 lg:sticky lg:top-24 lg:col-span-5">
            <div className="space-y-4">
              <h1 className="font-editorial text-balance text-4xl leading-[1.1] font-medium text-[#142622] sm:text-5xl">
                Trova lo studente giusto per preparare il prossimo esame.
              </h1>
              <p className="max-w-md text-pretty text-base leading-relaxed text-[#4B5E59]">
                Rispondi a tre domande brevi per vedere i tutor compatibili con la tua materia e
                prenotare subito senza creare un&nbsp;account.
              </p>
            </div>

            <figure className="overflow-hidden rounded-2xl bg-[#F5F4F0]">
              <img
                src="/images/hero-study.jpg"
                alt="Due studenti universitari che ripassano insieme con appunti e computer in biblioteca"
                className="aspect-[4/3] w-full object-cover"
              />
            </figure>

            <p className="text-sm text-[#4B5E59]">
              Blocco immediato dello slot al checkout, pagamento Stripe e promemoria automatici su
              Google Calendar e Telegram.
            </p>
          </div>

          {/* Right Interactive Matching Canvas */}
          <div className="rounded-3xl bg-[#F5F4F0] p-6 sm:p-8 lg:col-span-7">
            {/* Minimal Progress Header */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {quizStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setQuizStep((s) => (s === 3 ? 2 : 1))}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-medium text-[#142622] ring-1 ring-[#E4E2DC] transition hover:ring-[#0E5A4B]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Indietro
                  </button>
                )}
                <span className="tabular-nums text-sm font-medium text-[#4B5E59]">
                  Domanda {quizStep} di 3
                </span>
              </div>

              <button
                type="button"
                onClick={() => setViewMode("catalog")}
                className="text-sm font-medium text-[#0E5A4B] underline decoration-[#0E5A4B]/35 hover:decoration-[#0E5A4B]"
              >
                Vedi tutti gli slot ({slots.length})
              </button>
            </div>

            {/* 3-Segment Clean Progress Track */}
            <div
              className="mt-4 grid grid-cols-3 gap-2"
              role="progressbar"
              aria-valuenow={quizStep}
              aria-valuemin={1}
              aria-valuemax={3}
              aria-label={`Passaggio ${quizStep} di 3`}
            >
              {[1, 2, 3].map((step) => (
                <span
                  key={step}
                  className={`h-1 rounded-full transition-colors duration-300 ${
                    step <= quizStep ? "bg-[#0E5A4B]" : "bg-[#DEDCD4]"
                  }`}
                />
              ))}
            </div>

            {/* STEP 1 */}
            {quizStep === 1 && (
              <div key="step-1" className="step-reveal mt-8">
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-editorial text-2xl font-medium text-[#142622] outline-none sm:text-3xl"
                >
                  Su quale materia vuoi lavorare?
                </h2>
                <p className="mt-1.5 text-sm text-[#4B5E59]">
                  Scegli un esame per vedere subito chi ha disponibilità nei prossimi giorni.
                </p>

                <div className="mt-6 space-y-2.5">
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
                        className={`group flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl border px-5 py-3.5 text-left transition ${
                          active
                            ? "border-[#0E5A4B] bg-[#EBF5F2]"
                            : "border-[#E4E2DC] bg-white hover:border-[#0E5A4B]"
                        }`}
                      >
                        <span className="text-[15px] font-medium text-[#142622]">
                          {subj}
                        </span>
                        <span className="flex shrink-0 items-center gap-3">
                          <span className="tabular-nums text-xs text-[#4B5E59]">
                            {count} {count === 1 ? "orario" : "orari"}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`flex h-5 w-5 items-center justify-center rounded-full border transition ${
                              active
                                ? "border-[#0E5A4B] bg-[#0E5A4B] text-white"
                                : "border-[#C7C4BC] group-hover:border-[#0E5A4B]"
                            }`}
                          >
                            {active && <Check className="h-3 w-3" />}
                          </span>
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setQuizSubject("ALL");
                      setQuizStep(2);
                    }}
                    className="flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl border border-dashed border-[#C7C4BC] bg-transparent px-5 py-3.5 text-left transition hover:border-[#0E5A4B] hover:bg-white"
                  >
                    <span className="text-[15px] font-medium text-[#142622]">
                      Non ho ancora scelto, mostrami tutte le materie
                    </span>
                    <span className="tabular-nums text-xs text-[#4B5E59]">
                      {slots.length} orari
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2 */}
            {quizStep === 2 && (
              <div key="step-2" className="step-reveal mt-8">
                <p className="text-sm font-medium text-[#0E5A4B]">
                  {quizSubject === "ALL" ? "Tutte le materie" : quizSubject}
                </p>
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-editorial mt-1 text-2xl font-medium text-[#142622] outline-none sm:text-3xl"
                >
                  Che tipo di supporto ti serve di più?
                </h2>
                <p className="mt-1.5 text-sm text-[#4B5E59]">
                  La tua scelta viene condivisa col tutor così la sessione parte già mirata.
                </p>

                <div className="mt-6 space-y-2.5">
                  {GOALS.map((goal) => {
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
                        className={`group flex w-full items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-left transition ${
                          active
                            ? "border-[#0E5A4B] bg-[#EBF5F2]"
                            : "border-[#E4E2DC] bg-white hover:border-[#0E5A4B]"
                        }`}
                      >
                        <div className="space-y-0.5">
                          <span className="block text-[15px] font-semibold text-[#142622]">
                            {goal.title}
                          </span>
                          <span className="block text-sm text-[#4B5E59]">
                            {goal.subtitle}
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                            active
                              ? "border-[#0E5A4B] bg-[#0E5A4B] text-white"
                              : "border-[#C7C4BC] group-hover:border-[#0E5A4B]"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 3 */}
            {quizStep === 3 && (
              <div key="step-3" className="step-reveal mt-8">
                <p className="text-sm font-medium text-[#0E5A4B]">
                  {quizSubject === "ALL" ? "Tutte le materie" : quizSubject}
                  {selectedGoalObj ? `, ${selectedGoalObj.title.toLowerCase()}` : ""}
                </p>
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-editorial mt-1 text-2xl font-medium text-[#142622] outline-none sm:text-3xl"
                >
                  Come preferisci incontrare il tutor?
                </h2>
                <p className="mt-1.5 text-sm text-[#4B5E59]">
                  Subito dopo vedrai il profilo consigliato e potrai prenotare l&apos;orario libero.
                </p>

                <div className="mt-6 space-y-2.5">
                  {MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setQuizMode(opt.id);
                        setViewMode("results");
                      }}
                      className="group flex w-full items-center justify-between gap-4 rounded-2xl border border-[#E4E2DC] bg-white px-5 py-4 text-left transition hover:border-[#0E5A4B] hover:bg-[#EBF5F2]/60"
                    >
                      <div className="space-y-0.5">
                        <span className="block text-[15px] font-semibold text-[#142622]">
                          {opt.title}
                        </span>
                        <span className="block text-sm text-[#4B5E59]">
                          {opt.subtitle}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#0E5A4B] px-4 py-2 text-xs font-semibold text-white transition group-hover:bg-[#0A4539]">
                        Mostra tutor
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* =========================================================
          MODE 2: PERSONALIZED MATCH RESULTS (EDITORIAL, HUMAN)
         ========================================================= */}
      {viewMode === "results" && (
        <section className="step-reveal space-y-8">
          {/* Calm Editorial Match Header */}
          <div className="flex flex-col justify-between gap-6 border-b border-[#E4E2DC] pb-6 md:flex-row md:items-end">
            <div className="space-y-2">
              <h1 className="font-editorial text-3xl font-medium text-[#142622] sm:text-4xl">
                {matchedTutors.length === 1
                  ? "Il tutor più compatibile con le tue risposte"
                  : `I ${matchedTutors.length} tutor più compatibili per te`}
              </h1>
              <p className="text-sm text-[#4B5E59]">
                Selezione basata su:{" "}
                <strong className="font-semibold text-[#142622]">
                  {quizSubject === "ALL" ? "tutte le materie" : quizSubject}
                </strong>
                {selectedGoalObj && (
                  <>
                    , <strong className="font-semibold text-[#142622]">{selectedGoalObj.title.toLowerCase()}</strong>
                  </>
                )}
                ,{" "}
                <strong className="font-semibold text-[#142622]">
                  {quizMode === "ONLINE"
                    ? "online"
                    : quizMode === "IN_PERSON"
                    ? "in presenza"
                    : "qualsiasi modalità"}
                </strong>
                .
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={resetQuiz}
                className="min-h-11 rounded-full border border-[#E4E2DC] bg-white px-5 text-sm font-medium text-[#142622] transition hover:border-[#0E5A4B]"
              >
                Modifica risposte
              </button>
              <button
                type="button"
                onClick={() => setViewMode("catalog")}
                className="min-h-11 rounded-full bg-[#F5F4F0] px-5 text-sm font-medium text-[#142622] transition hover:bg-[#EAE8E1]"
              >
                Tutti gli slot ({slots.length})
              </button>
            </div>
          </div>

          {matchedTutors.length === 0 ? (
            <div className="rounded-3xl bg-[#F5F4F0] p-10 text-center">
              <p className="font-editorial text-2xl font-medium text-[#142622]">
                Tutti gli orari per questa materia risultano già prenotati
              </p>
              <p className="mt-2 text-sm text-[#4B5E59]">
                Puoi controllare gli altri tutor disponibili oppure cambiare materia.
              </p>
              <button
                type="button"
                onClick={() => setViewMode("catalog")}
                className="mt-5 min-h-11 rounded-full bg-[#0E5A4B] px-6 text-sm font-semibold text-white"
              >
                Esplora gli altri slot
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E4E2DC]">
              {matchedTutors.map((group, idx) => {
                const photo = getTutorPhoto(group.tutorName);
                return (
                  <article
                    key={group.tutorId}
                    className="grid grid-cols-1 gap-8 py-8 first:pt-0 lg:grid-cols-12"
                  >
                    {/* Tutor Editorial Profile (Left) */}
                    <div className="flex flex-col gap-5 sm:flex-row lg:col-span-6">
                      {photo ? (
                        <img
                          src={photo}
                          alt={`Ritratto di ${group.tutorName}`}
                          className="h-32 w-32 shrink-0 rounded-2xl object-cover sm:h-40 sm:w-36"
                        />
                      ) : (
                        <div
                          className="flex h-32 w-32 shrink-0 items-center justify-center rounded-2xl text-2xl font-semibold text-white sm:h-40 sm:w-36"
                          style={{ backgroundColor: group.tutorAvatarColor }}
                          aria-hidden="true"
                        >
                          {getInitials(group.tutorName)}
                        </div>
                      )}

                      <div className="space-y-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tabular-nums rounded-full bg-[#EBF5F2] px-3 py-0.5 text-xs font-semibold text-[#0E5A4B]">
                              {group.matchScore}% compatibile
                            </span>
                            {idx === 0 && (
                              <span className="rounded-full bg-[#FBF1E6] px-3 py-0.5 text-xs font-semibold text-[#8A4A1C]">
                                Prima scelta
                              </span>
                            )}
                          </div>
                          <h2 className="font-editorial mt-2 text-2xl font-medium text-[#142622]">
                            {group.tutorName}
                          </h2>
                          <p className="text-sm text-[#4B5E59]">
                            {group.tutorDegree || group.tutorUniversity}
                          </p>
                        </div>

                        {group.tutorBio && (
                          <p className="max-w-prose text-sm leading-relaxed text-[#2C3F3A]">
                            {group.tutorBio}
                          </p>
                        )}

                        <ul className="space-y-1.5 text-sm text-[#4B5E59]">
                          {group.reasons.map((reason) => (
                            <li key={reason} className="flex items-start gap-2">
                              <Check
                                className="mt-0.5 h-4 w-4 shrink-0 text-[#0E5A4B]"
                                aria-hidden="true"
                              />
                              <span>{reason}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Direct Available Time-Slots (Right) */}
                    <div className="rounded-2xl bg-[#F5F4F0] p-5 lg:col-span-6">
                      <div className="flex items-baseline justify-between gap-2 pb-3">
                        <h3 className="text-sm font-semibold text-[#142622]">
                          Prossimi orari liberi con {group.tutorName.split(" ")[0]}
                        </h3>
                        {!group.exactMatch && quizMode !== "ANY" && (
                          <span className="text-xs text-[#8A4A1C]">
                            Alternativa più veloce disponibile
                          </span>
                        )}
                      </div>

                      <div className="divide-y divide-[#E4E2DC] rounded-xl bg-white ring-1 ring-[#E4E2DC]">
                        {group.slots.map((slot) => {
                          const duration = getDurationMinutes(slot.start_time, slot.end_time);
                          return (
                            <div
                              key={slot.id}
                              className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                            >
                              <div className="space-y-0.5">
                                <p className="tabular-nums text-sm font-semibold text-[#142622] capitalize">
                                  {formatSlotDate(slot.start_time)},{" "}
                                  {formatSlotTime(slot.start_time)} – {formatSlotTime(slot.end_time)}
                                </p>
                                <p className="text-xs text-[#4B5E59]">
                                  {slot.subject} ({duration} min,{" "}
                                  {slot.mode === "ONLINE" ? "online" : "in presenza"})
                                </p>
                                {slot.title && (
                                  <p className="text-xs text-[#4B5E59]">{slot.title}</p>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => openBookingModal(slot)}
                                className="tabular-nums inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#0E5A4B] px-5 text-sm font-semibold text-white transition hover:bg-[#0A4539]"
                              >
                                Prenota {formatEur(slot.price_cents)}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =========================================================
          MODE 3: FULL CATALOG EXPLORER
         ========================================================= */}
      {viewMode === "catalog" && (
        <section className="step-reveal space-y-8">
          <div className="flex flex-col justify-between gap-4 border-b border-[#E4E2DC] pb-6 md:flex-row md:items-end">
            <div>
              <h1 className="font-editorial text-3xl font-medium text-[#142622] sm:text-4xl">
                Tutti gli orari disponibili
              </h1>
              <p className="mt-1 text-sm text-[#4B5E59]">
                Scegli direttamente uno slot o usa il questionario per farti guidare.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={resetQuiz}
                className="min-h-11 rounded-full bg-[#EBF5F2] px-5 text-sm font-semibold text-[#0E5A4B] transition hover:bg-[#D9ECE6]"
              >
                Usa il questionario guidato
              </button>
              <button
                type="button"
                onClick={refreshSlots}
                disabled={isRefreshing}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E4E2DC] bg-white px-4 text-sm font-medium text-[#142622] hover:border-[#0E5A4B] disabled:opacity-60"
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
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <label htmlFor="slot-search" className="visually-hidden">
                    Cerca materia, argomento o tutor
                  </label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#4B5E59]"
                    aria-hidden="true"
                  />
                  <input
                    id="slot-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca materia, argomento o tutor..."
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="min-h-12 w-full rounded-full border border-[#DCD9D0] bg-[#F5F4F0]/70 py-2.5 pr-4 pl-11 text-[#142622] placeholder:text-[#6B7B76]"
                  />
                </div>

                <fieldset className="flex shrink-0 items-center gap-1 rounded-full bg-[#F5F4F0] p-1">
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
                      className={`min-h-10 rounded-full px-4 text-sm font-medium transition ${
                        selectedMode === opt.id
                          ? "bg-white font-semibold text-[#142622] shadow-2xs"
                          : "text-[#4B5E59] hover:text-[#142622]"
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
                  className={`min-h-9 rounded-full px-4 text-xs font-medium transition ${
                    selectedSubject === "ALL"
                      ? "bg-[#142622] text-white"
                      : "bg-[#F5F4F0] text-[#142622] hover:bg-[#EAE8E1]"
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
                    className={`min-h-9 rounded-full px-4 text-xs font-medium transition ${
                      selectedSubject === subj
                        ? "bg-[#0E5A4B] text-white"
                        : "bg-[#F5F4F0] text-[#142622] hover:bg-[#EAE8E1]"
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
            </div>
          </search>

          {filteredCatalogSlots.length === 0 ? (
            <div className="rounded-3xl bg-[#F5F4F0] p-10 text-center">
              <p className="font-medium text-[#142622]">
                Nessuno slot corrisponde a questi filtri.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedSubject("ALL");
                  setSelectedMode("ALL");
                  setSearchQuery("");
                }}
                className="mt-3 text-sm font-semibold text-[#0E5A4B] underline"
              >
                Mostra tutti gli orari disponibili
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E4E2DC] border-t border-b border-[#E4E2DC]">
              {filteredCatalogSlots.map((slot) => {
                const duration = getDurationMinutes(slot.start_time, slot.end_time);
                const photo = getTutorPhoto(slot.tutor_name);
                return (
                  <article
                    key={slot.id}
                    className="flex flex-col justify-between gap-4 py-5 md:flex-row md:items-center"
                  >
                    <div className="flex items-start gap-4">
                      {photo ? (
                        <img
                          src={photo}
                          alt={`Ritratto di ${slot.tutor_name}`}
                          className="h-14 w-14 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
                          style={{ backgroundColor: slot.tutor_avatar_color }}
                          aria-hidden="true"
                        >
                          {getInitials(slot.tutor_name)}
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#0E5A4B]">
                            {slot.subject}
                          </span>
                          <span className="text-xs text-[#4B5E59]">
                            {slot.mode === "ONLINE" ? "Online" : "In presenza"}
                          </span>
                        </div>
                        <h2 className="font-editorial text-xl font-medium text-[#142622]">
                          {slot.title || `Lezione di ${slot.subject}`}
                        </h2>
                        <p className="text-sm text-[#4B5E59]">
                          Con <strong className="font-medium text-[#142622]">{slot.tutor_name}</strong>,{" "}
                          {slot.tutor_degree || slot.tutor_university}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 md:shrink-0 md:justify-end">
                      <div className="md:text-right">
                        <p className="tabular-nums text-sm font-semibold text-[#142622] capitalize">
                          {formatSlotDate(slot.start_time)}, {formatSlotTime(slot.start_time)} –{" "}
                          {formatSlotTime(slot.end_time)}
                        </p>
                        <p className="tabular-nums text-xs text-[#4B5E59]">
                          {duration} min, {slot.location}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openBookingModal(slot)}
                        className="tabular-nums inline-flex min-h-12 items-center justify-center rounded-full bg-[#0E5A4B] px-6 text-sm font-semibold text-white transition hover:bg-[#0A4539]"
                      >
                        Prenota {formatEur(slot.price_cents)}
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
          <div className="max-h-[90dvh] overflow-y-auto rounded-3xl border border-[#E4E2DC] bg-white p-6 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1
                  id="booking-dialog-title"
                  className="font-editorial text-2xl font-medium text-[#142622]"
                >
                  Prenota il tuo orario
                </h1>
                <p className="mt-1 text-sm text-[#4B5E59]">
                  Lo slot resta riservato per 30 minuti mentre completi il pagamento.
                </p>
              </div>
              <button
                type="button"
                onClick={closeBookingModal}
                disabled={isSubmitting}
                aria-label="Chiudi finestra prenotazione"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#4B5E59] hover:bg-[#F5F4F0] hover:text-[#142622]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Selected Slot Summary */}
            <div className="mt-5 rounded-2xl bg-[#F5F4F0] p-4 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-[#142622]">{activeSlot.subject}</span>
                <span className="tabular-nums text-base font-bold text-[#0E5A4B]">
                  {formatEur(activeSlot.price_cents)}
                </span>
              </div>
              <p className="mt-1 text-[#2C3F3A]">Tutor: {activeSlot.tutor_name}</p>
              <p className="tabular-nums mt-0.5 text-[#4B5E59] capitalize">
                {formatSlotRange(activeSlot.start_time, activeSlot.end_time)}
              </p>
              <p className="mt-0.5 text-xs text-[#4B5E59]">{activeSlot.location}</p>
            </div>

            {bookingError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-3 rounded-2xl border border-[#F1C5C2] bg-[#FEF6F5] p-4 text-sm text-[#8F241F]"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B8332A]" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {bookingError.code === "SLOT_ALREADY_TAKEN"
                      ? "Orario appena prenotato da un altro studente"
                      : "Prenotazione non completata"}
                  </p>
                  <p>{bookingError.message}</p>
                  {bookingError.code === "SLOT_ALREADY_TAKEN" && (
                    <button
                      type="button"
                      onClick={closeBookingModal}
                      className="mt-1 inline-flex text-xs font-semibold underline"
                    >
                      Scegli un altro orario disponibile
                    </button>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleBookingSubmit} className="mt-5 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="student-name"
                  className="mb-1 block text-sm font-medium text-[#142622]"
                >
                  Nome e cognome <span aria-hidden="true" className="text-[#B8332A]">*</span>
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
                  placeholder="Chiara Bianchi"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="field-input min-h-12 w-full rounded-xl border border-[#D4D1C8] bg-white px-3.5 py-2.5 text-[#142622]"
                />
                <div className="field-error">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Inserisci nome e cognome (almeno 2 caratteri).</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-email"
                  className="mb-1 block text-sm font-medium text-[#142622]"
                >
                  Email <span aria-hidden="true" className="text-[#B8332A]">*</span>
                </label>
                <p id="email-hint" className="mb-1 text-xs text-[#4B5E59]">
                  Dove riceverai conferma e invito Google Calendar.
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
                  className="field-input min-h-12 w-full rounded-xl border border-[#D4D1C8] bg-white px-3.5 py-2.5 text-[#142622]"
                />
                <div className="field-error">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Inserisci un indirizzo email valido (es. nome@universita.it).</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-notes"
                  className="mb-1 block text-sm font-medium text-[#142622]"
                >
                  Nota per il tutor <span className="font-normal text-[#4B5E59]">(facoltativa)</span>
                </label>
                <textarea
                  id="student-notes"
                  name="studentNotes"
                  rows={2}
                  maxLength={400}
                  placeholder="Es. Vorrei rivedere gli integrali per parti."
                  value={studentNotes}
                  onChange={(e) => setStudentNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D1C8] bg-white px-3.5 py-2.5 text-[#142622]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeBookingModal}
                  disabled={isSubmitting}
                  className="min-h-12 rounded-full border border-[#D4D1C8] bg-white px-5 text-sm font-medium text-[#142622] hover:bg-[#F5F4F0]"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="tabular-nums inline-flex min-h-12 items-center justify-center rounded-full bg-[#0E5A4B] px-6 text-sm font-semibold text-white transition hover:bg-[#0A4539] disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Blocco dello slot in corso..."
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
