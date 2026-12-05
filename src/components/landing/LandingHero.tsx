import Link from "next/link";
import type { PublicSlot } from "@/components/StudentMarketplace";
import { formatEur, formatSlotDate, formatSlotTime, getInitials } from "@/lib/format";

interface Props {
  slots: PublicSlot[];
}

// Fascia d'apertura della homepage: promessa del brand + il prossimo orario libero vero, dal database.
export function LandingHero({ slots }: Props) {
  const next = slots[0];
  const subjects = new Set(slots.map((s) => s.subject)).size;
  const tutors = new Set(slots.map((s) => s.tutor_id)).size;

  return (
    <section
      aria-labelledby="landing-title"
      className="full-bleed -mt-8 bg-[#1F3FAE] text-[#FAF9F5] lg:-mt-12"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-7">
          <h1
            id="landing-title"
            className="font-editorial text-balance text-5xl leading-[1.02] sm:text-6xl lg:text-7xl"
          >
            Impara da chi <span className="hl-mark text-[#FAF9F5]">l&apos;ha già passato.</span>
          </h1>
          <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-[#DFE5FF]">
            Ripetizioni per il tuo esame con studenti che l&apos;hanno già superato, a prezzo da
            studente. Niente account: scegli l&apos;orario, paghi con carta, e conferma e promemoria
            arrivano da soli su Telegram e nel tuo calendario.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="#prenota"
              className="inline-flex min-h-12 items-center rounded-xl bg-[#FFE14D] px-6 text-base font-bold text-[#151A30] transition hover:bg-[#FFE97A]"
            >
              Trova il tuo tutor
            </a>
            <Link
              href="/tutor"
              className="inline-flex min-h-12 items-center rounded-xl border-2 border-[#FAF9F5]/70 px-6 text-base font-bold text-[#FAF9F5] transition hover:border-[#FAF9F5] hover:bg-white/10"
            >
              Sono un tutor
            </Link>
          </div>
          {slots.length > 0 && (
            <p className="mt-8 text-sm text-[#C9D3FF] tabular-nums">
              Adesso: {slots.length} {slots.length === 1 ? "orario libero" : "orari liberi"} ·{" "}
              {subjects} {subjects === 1 ? "esame" : "esami"} · {tutors} tutor
            </p>
          )}
        </div>

        <div className="lg:col-span-5">
          {next ? (
            <article
              aria-label="Il prossimo orario libero"
              className="rotate-[-1.2deg] rounded-2xl bg-[#FDFDFB] p-6 text-[#151A30] shadow-[0_28px_60px_rgba(5,10,40,0.45)]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#DFE2EC] pb-3 text-[13px] text-[#5A607A]">
                <span>Il prossimo orario libero</span>
                <span className="rounded bg-[#FFE14D] px-2 py-0.5 text-xs font-bold text-[#151A30]">
                  {next.mode === "ONLINE" ? "Online" : "Di persona"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-dashed border-[#DFE2EC] py-4">
                <div>
                  <p className="text-lg leading-tight font-bold">{next.subject}</p>
                  <p className="mt-1 text-sm text-[#5A607A] capitalize">
                    {formatSlotDate(next.start_time)} · {formatSlotTime(next.start_time)}
                  </p>
                </div>
                <p className="font-hand shrink-0 text-5xl text-[#1F3FAE]">
                  {formatEur(next.price_cents)}
                </p>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1F3FAE] text-sm font-bold text-white"
                >
                  {getInitials(next.tutor_name)}
                </span>
                <div className="min-w-0">
                  <p className="font-bold">{next.tutor_name}</p>
                  <p className="truncate text-sm text-[#5A607A]">
                    {[next.tutor_degree, next.tutor_university].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              <a
                href="#prenota"
                className="mt-5 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#1F3FAE] text-base font-bold text-white transition hover:bg-[#18338F]"
              >
                Prenota un orario
              </a>
            </article>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/40 p-8 text-[#DFE5FF]">
              <p className="text-lg font-bold text-white">Nuovi orari in arrivo.</p>
              <p className="mt-2">
                I tutor stanno pubblicando i loro slot. Hai preso 28 o più in un esame?{" "}
                <Link href="/tutor" className="font-bold text-[#FFE14D] underline">
                  Diventa tutor
                </Link>
                .
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
