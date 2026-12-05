# PeerStudy — Piattaforma di Tutoring Peer-to-Peer

Piattaforma web full-stack per il tutoring universitario peer-to-peer sviluppata per l'**Hackathon JESAP (5 Dicembre 2026)**.

- Il **tutor** pubblica e gestisce i propri slot dalla **Dashboard Tutor** (`/tutor`).
- Lo **studente** trova uno slot e prenota **senza registrazione obbligatoria** in meno di 30 secondi (`/`).
- Il pagamento avviene via **Stripe Test Mode** (con simulatore locale automatico in sviluppo se le chiavi non sono ancora configurate).
- **Conferme e promemoria** vengono gestiti automaticamente con integrazione **Bot Telegram** e **Google Calendar**.

---

## Stack Tecnologico
- **Frontend & API**: Next.js (App Router) + TypeScript + Tailwind CSS
- **Database**: PostgreSQL (`pg`) con transazioni ACID
- **Pagamenti**: Stripe Checkout (Test Mode) + Webhook idempotente
- **Integrazioni bonus**: Bot Telegram API, Google Calendar OAuth 2.0 + `.ics`, Dashboard Tutor
- **Deploy**: Vercel + Postgres managed (Neon / Supabase)

---

## Architettura Anti Double-Booking & Robustezza

### 1. Prevenzione Double-Booking (2 livelli di difesa)
1. **Lock pessimistico a livello di riga (`SELECT ... FOR UPDATE`)**: in `POST /api/bookings`, la transazione PostgreSQL acquisisce un lock esclusivo sulla riga `slots`, verifica lo stato (`AVAILABLE` o rilascia eventuali hold scaduti), aggiorna lo stato a `HELD` (10 min) e crea la prenotazione prima del `COMMIT`.
2. **Vincolo hardware su PostgreSQL (Partial Unique Index)**:
   ```sql
   CREATE UNIQUE INDEX uq_bookings_active_slot
     ON bookings (slot_id)
     WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED');
   ```
   Anche in caso di race condition estrema, PostgreSQL impedisce fisicamente due prenotazioni attive sullo stesso slot (`23505` → HTTP `409 Conflict`).

### 2. Idempotenza Webhook Stripe
Ogni evento ricevuto su `POST /api/webhooks/stripe` viene registrato con:
```sql
INSERT INTO stripe_events (event_id, event_type)
VALUES ($1, $2)
ON CONFLICT (event_id) DO NOTHING
RETURNING event_id;
```
Eventuali invii duplicati restituiscono `200 OK { received: true, duplicate: true }` senza duplicare conferme, messaggi Telegram o eventi Google Calendar.

### 3. Gestione Errori
- **Carta rifiutata**: `payment_intent.payment_failed` rilascia immediatamente lo slot da `HELD` ad `AVAILABLE` con messaggio chiaro allo studente.
- **Slot già preso**: HTTP `409 Conflict` (`SLOT_ALREADY_TAKEN`) con refresh automatico della lista slot.
- **Zero segreti nel repo**: `.env*` bloccato in `.gitignore`, presenti solo placeholder in `.env.example`.

---

## Setup Locale

```bash
# 1. Installa dipendenze
npm install

# 2. Configura variabili d'ambiente
cp .env.example .env.local
# Compila DATABASE_URL (e opzionalmente STRIPE_*, TELEGRAM_*, GOOGLE_*)

# 3. Applica schema PostgreSQL e popola dati demo
npm run db:seed

# 4. Avvia in sviluppo
npm run dev
```

---

## Verifica Automatica (Test per i Giudici)

### Endpoint prenotazione per test concorrenza
- **URL**: `POST /api/bookings`
- **Body JSON**:
  ```json
  {
    "slotId": "<UUID_SLOT_DISPONIBILE>",
    "studentName": "Mario Rossi",
    "studentEmail": "mario.rossi@studenti.uniroma1.it"
  }
  ```
- **Risposta attesa su 20 richieste parallele**:
  - `1` risposta `201 Created`
  - `19` risposte `409 Conflict` (`{ "error": "SLOT_ALREADY_TAKEN", ... }`)

### Script di test inclusi
Con l'app avviata (`npm run dev` o contro l'URL di produzione via `TEST_BASE_URL`):

```bash
# Test 20 richieste parallele sullo stesso slot
npm run test:concurrency

# Test carta rifiutata, webhook Stripe duplicato (3x) e 409 su slot confermato
npm run test:robustness

# Contro URL deployato su Vercel:
TEST_BASE_URL=https://tuo-progetto.vercel.app npm run test:concurrency
```
