"use client";

import Link from "next/link";
import { useState } from "react";
import { euro, when } from "@/components/format";

type Dashboard = {
  tutor: { name: string; email: string };
  stats: { totalSlots: number; bookedSlots: number; revenueCents: number };
  slots: { id: number; subject: string; startAt: string; priceCents: number; status: string; studentName: string | null }[];
};

const STATUS_LABEL: Record<string, string> = { available: "Libero", held: "In pagamento", booked: "Prenotato" };

// TODO(C): dashboard tutor (bonus 3 punti) — grafici, prossime lezioni, design.
export default function TutorPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [start, setStart] = useState("");
  const [duration, setDuration] = useState(60);
  const [price, setPrice] = useState("15");
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function loadDashboard(e = email) {
    const res = await fetch(`/api/tutor/dashboard?email=${encodeURIComponent(e)}`, { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setDash(data);
    else setDash(null);
  }

  async function createSlot(ev: React.FormEvent) {
    ev.preventDefault();
    setMsg(null);
    const startAt = new Date(start);
    const res = await fetch("/api/slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tutorName: name,
        tutorEmail: email,
        subject,
        startAt: startAt.toISOString(),
        endAt: new Date(startAt.getTime() + duration * 60000).toISOString(),
        priceCents: Math.round(parseFloat(price.replace(",", ".")) * 100),
      }),
    });
    const data = await res.json();
    setMsg(res.ok ? { ok: true, text: "Slot pubblicato ✔" } : { ok: false, text: data.message });
    if (res.ok) loadDashboard();
  }

  const input = "rounded border px-3 py-2";
  return (
    <main className="mx-auto w-full max-w-3xl p-6">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Area tutor</h1>
        <Link href="/" className="text-sm underline">Vai agli slot</Link>
      </header>

      <form onSubmit={createSlot} className="grid gap-2 rounded-lg border p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Pubblica uno slot</h2>
        <input required placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} className={input} />
        <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)}
          onBlur={() => email && loadDashboard()} className={input} />
        <input required placeholder="Materia (es. Analisi 1)" value={subject} onChange={(e) => setSubject(e.target.value)} className={input} />
        <input required type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className={input} />
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={input}>
          <option value={30}>30 minuti</option>
          <option value={60}>1 ora</option>
          <option value={90}>1 ora e mezza</option>
          <option value={120}>2 ore</option>
        </select>
        <input required inputMode="decimal" placeholder="Prezzo €" value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
        <button className="rounded bg-black px-4 py-2 font-medium text-white sm:col-span-2">Pubblica</button>
        {msg && <p role="alert" className={`sm:col-span-2 text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</p>}
      </form>

      {dash && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold">Ciao {dash.tutor.name}</h2>
          <p className="text-sm text-gray-600">
            {dash.stats.bookedSlots}/{dash.stats.totalSlots} slot prenotati · incasso {euro(dash.stats.revenueCents)}
          </p>
          <table className="mt-4 w-full text-left text-sm">
            <thead><tr><th>Quando</th><th>Materia</th><th>Prezzo</th><th>Stato</th><th>Studente</th></tr></thead>
            <tbody>
              {dash.slots.map((s) => (
                <tr key={s.id} className="border-t">
                  <td className="py-2">{when(s.startAt)}</td>
                  <td>{s.subject}</td>
                  <td>{euro(s.priceCents)}</td>
                  <td>{STATUS_LABEL[s.status] ?? s.status}</td>
                  <td>{s.studentName ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
