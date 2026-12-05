# B · Conferma automatica, email, Telegram, Google Calendar (JESAP Tutoring)

Complemento di `B-pagamenti.md`: copre i suoi passi 4 (email), 5 (Telegram) e 6 (Calendar) con codice già pronto.
I passi Stripe (chiavi, prove con le carte, webhook online) restano come sono in `B-pagamenti.md`.

**Già pronto (nello zip) e testato** su Postgres vero con `db/schema.sql` e `src/lib/bookings.ts` dello scheletro,
senza pacchetti nuovi (solo `fetch` e `node:crypto`):

| File | Stato | Cosa fa |
|---|---|---|
| `src/lib/notify.ts` | **sostituisce** quello dello scheletro | `safeNotify(details)`: email a studente e tutor, evento Calendar con invito, Telegram se la chat è collegata. `sendReminder(details)` per il cron di A. `linkTelegramAndConfirm()` per il bot. Nessun errore risale mai. |
| `src/lib/telegram.ts` | nuovo | invio messaggi, token `b<id>_<firma HMAC>`, verifica dell'header del webhook |
| `src/lib/calendar.ts` | nuovo | link "Aggiungi a Google Calendar" + evento automatico con invito (id fisso: niente doppioni) |
| `src/app/api/telegram/webhook/route.ts` | nuovo | `POST /api/telegram/webhook`: `/start <token>` salva `users.telegram_chat_id` e conferma |
| `src/app/api/bookings/[id]/telegram-link/route.ts` | nuovo | `GET /api/bookings/:id/telegram-link?session_id=…` → `{ url }` oppure 404 |
| `src/app/api/bookings/[id]/route.ts` | modificato | aggiunge `calendarUrl` quando la prenotazione è `paid` |
| `src/app/api/bookings/route.ts` | modificato (1 riga) | `success_url` con `&session_id={CHECKOUT_SESSION_ID}` |

Il webhook Stripe e il mock mode chiamano già `safeNotify(details)`: **non vanno toccati**.
Lo schema non cambia: `users.telegram_chat_id` esiste già. Ogni canale si spegne da solo se manca la sua variabile.

**Variabili (vuote in `.env.example`, valori veri solo su Vercel tramite A):**
```
RESEND_API_KEY=
EMAIL_FROM=
TELEGRAM_BOT_TOKEN=
TELEGRAM_BOT_USERNAME=
TELEGRAM_WEBHOOK_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_CALENDAR_ID=
GOOGLE_SERVICE_ACCOUNT_JSON=
```

---

## Passo 1 · Mettere il codice nella repo (15 minuti)
```bash
git checkout main && git pull
git checkout -b b/notifiche
unzip -o ~/Downloads/B-notifiche-JESAP.zip -d .      # sovrascrive notify.ts e le 2 route di bookings: è voluto
```
Aggiungi le righe qui sopra a `.env.example`, poi:
```bash
grep -rn 'from "@/lib/notify"' src     # chi importa da notify: devono servire solo safeNotify, sendReminder, calendarUrlFor, linkTelegramAndConfirm
npm run lint && npm run typecheck
```
**Se lint o typecheck danno errori, prompt per Claude:**
> Sono B. Ho aggiunto i file del mio zip (notify.ts, telegram.ts, calendar.ts, le route telegram e bookings). `npm run lint` / `npm run typecheck` danno questi errori: <incolla>. Correggili con la modifica minima, senza cambiare la logica né i file di A (src/lib/bookings.ts, src/lib/db.ts).

**Verifica in locale (mock mode):** prenota uno slot. Nel terminale di `npm run dev` compaiono le righe
`[notify] conferma #N · email studente: disabled`, `… google calendar: disabled`. Poi:
`curl localhost:3000/api/bookings/<N>` deve contenere `calendarUrl`. Aprilo: Google Calendar si apre con la lezione all'ora giusta.

**Commit e merge su main:** `Notifiche: email, Telegram e Google Calendar dopo il pagamento`.
**Messaggio nel gruppo:**
> merge B su main, fate pull.
> C: nella pagina /booking/success chiama `GET /api/bookings/<id>/telegram-link?session_id=<session_id preso dall'URL della pagina>` (con Stripe il session_id è obbligatorio, in mock mode non c'è e va bene lo stesso). 200 → pulsante "Ricevi conferma e promemoria su Telegram"; 404 → nascondilo. `calendarUrl` è in GET /api/bookings/<id> → pulsante "Aggiungi a Google Calendar".
> A: il cron può chiamare `sendReminder(await getBookingDetails(pool, id))`. Non lancia mai. Nel README aggiungi `POST /api/telegram/webhook` e `GET /api/bookings/:id/telegram-link`. Ti passo in privato le variabili per Vercel.

## Passo 2 · Email con Resend (10 minuti)
1. Account su resend.com → API Keys → crea la chiave.
2. In `.env.local` `RESEND_API_KEY=…` e riavvia. Passala **in privato** ad A per Vercel.
3. Senza dominio verificato Resend consegna **solo all'email del tuo account**: per la demo prenota con quella.

**Verifica:** prenota in locale con la tua email: arriva "Prenotazione confermata: …" con il pulsante del calendario
e il link "Collega il bot". L'email al tutor fallisce (dominio non verificato): nei log compare un errore,
ma la prenotazione resta confermata. È voluto.

## Passo 3 · Bot Telegram (15 minuti, si prova solo online)
1. @BotFather → `/newbot` → nome "JESAP Tutoring" → username che finisce con `bot` (es. `JesapTutoringBot`). Copia il token.
   Facoltativo: `/setuserpic` con il logo di C e `/setdescription` ("Conferme e promemoria delle tue lezioni").
2. `openssl rand -hex 24` → è il `TELEGRAM_WEBHOOK_SECRET`.
3. **In privato** ad A: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (senza @), `TELEGRAM_WEBHOOK_SECRET` → Vercel → Redeploy.
4. Registra il webhook sull'URL di **produzione**, dal tuo terminale, senza salvarlo in nessun file:
   ```bash
   curl -s "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -d "url=https://<progetto>.vercel.app/api/telegram/webhook" \
     -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
     -d 'allowed_updates=["message"]' -d "drop_pending_updates=true"
   curl -s "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"     # nessun last_error_message
   ```

**Verifica online:**
- scrivi "ciao" al bot → risponde il benvenuto di JESAP Tutoring (se tace: `getWebhookInfo`; 401 = segreto diverso tra Vercel e setWebhook);
- prenota e paga con la carta 4242 → nella pagina di successo il pulsante Telegram (oppure il link "Collega il bot" nell'email) →
  **Avvia** → "✅ Prenotazione confermata!" con il pulsante del calendario;
- prenota una seconda volta con la stessa email: la conferma su Telegram arriva **da sola**, senza premere nulla;
- un link con l'ultima lettera cambiata → "Questo link non è valido".

**Screenshot** su Drive. Diario: `hh:mm · B · bot Telegram online, conferma e collegamento automatico · screenshot`.

## Passo 4 · Promemoria (quando il cron di A è su main)
Crea da `/tutor` uno slot che inizia tra 2 ore, prenotalo e collega Telegram, poi:
```bash
curl -H "Authorization: Bearer <CRON_SECRET>" https://<progetto>.vercel.app/api/cron/reminders   # {"sent":1}
```
Arrivano "⏰ Promemoria lezione" su Telegram e l'email "Promemoria: oggi alle HH:MM…". Se il tutor ha collegato Telegram, lo riceve anche lui.
Rilanciato risponde `{"sent":0}`: niente doppioni. `CRON_SECRET` lo tiene A.

## Passo 5 · Google Calendar con invito allo studente (dalle 14:30, circa 20 minuti)
L'evento viene creato da un **Gmail del team** e arriva come invito a studente e tutor (anche con email non Gmail).
1. console.cloud.google.com → nuovo progetto "JESAP Tutoring" → API e servizi → Libreria → **Google Calendar API** → Abilita.
2. Schermata di consenso OAuth (Google Auth Platform) → Esterno → in **Utenti di test** aggiungi il Gmail del team.
3. Credenziali → Crea ID client OAuth → **Applicazione web** → URI di reindirizzamento: `https://developers.google.com/oauthplayground`.
4. https://developers.google.com/oauthplayground → ⚙️ → **Use your own OAuth credentials** → incolla ID e segreto →
   scope `https://www.googleapis.com/auth/calendar.events` → **Authorize APIs** con il Gmail del team (avviso "app non verificata" → Continua)
   → **Exchange authorization code for tokens** → copia il **Refresh token**.
5. **In privato** ad A: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` → Vercel → Redeploy.

**Verifica:** prenota online. Nei log di Vercel compare `google calendar: created`, l'evento è nel calendario del team
e allo studente arriva l'invito di Google. Dalla dashboard Stripe rimanda l'evento del webhook (**Resend**): nei log compare
`evento duplicato ignorato` e non c'è un secondo evento. Screenshot per la robustezza.
**Se si blocca:** `invalid_grant` = rifai il punto 4; 403 "has not been used" = API non abilitata.
**Piano B alle 15:30:** il pulsante "Aggiungi a Google Calendar" funziona già senza configurazione.

## Passo 6 · Controllo finale (dopo il feature freeze delle 16:30)
```bash
git grep -nE "sk_(test|live)_|whsec_|re_[A-Za-z0-9]{20}|GOCSPX-|1//0|[0-9]{8,10}:[A-Za-z0-9_-]{35}"   # nessun risultato
```
Casi gestiti, da citare al Q&A:
- **webhook Stripe duplicato:** il webhook lo scarta (`stripe_events`), `confirmBooking` restituisce null se la prenotazione è già pagata, l'evento Calendar ha un id fisso;
- **link Telegram rubato o inventato:** il token ha una firma HMAC, e con Stripe il link si ottiene solo con il `session_id` di chi ha pagato;
- **chiamate false al webhook Telegram:** 401 senza l'header segreto;
- **email, Telegram o Google giù:** errore nei log, gli altri canali partono, la prenotazione resta confermata;
- **orari** sempre in `Europe/Rome`, anche se Vercel gira in UTC.

## Demo nel pitch (pagamento e Telegram, circa 60 secondi)
1. Pagamento con la carta 4242 su uno slot "tra 2 ore".
2. Pulsante Telegram → **Avvia** → conferma sul telefono.
3. Scheda Gmail: l'email di conferma e l'invito di Calendar.
4. curl del cron → arriva il promemoria.

**Al Q&A ("cosa hai fatto tu?"):** "Ho integrato Stripe e tutto quello che succede dopo il pagamento. Il webhook verifica
la firma ed è idempotente. Quando la prenotazione diventa pagata partono in parallelo l'email allo studente e al tutor,
l'invito su Google Calendar e la conferma Telegram. Ogni canale è isolato: se uno è giù la prenotazione resta valida.
Telegram si collega con un link firmato, che con Stripe si ottiene solo con la sessione di chi ha pagato. Dalla seconda
prenotazione la conferma arriva da sola, e 24 ore prima arriva il promemoria."
