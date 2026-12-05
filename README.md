# Peer Tutoring (nome provvisorio)

Piattaforma di tutoring peer-to-peer: il tutor pubblica gli slot, lo studente prenota e paga
(Stripe test mode), la conferma arriva in automatico. Hackathon JESAP, 5 dicembre 2026.

**Stack:** Next.js 16 (App Router, TypeScript) · Postgres (`pg`) · Stripe Checkout · Vercel

## Avvio in locale

```bash
npm install
cp .env.example .env.local   # poi compila le chiavi (vedi sotto)
docker compose up -d         # Postgres locale (oppure DATABASE_URL di Neon/Supabase)
npm run db:migrate           # crea le tabelle (idempotente)
npm run db:seed              # slot demo
npm run dev                  # http://localhost:3000
```

**Mock mode:** se `STRIPE_SECRET_KEY` è vuota, il pagamento viene simulato e la prenotazione
viene confermata subito. Così frontend e backend lavorano senza aspettare Stripe.

### Stripe in locale
```bash
brew install stripe/stripe-cli/stripe && stripe login
stripe listen --forward-to localhost:3000/api/stripe/webhook   # copia il whsec_... in STRIPE_WEBHOOK_SECRET
stripe trigger checkout.session.completed                       # test rapido del webhook
```
Carte di test: `4242 4242 4242 4242` (ok) · `4000 0000 0000 0002` (rifiutata) · `4000 0000 0000 9995` (fondi insufficienti). Qualsiasi data futura e CVC.

## Test anti double-booking
```bash
npm run test:load                                  # 20 richieste parallele sullo stesso slot
BASE_URL=https://<app>.vercel.app npm run test:load  # sul deploy
```
Atteso: `{ '201': 1, '409': 19 }`, cioè una sola prenotazione riuscita.

**Come funziona:** `holdSlot()` in [src/lib/bookings.ts](src/lib/bookings.ts) fa un
`UPDATE slots SET status='held' ... WHERE id=$1 AND status='available' RETURNING`, che è atomico grazie al lock di riga di Postgres.
Le richieste concorrenti rivalutano il `WHERE` dopo il commit della prima e non trovano più lo slot libero, quindi ricevono 409.
Seconda rete di sicurezza: l'indice unico parziale `bookings_one_active_per_slot`.
L'hold dura 31 minuti, la Checkout Session scade dopo 30: Stripe non può incassare uno slot già tornato libero.

## Contratto del team (non cambiarlo senza dirlo agli altri)

### Stati
- `slots.status`: `available` → `held` (studente su Stripe) → `booked` (pagato)
- `bookings.status`: `pending` → `paid` | `expired` | `cancelled` | `failed`

Schema completo: [db/schema.sql](db/schema.sql)

### API (errori sempre nel formato `{ error: "CODICE", message: "testo per l'utente" }`)
| Metodo | Path | Body / query | Risposta |
|---|---|---|---|
| GET | `/api/slots` | `?subject=` opzionale | `{ slots: [{ id, subject, startAt, endAt, priceCents, tutorName }] }` |
| POST | `/api/slots` | `{ tutorName, tutorEmail, subject, startAt, endAt, priceCents }` | 201 `{ id }` |
| POST | `/api/bookings` | `{ slotId, name, email }` | 201 `{ bookingId, checkoutUrl }` · 409 `SLOT_TAKEN` · 404 · 502 |
| GET | `/api/bookings/:id` | | `{ status, subject, tutorName, startAt, endAt, priceCents }` |
| POST | `/api/bookings/:id/cancel` | | `{ status }`: libera lo slot (pagina di annullamento di Stripe) |
| POST | `/api/stripe/webhook` | evento Stripe firmato | idempotente (tabella `stripe_events`) |
| GET | `/api/tutor/dashboard` | `?email=` | `{ tutor, stats, slots }` |

### Casi d'errore gestiti
| Caso | Dove |
|---|---|
| Slot già preso | 409 da `holdSlot`, messaggio in UI e lista slot ricaricata |
| Carta rifiutata | Stripe Checkout fa riprovare; se lo studente abbandona, la sessione scade e lo slot si libera (`checkout.session.expired`) |
| Webhook duplicato | `INSERT ... ON CONFLICT DO NOTHING` su `stripe_events` nella stessa transazione |
| Annullamento su Stripe | `/booking/cancel` fa scadere la sessione e libera subito lo slot |
| Stripe non raggiungibile | prenotazione `failed`, slot liberato, 502 con messaggio chiaro |

## Divisione dei compiti
Guide passo passo per ruolo, da usare con Claude Code: [docs/team/](docs/team/) (iniziate da [00-COMUNE.md](docs/team/00-COMUNE.md)).

| | Chi | File principali | TODO |
|---|---|---|---|
| **A** | Backend e concorrenza | `src/lib/bookings.ts`, `src/app/api/slots`, `db/`, `scripts/` | Deploy su Vercel + Neon, test di carico sul deploy, poi il pitch |
| **B** | Pagamenti e integrazioni | `src/app/api/stripe/webhook`, `src/app/api/bookings`, `src/lib/notify.ts` | Chiavi Stripe, webhook in produzione, email di conferma, bot Telegram, Google Calendar |
| **C** | Frontend, UX e dashboard | `src/app/page.tsx`, `src/app/tutor`, `src/app/booking`, `src/components` | Landing page, design, dashboard tutor, test di usabilità |

Workflow git: un branch per persona (`feat/a-...`), merge su `main` almeno ogni ora, commit piccoli e descrittivi.

## Deploy (Vercel + Neon)
1. Create un database su neon.tech e copiate la connection string (`?sslmode=require`).
2. Eseguite `DATABASE_URL=<neon> npm run db:migrate && DATABASE_URL=<neon> npm run db:seed`.
3. Su Vercel: importate la repo e impostate le env `DATABASE_URL`, `APP_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
4. Su Stripe, in Developers → Webhooks, aggiungete l'endpoint `https://<app>.vercel.app/api/stripe/webhook` con gli eventi
   `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.

## Sicurezza
Nessun segreto nel repo: `.env*` è in `.gitignore` e si committa solo `.env.example`.
Prima di ogni push controllate con `git grep -nE "sk_(test|live)_|whsec_"`, che non deve restituire nulla.
