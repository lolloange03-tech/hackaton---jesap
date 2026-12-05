@AGENTS.md

# Progetto: piattaforma di tutoring peer-to-peer (Hackathon JESAP, 5 dicembre 2026)

Il tutor pubblica slot, lo studente prenota e paga (Stripe test mode), conferma e promemoria
partono in automatico. Consegna alle 17:30, demo live alle 17:30-18:30.

## Chi sta lavorando
Il team è di 3 persone con ruoli fissi. **All'inizio di ogni sessione chiedi all'utente se è A, B o C**
(se non l'ha già detto) e leggi la sua guida:
- A, backend, infrastruttura, concorrenza, pitch: [docs/team/A-backend.md](docs/team/A-backend.md)
- B, pagamenti e integrazioni (Stripe, email, Telegram, Calendar): [docs/team/B-pagamenti.md](docs/team/B-pagamenti.md)
- C, frontend, UX, landing, dashboard tutor: [docs/team/C-frontend.md](docs/team/C-frontend.md)
- Regole comuni: [docs/team/00-COMUNE.md](docs/team/00-COMUNE.md)

Il contratto (stati, API, formato errori, casi d'errore) è nel [README.md](README.md). Rispettalo.

## Regole per Claude
- Modifica solo i file del ruolo dell'utente (elencati nella sua guida). Se serve toccare un file
  di un altro ruolo, fermati e dì all'utente cosa chiedere al collega.
- Lo schema del DB ([db/schema.sql](db/schema.sql)) lo modifica solo A. Le modifiche devono restare
  idempotenti (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).
- Non cambiare la logica anti double-booking in [src/lib/bookings.ts](src/lib/bookings.ts) senza rilanciare
  `npm run test:load` (deve dare `{ '201': 1, '409': 19 }`).
- Mai segreti nel codice o nei commit: solo `process.env.X`, e ogni nuova variabile va aggiunta (vuota)
  a [.env.example](.env.example).
- Messaggi all'utente finale in italiano, chiari, e per le API il formato `{ error, message }`
  (helper `apiError` in [src/lib/http.ts](src/lib/http.ts)).
- Prima di ogni commit: `npm run lint && npm run typecheck`. Commit piccoli, messaggi in italiano
  che dicono cosa fa il cambiamento.
- Non installare pacchetti senza dirlo all'utente (deve avvisare il team: `package-lock.json` crea conflitti).
- Tempo limitato: preferisci la soluzione più semplice che funziona nella demo live.
