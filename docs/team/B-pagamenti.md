# B · Pagamenti e integrazioni

**Il tuo obiettivo:** lo studente paga con Stripe (modalità test), la prenotazione si conferma da sola,
la conferma e il promemoria arrivano via email e Telegram, e l'evento finisce su Google Calendar.

**Criteri che difendi:** core end-to-end (pagamento e conferma, 20 punti insieme ad A e C), Telegram (4),
Google Calendar (3), robustezza (carta rifiutata, webhook duplicato).

**I tuoi file:** `src/lib/stripe.ts`, `src/lib/notify.ts`, `src/app/api/bookings/`, `src/app/api/stripe/`,
`src/app/api/telegram/`, `src/lib/telegram.ts`, `src/lib/calendar.ts`.

**Già fatto nello scheletro (ma mai provato con Stripe vero, è il tuo primo compito):**
- creazione della Checkout Session in `POST /api/bookings`;
- webhook con verifica della firma e idempotenza (tabella `stripe_events`);
- annullamento che fa scadere la sessione e libera lo slot;
- `notify.ts` con una conferma che per ora fa solo `console.log`.

> Primo messaggio a Claude Code: **"Sono B. Leggi docs/team/B-pagamenti.md e facciamo il passo 1."**

---

## Passo 0 · Preparazione
Segui la preparazione in `docs/team/00-COMUNE.md`, poi `git checkout -b b/stripe`.

## Passo 1 · Account Stripe e chiavi (entro 11:00)
**Da fare a mano:**
1. Registrati su dashboard.stripe.com e attiva la **modalità test** (interruttore "Test mode").
2. In Developers → API keys copia la **Secret key** (`sk_test_...`) e mettila in `.env.local` come `STRIPE_SECRET_KEY`.
3. Installa e collega la Stripe CLI:
   ```bash
   brew install stripe/stripe-cli/stripe
   stripe login
   ```
4. In un secondo terminale lascia acceso:
   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook
   ```
   Copia il `whsec_...` che stampa in `.env.local` come `STRIPE_WEBHOOK_SECRET` e riavvia `npm run dev`.

## Passo 2 · Prova completa del pagamento (entro 11:30, serve al checkpoint)
Apri http://localhost:3000, scegli uno slot e prenota. Casi da provare uno per uno:

| Caso | Cosa fai | Cosa deve succedere |
|---|---|---|
| Pagamento riuscito | Carta `4242 4242 4242 4242`, data futura, CVC qualsiasi | Pagina "Prenotazione confermata"; lo slot sparisce dalla lista; nel terminale di `stripe listen` il webhook restituisce `200` |
| Carta rifiutata | Carta `4000 0000 0000 0002` | Stripe mostra l'errore e lascia riprovare; lo slot resta bloccato per questo studente |
| Annullamento | Su Stripe clicchi la freccia "indietro" | Pagina "Pagamento annullato"; lo slot torna subito nella lista |
| Webhook duplicato | `stripe events resend <evt_id>` (prendi l'id dal terminale di `stripe listen`) | Nei log dell'app compare `evento duplicato ignorato`; nessun doppio invio |
| Sessione scaduta | `stripe checkout sessions expire <cs_id>` su una prenotazione in sospeso | Lo slot torna disponibile |

**Se qualcosa non va, prompt per Claude:**
> Sto provando il flusso Stripe in locale con stripe listen. Il caso "<caso>" non si comporta come previsto: <cosa succede, con log dell'app e di stripe listen>. Trova la causa nei file src/app/api/bookings, src/app/api/stripe/webhook e src/lib/bookings.ts, spiegamela e proponi la correzione minima. src/lib/bookings.ts è di A: se va toccato, dimmelo e non modificarlo.

**Al checkpoint delle 11:30 mostri:** un pagamento di test che arriva al webhook e conferma la prenotazione.
Fai lo screenshot della dashboard Stripe con il pagamento e mettilo su Drive.

## Passo 3 · Stripe sulla versione online (appena A ha il link Vercel)
**Da fare a mano:**
1. Nella dashboard Stripe (Developers → Webhooks, o "Event destinations") aggiungi l'endpoint
   `https://<progetto>.vercel.app/api/stripe/webhook`. Usa l'URL di produzione, non quello di una preview.
2. Eventi da selezionare: `checkout.session.completed`, `checkout.session.expired`,
   `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.
3. Copia il **signing secret** dell'endpoint. È diverso da quello della CLI.
4. Passa ad A **in privato** `STRIPE_SECRET_KEY` e il nuovo `STRIPE_WEBHOOK_SECRET`: li mette su Vercel e fa Redeploy.

**Verifica:** un pagamento con la carta 4242 sulla versione online arriva a "Prenotazione confermata",
e nella dashboard Stripe il webhook risulta consegnato (200).

## Passo 4 · Email di conferma e promemoria (11:30–13:00)
**Da fare a mano:** crea un account su resend.com e copia la API key in `.env.local` come `RESEND_API_KEY`.
Senza un dominio verificato, Resend invia **solo all'email con cui ti sei registrato**:
per la demo usa quella come email dello studente.

**Prompt per Claude:**
> In src/lib/notify.ts implementa l'invio email con Resend tramite fetch a https://api.resend.com/emails, senza installare pacchetti. Mittente `onboarding@resend.dev`. Se manca RESEND_API_KEY, fai solo console.log.
> 1. `sendBookingConfirmation`: email allo studente con materia, tutor, data e ora in italiano (fuso Europe/Rome), prezzo; un'email anche al tutor ("Hai una nuova prenotazione").
> 2. `sendReminder` (A ha messo uno stub, sostituiscilo): "Promemoria: domani/oggi alle HH:MM hai lezione di X con Y".
> 3. Ogni invio ha un suo try/catch: un errore dell'email non deve mai far fallire il webhook.
> 4. Email in HTML semplice e pulito. Aggiungi le variabili mancanti a .env.example.

**Verifica:** una prenotazione in locale produce l'email nella tua casella.
**Commit:** `Email di conferma e promemoria via Resend`. Merge su main.

## Passo 5 · Bot Telegram (4 punti, 14:30–15:30)
**Da fare a mano:**
1. Su Telegram scrivi a @BotFather il comando `/newbot`, scegli nome e username, e copia il token.
2. In `.env.local` aggiungi:
   - `TELEGRAM_BOT_TOKEN=<token>`;
   - `TELEGRAM_BOT_USERNAME=<username senza @>`;
   - `TELEGRAM_WEBHOOK_SECRET=<stringa casuale>`.

**Prompt per Claude:**
> Implementa il bot Telegram per conferme e promemoria, senza nuovi pacchetti e senza modificare lo schema del database (users.telegram_chat_id esiste già):
> 1. src/lib/telegram.ts:
>    - `sendTelegram(chatId, text)` usa fetch a sendMessage con parse_mode HTML;
>    - `telegramLinkToken(bookingId)` restituisce `b<id>_<primi 10 caratteri dell'HMAC-SHA256 di id con TELEGRAM_WEBHOOK_SECRET>`;
>    - `verifyTelegramLinkToken(token)` restituisce il bookingId o null.
> 2. `GET /api/bookings/[id]/telegram-link` restituisce `{ url: "https://t.me/<TELEGRAM_BOT_USERNAME>?start=<token>" }`, oppure 404 se Telegram non è configurato.
> 3. `POST /api/telegram/webhook`:
>    - controlla che l'header `X-Telegram-Bot-Api-Secret-Token` sia uguale a TELEGRAM_WEBHOOK_SECRET, altrimenti 401;
>    - se il messaggio è `/start <token>` valido, salva il chat_id nell'utente studente di quella prenotazione e risponde subito con i dettagli della lezione;
>    - un `/start` senza token riceve un messaggio di benvenuto;
>    - risponde sempre 200 a Telegram.
> 4. In notify.ts, conferma e promemoria vanno anche su Telegram se l'utente ha telegram_chat_id.
> 5. Aggiungi le variabili a .env.example e le API nella tabella del README.

**Prova:** Telegram non raggiunge localhost, quindi prova sulla versione online.
1. Fai merge su main e chiedi ad A di aggiungere le 3 variabili su Vercel e fare Redeploy.
2. Registra il webhook, una volta sola:
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<progetto>.vercel.app/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
   curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"     # controlla che non ci siano errori
   ```
3. Di' a C che l'API `GET /api/bookings/:id/telegram-link` è pronta: aggiunge il pulsante "Ricevi conferme su Telegram"
   nella pagina di successo.

**Verifica:** prenoti, clicchi il pulsante, Telegram si apre, premi Avvia e ricevi la conferma con i dettagli.
Il promemoria arriva quando A lancia il cron. Fai gli screenshot per Drive.

## Passo 6 · Google Calendar (3 punti, 15:30–16:30). Decidi alle 15:30
**Strada veloce (circa 20 minuti, punti probabilmente parziali). Prompt per Claude:**
> Crea src/lib/calendar.ts con `googleCalendarUrl(details)`, che genera il link `https://calendar.google.com/calendar/render?action=TEMPLATE&text=...&dates=YYYYMMDDTHHmmssZ/YYYYMMDDTHHmmssZ&details=...`, e un endpoint `GET /api/bookings/[id]/ics` che restituisce un file .ics valido (text/calendar). Inserisci il link "Aggiungi a Google Calendar" nell'email di conferma e nel messaggio Telegram. Restituisci anche `calendarUrl` in GET /api/bookings/[id], così C può mostrare il pulsante.

**Strada completa (1–2 ore, vera sincronizzazione):** il tutor collega Google con OAuth e ogni prenotazione pagata crea
un evento nel suo calendario, con lo studente come invitato.
- Serve un progetto su Google Cloud: abilita la Calendar API, configura la schermata di consenso
  "External" in modalità Testing (aggiungi le vostre email come test user) e crea le credenziali OAuth "Web".
- Serve una colonna per il refresh token: **chiedila ad A**.
- Sceglila solo se alle 15:30 Telegram funziona già online.

## Passo 7 · Caso limite: rimborso (solo se avanza tempo)
**Prompt per Claude:**
> Nel webhook, per checkout.session.completed: se dopo la transazione la prenotazione non risulta `paid` (perché era già expired o cancelled), rimborsa con stripe.refunds.create({ payment_intent }), con idempotencyKey `refund-<bookingId>`, e scrivi un log. Non modificare src/lib/bookings.ts.

---

## Quando hai finito
- [ ] I 5 casi del passo 2 provati in locale (screenshot su Drive)
- [ ] Stripe funzionante sulla versione online, webhook in produzione consegnato
- [ ] Email di conferma e promemoria
- [ ] Telegram: collegamento dalla pagina di successo, conferma e promemoria
- [ ] Google Calendar (link oppure OAuth)
- [ ] Nessuna chiave nel repo: `git grep -nE "sk_(test|live)_|whsec_"` non trova nulla

**Nella demo del pitch fai tu la parte pagamento e Telegram:** tieni il telefono con Telegram aperto e la carta 4242 a portata di mano.

**Al Q&A ("cosa hai fatto tu?"):** "Ho integrato Stripe Checkout: lo slot resta bloccato durante il pagamento,
il webhook verifica la firma ed è idempotente, quindi un evento duplicato viene ignorato. Carta rifiutata,
annullamento e sessione scaduta liberano lo slot. Ho costruito il bot Telegram per conferme e promemoria e l'integrazione
con Google Calendar."
