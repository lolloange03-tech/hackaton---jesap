# 00 · Regole comuni (leggetelo tutti e tre)

## Decisione delle 14:00: il prodotto è PeerStudy (l'app di Francesco)
Su `main` c'è ora PeerStudy: l'app di Francesco unita allo storico del team. Lo scheletro iniziale resta solo nella storia git.
Le vecchie guide A/B/C (`docs/team/A-*.md` ecc.) sono state tolte perché indicavano file che non esistono più.
Con Claude Code: aprite la repo e descrivete il vostro compito; [CLAUDE.md](../../CLAUDE.md) gli spiega la struttura.

## Preparazione
```bash
git checkout main && git pull
npm install
cp .env.example .env.local     # DATABASE_URL=postgresql://postgres:postgres@localhost:5432/peer_tutoring
docker compose up -d           # Postgres locale (database peer_tutoring)
npx tsx --env-file=.env.local db/seed.ts   # applica lo schema e crea tutor e slot demo
npm run dev
```
Con `STRIPE_SECRET_KEY` vuota l'app usa il **simulatore di pagamento** integrato.

## Chi fa cosa (dalle 14:30)
| Ruolo | Compito |
|---|---|
| A | Merge su `main`, deploy, database Neon, variabili su Vercel, test online, promemoria via cron, pitch |
| B | Provare con le chiavi **vere**: Stripe (carta ok/rifiutata, webhook), bot Telegram, Google Calendar. Passa le chiavi ad A **in privato** |
| C (Francesco) | Rifinitura UX e design, landing, test di usabilità cronometrato, screenshot per il pitch |

## Git
```bash
git checkout main && git pull
git checkout -b b/stripe-webhook       # lettera/attività
# ... lavoro, commit piccoli ...
npm run lint && npm run typecheck
git push -u origin b/stripe-webhook
```
Su GitHub aprite una pull request verso `main` e avvisate A nel gruppo.

**IMPORTANTE: il merge su `main` lo fa solo A, con il pulsante "Create a merge commit"** (non "Squash", non "Rebase").
Vercel (piano gratuito) pubblica solo i commit del proprietario del progetto: un commit di B o C che arriva su `main`
viene bloccato ("Deployment was blocked") e la versione online non si aggiorna. Con "Create a merge commit" fatto da A
il commit finale è di A e il deploy parte. Per lo stesso motivo **non fate `git push` direttamente su `main`**.
Scrivete nel gruppo "merge X su main, fate pull". Fate `git pull origin main` almeno ogni ora.

**Segreti:** mai in git e mai nel gruppo. Le chiavi si passano solo in privato, a chi le deve mettere su Vercel.
Prima del push: `git grep -nE "sk_(test|live)_|whsec_"` non deve restituire nulla.

**Rete dell'evento:** la Wi-Fi blocca la porta 5432 (Postgres). In locale usate Docker; lo schema sul database
online lo aggiorna A passando da HTTPS (driver Neon). Controllo rapido dell'app online: `https://hackaton-jesap.vercel.app/api/health`.

**Attenzione:** le preview di Vercel (gli URL dei branch) sono protette da login,
quindi Stripe e Telegram non le raggiungono. I webhook si provano solo sull'URL di produzione.

## Cartella Drive condivisa
- **Diario di bordo** (Google Doc). Una riga per ogni cosa fatta: `ora · chi · cosa · link o prova`.
  Annotate anche le decisioni prese e il perché. I giudici valutano il coordinamento (10 punti) anche da qui.
- **Interviste e contatti** (Google Sheet), con le colonne: data · studente/tutor · università e corso ·
  come cerca ripetizioni oggi · quanto pagherebbe · farebbe il tutor? · contatto (solo con il permesso).
  Aggiungete un secondo foglio **Task** con attività, responsabile e stato.
- **Screenshot**: app, messaggi Telegram, conversazioni con potenziali utenti.
- **Pitch**: Google Slides, lo inizia A alle 16:00.

Testo iniziale del diario:
```
DIARIO DI BORDO, Team <nome>, Hackathon JESAP 5/12/2026
Ruoli: A = <nome> (backend/infra/pitch) · B = <nome> (pagamenti/integrazioni) · C = <nome> (frontend/UX/brand)
Link: repo <...> · app <...> · Drive <...>

10:45 · tutti · Kickoff, divisione ruoli, scheletro repo pronto · <link commit>
```

## Momenti di allineamento (1 minuto a testa: fatto / prossimo / blocchi)
| Ora | Cosa |
|---|---|
| 11:15 | Pronti per il checkpoint. Nome del prodotto deciso. |
| 11:30 | **Checkpoint mentor**: A mostra il link online, B un pagamento di test, C il design |
| 13:15 | Merge di tutto su main prima della pausa: la versione online deve funzionare |
| 13:30–14:30 | Pausa: ognuno fa 2–3 interviste a studenti e le scrive nel foglio |
| 15:30 | Decisione sui bonus rimasti (Calendar: link o OAuth?) |
| 16:30 | **Feature freeze**: solo correzioni. Test di usabilità (C), pitch (A) |
| 17:00 | Prova del pitch tutti insieme, con le domande "cosa hai fatto tu?" |

## Il punteggio (100 punti), per sapere dove conviene spendere tempo
| Criterio | Punti | Chi se ne occupa |
|---|---|---|
| Core end-to-end | 20 | A, B, C |
| No double-booking (20 richieste parallele) | 10 | A |
| Bonus: Telegram 4, Calendar 3, dashboard 3 | 10 | B, C |
| Robustezza (errori, segreti, README) | 5 | A, B |
| Prodotto e UX (test cronometrato) | 15 | C |
| Brand e go-to-market | 10 | C (landing), A (piano) |
| Pitch e business case | 15 | A, tutti |
| Coordinamento | 10 | tutti |
