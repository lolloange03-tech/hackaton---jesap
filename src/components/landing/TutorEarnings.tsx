"use client";

import { useState } from "react";

const WEEKS_PER_MONTH = 4.33;
const TAKE_RATE = 0.15;

const eur = (v: number) =>
  new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

// Calcolatore per i tutor: quanto guadagni al mese con il tuo prezzo e le tue ore.
export function TutorEarnings() {
  const [price, setPrice] = useState(15);
  const [hours, setHours] = useState(4);
  const [founder, setFounder] = useState(true);

  const gross = price * hours * WEEKS_PER_MONTH;
  const net = founder ? gross : gross * (1 - TAKE_RATE);

  return (
    <div className="rounded-2xl bg-[#FAF9F5] p-6 text-[#151A30] shadow-[0_18px_40px_rgba(80,60,0,0.18)] sm:p-7">
      <h3 className="font-editorial text-2xl">Quanto guadagni in un mese</h3>

      <label htmlFor="earn-price" className="mt-6 block text-sm font-bold">
        Prezzo a lezione
      </label>
      <div className="mt-1 flex items-center gap-4">
        <input
          id="earn-price"
          type="range"
          min={10}
          max={30}
          step={1}
          value={price}
          onChange={(e) => setPrice(Number(e.target.value))}
          className="min-h-11 flex-1 accent-[#1F3FAE]"
        />
        <output htmlFor="earn-price" className="w-20 text-right text-lg font-extrabold tabular-nums">
          {eur(price)}/h
        </output>
      </div>

      <label htmlFor="earn-hours" className="mt-4 block text-sm font-bold">
        Ore a settimana
      </label>
      <div className="mt-1 flex items-center gap-4">
        <input
          id="earn-hours"
          type="range"
          min={1}
          max={15}
          step={1}
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="min-h-11 flex-1 accent-[#1F3FAE]"
        />
        <output htmlFor="earn-hours" className="w-20 text-right text-lg font-extrabold tabular-nums">
          {hours} {hours === 1 ? "ora" : "ore"}
        </output>
      </div>

      <label className="mt-4 flex min-h-11 items-center gap-3 text-[15px] font-semibold">
        <input
          type="checkbox"
          checked={founder}
          onChange={(e) => setFounder(e.target.checked)}
          className="h-5 w-5 accent-[#1F3FAE]"
        />
        Sono tra i primi 50 Tutor fondatori
      </label>

      <div className="mt-5 border-t-2 border-[#151A30] pt-4" aria-live="polite">
        <p className="text-sm text-[#5A607A]">
          {founder ? "Al mese, a commissione zero" : "Al mese, dopo il 15% di commissione"}
        </p>
        <p className="font-editorial text-5xl leading-tight tabular-nums">{eur(net)}</p>
        <p className="text-sm text-[#5A607A]">
          {founder
            ? `Dopo la sessione invernale: ${eur(gross * (1 - TAKE_RATE))} al mese, con il 15%.`
            : `Pagato dagli studenti: ${eur(gross)} al mese.`}
        </p>
      </div>
    </div>
  );
}
