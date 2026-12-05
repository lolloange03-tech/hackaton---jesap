import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { TutorEarnings } from "./TutorEarnings";

const STEPS = [
  {
    n: "1",
    title: "Scegli l'esame e il tutor",
    text: "Vedi chi studia nel tuo corso, i suoi prossimi orari liberi e il prezzo, prima di prenotare.",
  },
  {
    n: "2",
    title: "Prenoti e paghi, senza account",
    text: `Ti bastano nome ed email. L'orario resta bloccato per te ${BRAND.slotHoldMinutes} minuti mentre paghi con carta su Stripe.`,
  },
  {
    n: "3",
    title: "Il resto arriva da solo",
    text: "Conferma e promemoria su Telegram, e aggiungi la lezione al tuo Google Calendar con un tocco.",
  },
];

const FAQ = [
  {
    q: "Devo registrarmi?",
    a: "No. Per prenotare ti bastano nome ed email: paghi la singola lezione e ricevi subito la conferma.",
  },
  {
    q: "Quanto costa una lezione?",
    a: "Il prezzo lo decide il tutor e lo vedi prima di prenotare, di solito tra 12 e 20 € l'ora. Nessun abbonamento e nessun costo di iscrizione.",
  },
  {
    q: "E se qualcun altro prenota lo stesso orario?",
    a: `Quando inizi a prenotare, l'orario è bloccato per te per ${BRAND.slotHoldMinutes} minuti. Se qualcuno l'ha preso un attimo prima, te lo diciamo subito e ti mostriamo gli altri orari liberi.`,
  },
  {
    q: "E se la carta viene rifiutata?",
    a: "Non ti addebitiamo nulla e l'orario torna libero: puoi riprovare con un'altra carta.",
  },
  {
    q: "Come ricevo conferma e promemoria?",
    a: "Su Telegram, collegando il nostro bot, e nel tuo Google Calendar. Puoi anche scaricare l'evento da aggiungere a qualsiasi calendario.",
  },
  {
    q: `Quanto trattiene ${BRAND.name}?`,
    a: "Il 15% di ogni lezione pagata, che copre pagamenti, promemoria e calendario. I primi 50 Tutor fondatori non pagano nulla fino a fine sessione invernale.",
  },
];

// Sezioni della landing sotto il marketplace: come funziona, tutor, domande, chiusura.
export function LandingSections() {
  return (
    <>
      <section aria-labelledby="come-titolo" className="border-t border-[#DFE2EC] pt-14">
        <h2 id="come-titolo" className="font-editorial max-w-3xl text-balance text-4xl leading-[1.05] sm:text-5xl">
          Dal gruppo del corso al calendario, in tre passi
        </h2>
        <ol className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="border-t-[3px] border-[#151A30] pt-4">
              <span aria-hidden="true" className="font-hand block text-6xl text-[#1F3FAE]">
                {s.n}
              </span>
              <h3 className="mt-2 text-xl font-bold">{s.title}</h3>
              <p className="mt-2 text-[#5A607A]">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        id="per-i-tutor"
        aria-labelledby="tutor-titolo"
        className="full-bleed mt-20 scroll-mt-20 bg-[#FFE14D] text-[#151A30]"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:py-20">
          <div>
            <h2 id="tutor-titolo" className="font-editorial text-balance text-4xl leading-[1.05] sm:text-5xl">
              Hai preso 28 o più? Fatti pagare per quello che sai già.
            </h2>
            <p className="mt-5 max-w-xl text-lg">
              Pubblichi i tuoi orari e decidi tu il prezzo. Prenotazioni, pagamenti, promemoria e
              calendario li gestiamo noi.
            </p>
            <ul className="mt-5 list-disc space-y-1.5 pl-5">
              <li>Una dashboard con i tuoi slot, le prenotazioni e gli incassi</li>
              <li>Notifica su Telegram a ogni nuova prenotazione</li>
              <li>I primi 50 Tutor fondatori non pagano commissioni fino a fine sessione invernale</li>
            </ul>
            <Link
              href="/tutor"
              className="mt-8 inline-flex min-h-12 items-center rounded-xl bg-[#151A30] px-6 text-base font-bold text-[#FAF9F5] transition hover:bg-[#1F3FAE]"
            >
              Pubblica i tuoi slot
            </Link>
          </div>
          <TutorEarnings />
        </div>
      </section>

      <section aria-labelledby="faq-titolo" className="mx-auto max-w-3xl pt-20">
        <h2 id="faq-titolo" className="font-editorial text-4xl leading-[1.05] sm:text-5xl">
          Domande che ci fanno tutti
        </h2>
        <div className="mt-8 divide-y divide-[#DFE2EC] border-y border-[#DFE2EC]">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-2">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold">
                {f.q}
                <span aria-hidden="true" className="text-2xl text-[#1F3FAE] transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="pb-4 text-[#5A607A]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="fine-titolo"
        className="full-bleed -mb-8 mt-20 bg-[#1F3FAE] text-center text-[#FAF9F5] lg:-mb-12"
      >
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
          <h2 id="fine-titolo" className="font-editorial text-balance text-4xl leading-[1.05] sm:text-6xl">
            L&apos;appello non aspetta. <span className="text-[#FFE14D]">Il tuo tutor sì.</span>
          </h2>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a
              href="#prenota"
              className="inline-flex min-h-12 items-center rounded-xl bg-[#FFE14D] px-6 text-base font-bold text-[#151A30] transition hover:bg-[#FFE97A]"
            >
              Trova il tuo tutor
            </a>
            <a
              href="#per-i-tutor"
              className="inline-flex min-h-12 items-center rounded-xl border-2 border-[#FAF9F5]/70 px-6 text-base font-bold transition hover:border-[#FAF9F5] hover:bg-white/10"
            >
              Diventa tutor
            </a>
          </div>
          <p className="mt-10 text-sm text-[#C9D3FF]">
            {BRAND.name} · fatto da studenti, per studenti · Hackathon JESAP 2026
          </p>
        </div>
      </section>
    </>
  );
}
