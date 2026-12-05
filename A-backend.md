# A · Backend, infrastruttura, concorrenza, pitch

**Il tuo obiettivo:** l'app è online, regge 20 prenotazioni simultanee sullo stesso slot,
manda i promemoria da sola e non perde dati. Dalle 16:00 il pitch è tuo.

**Criteri che difendi:** core end-to-end (DB/API, 20 punti insieme a B e C), no double-booking (10),
robustezza (5), pitch (15, guidato da te).

**I tuoi file:** `db/`, `scripts/`, `src/lib/db.ts`, `src/lib/bookings.ts`, `src/app/api/slots/`,
`src/app/api/tutor/`, `src/app/api/cron/`, `README.md`.

**Già fatto nello scheletro:** schema del database, API degli slot e delle prenotazioni, blocco atomico
in `holdSlot()`, script di test di carico (in locale passa: `{ '201': 1, '409': 19 }`).

> Primo messaggio a Claude Code: **"Sono A. Leggi docs/team/A-backend.md e facciamo il passo 1."**

---

## Passo 1 · Repo su GitHub (entro 10 minuti)
**Da fare a mano:**
1. Su github.com crea una repo **privata e vuota** (senza README, senza .gitignore).
2. In Settings → Collaborators aggiungi B e C.
3. Nel terminale, nella cartella del progetto:
   ```bash
   git commit -m "Scheletro: schema DB, API prenotazioni con hold atomico, Stripe Checkout, load test"
   git branch -M main
   git remote add origin https://github.com/<utente>/<repo>.git
   git push -u origin main
   ```
4. Manda il link della repo nel gruppo e scrivi la prima riga del diario di bordo.

**Verifica:** B e C riescono a fare `git clone` e partono con la preparazione descritta in `00-COMUNE.md`.

## Passo 2 · Database online su Neon (entro 11:00)
**Da fare a mano:**
1. Su neon.tech crea un progetto, regione **Frankfurt (eu-central-1)**.
2. Copia la connection string **pooled**: l'host contiene `-pooler`, e alla fine c'è `?sslmode=require`.
   Il pooler serve perché sotto carico Vercel apre molte funzioni in parallelo, e ognuna apre la sua connessione.
3. Lancia:
   ```bash
   DATABASE_URL="<connection string neon>" npm run db:migrate
   DATABASE_URL="<connection string neon>" npm run db:seed
   ```
   Se la scrivi sulla stessa riga del comando, questa variabile ha la precedenza su `.env.local`.

**Verifica:** nel SQL editor di Neon, `SELECT count(*) FROM slots;` restituisce 18.

## Passo 3 · Deploy su Vercel (entro 11:20, serve al checkpoint)
**Da fare a mano:**
1. Su vercel.com: Add New → Project → importa la repo GitHub. Framework: Next.js, impostazioni di default.
2. Environment Variables:
   - `DATABASE_URL`: la connection string pooled di Neon;
   - `APP_URL`: lasciala vuota per ora;
   - `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET`: vuote per ora, così l'app è in mock mode. Le aggiungi quando B te le passa.
3. Deploy. Copia l'URL di produzione (`https://<progetto>.vercel.app`), mettilo in `APP_URL` e fai Redeploy.
   **Ogni volta che cambi una variabile d'ambiente serve un Redeploy.**

**Verifica:** sull'URL online vedi gli slot demo e una prenotazione in mock mode arriva a "Prenotazione confermata".
Manda il link nel gruppo.

## Passo 4 · Test di carico sulla versione online (entro 11:30)
```bash
BASE_URL=https://<progetto>.vercel.app npm run test:load
BASE_URL=https://<progetto>.vercel.app N=50 npm run test:load
```
**Verifica:** `✅ PASS` in entrambi. Fai uno screenshot e mettilo nella cartella Drive: è una prova da mostrare nel pitch.

**Se fallisce** con errori 500 e non con 409, è quasi sempre un problema di connessioni.
**Prompt per Claude:**
> Il load test sulla versione Vercel dà errori 500. Leggi i log che ti incollo, verifica che DATABASE_URL usi il pooler di Neon e, se serve, riduci `max` del Pool in src/lib/db.ts. Non toccare la logica di holdSlot.

**Al checkpoint delle 11:30 mostri:** il link online e il test di carico superato.

## Passo 5 · Promemoria automatici (requisito obbligatorio, 11:30–13:00)
La traccia dice "conferma e promemoria arrivano in automatico". Tu crei il meccanismo, B scrive il testo e lo invia.

**Prompt per Claude:**
> Implementa i promemoria automatici, rispettando CLAUDE.md:
> 1. In db/schema.sql aggiungi alla tabella slots `reminder_sent_at TIMESTAMPTZ` con `ALTER TABLE slots ADD COLUMN IF NOT EXISTS`, così il file resta idempotente.
> 2. In src/lib/notify.ts aggiungi SOLO uno stub `export async function sendReminder(d: BookingDetails): Promise<void>` che fa console.log. Lo implementerà B; il file è suo, quindi non toccare altro.
> 3. Crea src/app/api/cron/reminders/route.ts con un GET protetto: se l'header `Authorization` non è `Bearer ${process.env.CRON_SECRET}`, risponde 401.
> 4. Il GET deve reclamare gli slot in modo atomico, così non si inviano mai due promemoria: `UPDATE slots SET reminder_sent_at = now() WHERE status = 'booked' AND reminder_sent_at IS NULL AND start_at BETWEEN now() AND now() + interval '24 hours' RETURNING id`. Poi, per ogni slot, trova la prenotazione `paid`, recupera i dettagli con getBookingDetails e chiama sendReminder. Usa try/catch per ogni invio, così un errore non blocca gli altri. Risponde `{ sent: n }`.
> 5. Aggiungi `CRON_SECRET=` a .env.example e una riga nel README nella tabella delle API.
> 6. Lancia npm run lint e npm run typecheck.

**Verifica in locale:**
```bash
npm run db:migrate
# metti CRON_SECRET=prova in .env.local e riavvia npm run dev
# crea dalla pagina /tutor uno slot che inizia tra 2 ore, poi prenotalo (mock mode = pagato subito)
curl -H "Authorization: Bearer prova" localhost:3000/api/cron/reminders   # -> {"sent":1}
curl -H "Authorization: Bearer prova" localhost:3000/api/cron/reminders   # -> {"sent":0}  (niente doppioni)
```
**Commit:** `Promemoria automatici: endpoint cron con claim atomico`. Avvisa B: "sendReminder è su main, è tuo".

**Online:**
1. Esegui `DATABASE_URL="<neon>" npm run db:migrate`.
2. Aggiungi `CRON_SECRET` su Vercel con un valore lungo e casuale (`openssl rand -hex 24`), poi Redeploy.
3. Su cron-job.org crea un job ogni 5 minuti che chiama `https://<progetto>.vercel.app/api/cron/reminders`
   con l'header `Authorization: Bearer <CRON_SECRET>`. I cron di Vercel nel piano gratuito girano solo una volta al giorno.
   Per la demo dal vivo puoi anche lanciare il curl a mano.

## Passo 6 · Chiavi Stripe su Vercel (quando B te le passa, in privato)
Aggiungi `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` su Vercel e fai Redeploy.
Da quel momento la versione online non è più in mock mode.
**Verifica con B:** un pagamento con la carta 4242 sulla versione online arriva a "Prenotazione confermata".

## Passo 7 · API per eliminare uno slot (solo se C te la chiede per la dashboard)
**Prompt per Claude:**
> Aggiungi `DELETE /api/slots/[id]?email=<email tutor>`: elimina lo slot solo se appartiene a quel tutor ed è `available` (o `held` con hold scaduto). Altrimenti restituisce 409 con un messaggio chiaro, per esempio "Non puoi eliminare uno slot già prenotato". Usa una sola query `DELETE ... WHERE ... RETURNING id`. Prima elimina le eventuali prenotazioni `expired`/`cancelled`/`failed` di quello slot, perché c'è una foreign key. Aggiorna la tabella delle API nel README.

## Passo 8 · Controllo robustezza sulla versione online (14:30–15:30)
**Prompt per Claude:**
> Prepara uno script scripts/smoke-test.mjs che, dato BASE_URL, verifichi le risposte dell'API: slot inesistente → 404, email non valida → 400, JSON rotto → 400, slot nel passato → 400, secondo tentativo di prenotare lo stesso slot → 409, dashboard con email sconosciuta → 404. Stampa ✅/❌ per ogni caso ed esce con codice 1 se qualcosa fallisce. Aggiungi lo script `test:smoke` al package.json.

Poi:
```bash
BASE_URL=https://<progetto>.vercel.app npm run test:smoke
git grep -nE "sk_(test|live)_|whsec_"     # nessun risultato
```
Controlla anche che il README sia aggiornato: avvio, variabili d'ambiente, API, test, deploy.

## Passo 9 · Pitch (dalle 16:00) · 5 minuti con demo dal vivo
Usa le interviste del foglio condiviso e chiedi a C gli screenshot.

**Prompt per Claude** (anche su claude.ai):
> Aiutami a scrivere un pitch di 5 minuti per una piattaforma di tutoring peer-to-peer tra studenti universitari, con demo dal vivo. Struttura: problema (con dati dalle nostre interviste: <incolla>), soluzione in una frase, demo (il tutor crea uno slot, lo studente prenota e paga, arriva la conferma Telegram), target, differenziazione rispetto ai concorrenti (<incolla l'analisi>), monetizzazione (commissione del X% sugli slot, giustifica la percentuale), piano per i primi 50 tutor e 200 studenti, slide tecnica sul blocco anti doppia prenotazione, team. Per ogni slide: titolo, 3 punti, cosa dire a voce. Poi prepara 8 domande probabili dei giudici con le risposte.

**Divisione del pitch:** tu apri e chiudi; B fa la demo del pagamento e di Telegram; C mostra la landing e la dashboard.
Alle 17:00 provate tutto con il cronometro.

---

## Quando hai finito
- [ ] App online, link nel gruppo e nel README
- [ ] `test:load` superato online, con screenshot su Drive
- [ ] Promemoria automatici attivi (job su cron-job.org) e provati
- [ ] Stripe attivo sulla versione online e verificato con B
- [ ] Smoke test superato, nessun segreto nel repo, README completo
- [ ] Slide del pitch pronte e provate

**Al Q&A ("cosa hai fatto tu?"):** "Ho progettato il database e il blocco atomico che garantisce
una sola prenotazione per slot anche con 20 richieste simultanee: è un `UPDATE` condizionale che sfrutta
il lock di riga di Postgres, con un indice unico come seconda protezione. Ho fatto il deploy su Vercel e Neon,
i promemoria automatici e i test di carico, e ho coordinato il pitch."
