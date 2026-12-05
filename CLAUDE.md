@AGENTS.md

# Passato (ex PeerStudy): tutoring peer-to-peer (Hackathon JESAP, 5 dicembre 2026)

Il tutor pubblica slot, lo studente prenota e paga (Stripe test mode, oppure il simulatore integrato se
`STRIPE_SECRET_KEY` è vuota), conferma e promemoria partono in automatico (email/Telegram), con Google Calendar.
Consegna alle 17:30. App online: https://hackaton-jesap.vercel.app (stato: `/api/health`).

## Struttura
- Logica di prenotazione, anti double-booking e conferma idempotente: [src/lib/booking-service.ts](src/lib/booking-service.ts)
- Database: [db/schema.sql](db/schema.sql) (applicato da [db/seed.ts](db/seed.ts)), connessione in [src/lib/db.ts](src/lib/db.ts)
- Stripe: [src/lib/stripe.ts](src/lib/stripe.ts), webhook [src/app/api/webhooks/stripe](src/app/api/webhooks/stripe/route.ts), verifica [verify-payment](src/app/api/bookings/[id]/verify-payment/route.ts)
- Telegram: [src/lib/telegram.ts](src/lib/telegram.ts), [src/app/api/webhooks/telegram](src/app/api/webhooks/telegram/route.ts)
- Google Calendar: [src/lib/google-calendar.ts](src/lib/google-calendar.ts), [src/app/api/google](src/app/api/google/)
- Promemoria: [src/app/api/reminders/run](src/app/api/reminders/run/route.ts) (invio di massa protetto da `CRON_SECRET`)
- UI: [src/components](src/components/), [src/app](src/app/)
- Test: `npm run test:concurrency` (20 richieste parallele) e `npm run test:robustness`, con `TEST_BASE_URL=...`

## Regole per Claude
- Lavora sul branch dell'utente, mai direttamente su `main`: il merge su `main` lo fa solo A
  (vedi [docs/team/00-COMUNE.md](docs/team/00-COMUNE.md)), altrimenti Vercel blocca il deploy.
- Non cambiare la logica anti double-booking in booking-service.ts senza rilanciare `npm run test:concurrency`.
- Lo schema del DB si cambia solo d'accordo con A e deve restare idempotente (`IF NOT EXISTS`).
- Mai segreti nel codice o nei commit: solo `process.env.X`, e ogni nuova variabile va in `.env.example`, vuota.
- Messaggi all'utente in italiano e chiari. Prima del commit: `npm run lint` e `npm run build`.
- Non installare pacchetti senza dirlo all'utente (`package-lock.json` crea conflitti).
- Tempo limitato: preferisci la soluzione più semplice che funziona nella demo dal vivo.
