# C · Frontend, UX, landing page e dashboard tutor

**Il tuo obiettivo:** uno studente che non ha mai visto l'app trova uno slot, prenota e paga in meno di un minuto
senza chiedere niente. Il prodotto ha un nome, un aspetto curato e una landing page che si spiega da sola.

**Criteri che difendi:** prodotto e UX (15 punti, test cronometrato dei giudici), dashboard tutor (3),
brand e landing (10, insieme ad A), core end-to-end (20, la parte visibile).

**I tuoi file:** `src/app/page.tsx`, `src/app/prenota/`, `src/app/tutor/`, `src/app/booking/`, `src/components/`,
`src/app/globals.css`, `src/app/layout.tsx`, `public/`.

**Già fatto nello scheletro:** pagine minime ma funzionanti che usano già le API (lista slot e prenotazione su `/`,
area tutor su `/tutor`, `/booking/success`, `/booking/cancel`). Manca tutto il design.

**Lavori sempre in mock mode** (senza chiavi Stripe): il pagamento viene simulato e vai dritto alla pagina di successo.
Le API sono descritte nel README, nella tabella delle API. Gli errori arrivano già in italiano nel campo `message`:
mostrali così come sono.

> Primo messaggio a Claude Code: **"Sono C. Leggi docs/team/C-frontend.md e facciamo il passo 1."**

---

## Passo 0 · Preparazione
Segui la preparazione in `docs/team/00-COMUNE.md`, poi `git checkout -b c/design`.
Apri http://localhost:3000 e prova a prenotare: così vedi da dove parti.

## Passo 1 · Nome e identità visiva (entro 11:15)
Il nome si decide **con il team** all'allineamento delle 11:15. Tu porti 3 proposte.

**Prompt per Claude:**
> Proponi 6 nomi per una piattaforma di ripetizioni tra studenti universitari ("pensata dagli studenti, per gli studenti"): brevi, facili da pronunciare in italiano, con un dominio .it o .app plausibile. Per ciascuno: una value proposition in una frase e il tono di voce. Poi, per i 3 migliori, proponi una palette (primario, secondario, neutri, colori di successo ed errore, con contrasto accessibile) e un font Google.

Dopo la scelta, **prompt per Claude:**
> Il prodotto si chiama "<NOME>", la palette è <...> e il font è <...>. Applica l'identità: in src/app/globals.css definisci i colori come variabili del tema di Tailwind v4 (`@theme`), in src/app/layout.tsx imposta il font con next/font/google e aggiorna title e description. Crea un logo testuale semplice come componente src/components/Logo.tsx. Leggi prima la guida di Next.js in node_modules/next/dist/docs se serve. Non toccare le API.

## Passo 2 · Il flusso di prenotazione (la priorità, entro 13:15)
Questo è il percorso del test cronometrato: **home → scelta dello slot → nome ed email → Stripe → conferma**.
La lista slot si sposta su `/prenota`, perché `/` diventerà la landing. Le pagine `/booking/success` e `/booking/cancel`
**non devono cambiare indirizzo**, perché Stripe le usa.

**Prompt per Claude:**
> Ridisegna il flusso di prenotazione usando l'identità in globals.css, con attenzione al mobile:
> 1. Sposta la lista slot da src/app/page.tsx a src/app/prenota/page.tsx. Per ora page.tsx può fare un semplice link a /prenota: la landing la faremo dopo.
> 2. In /prenota: in alto un filtro per materia (chip cliccabili con le materie presenti, più una ricerca testuale), slot raggruppati per giorno ("Oggi", "Domani", "lun 8 dic"). Ogni scheda mostra materia, tutor con un avatar a iniziali, orario e durata, prezzo, e un pulsante "Prenota" ben visibile.
> 3. Cliccando "Prenota" si apre un pannello o una modale con il riepilogo dello slot, nome ed email e un pulsante "Paga X € e conferma". Il pulsante è disabilitato durante l'invio e mostra "Ti stiamo portando al pagamento…".
> 4. Errori: mostra il `message` dell'API vicino al pulsante. Con 409 (SLOT_TAKEN), chiudi il pannello, ricarica la lista e mostra un avviso "Qualcuno ti ha preceduto, scegli un altro orario". Errore di rete: "Connessione assente, riprova".
> 5. Stati: scheletri di caricamento al posto di "Caricamento…", e una lista vuota con un messaggio amichevole.
> 6. Pagine /booking/success e /booking/cancel con lo stesso stile: riepilogo chiaro, cosa succede ora ("riceverai un promemoria") e un pulsante per tornare agli slot.
> Usa le API come descritte nel README senza cambiarle. Componenti in src/components. Alla fine lancia npm run lint e npm run typecheck.

**Verifica:**
- fai tutto il flusso dal telefono, oppure dal browser con la vista mobile (DevTools);
- apri lo stesso slot in due schede e prenota prima nell'una e poi nell'altra: la seconda deve mostrare l'avviso.

**Al checkpoint delle 11:30 mostri** quello che hai, anche se non è finito.
**Commit e merge su main entro le 13:15:** `Nuovo flusso di prenotazione: filtri, slot per giorno, errori chiari`.
Avvisa il gruppo che la lista è su `/prenota`.

## Passo 3 · Landing page (14:30–15:30)
**Prompt per Claude:**
> Crea la landing in src/app/page.tsx per "<NOME>" con la value proposition "<frase scelta>". Sezioni:
> - hero con titolo, sottotitolo e due pulsanti: "Trova un tutor" (/prenota) e "Diventa tutor" (/tutor);
> - "Come funziona" in 3 passi: scegli, prenota e paga, ricevi conferma e promemoria;
> - "Perché noi": tutor studenti che hanno appena superato l'esame, prezzi da studenti, pagamento sicuro, nessuna doppia prenotazione;
> - sezione per i tutor: guadagna con le materie che conosci, decidi tu orari e prezzi;
> - FAQ (5 domande);
> - footer.
> Mobile-first, stile coerente con globals.css, nessuna immagine esterna. Aggiorna i metadata (title, description, Open Graph).

**Verifica:** fai vedere la landing a qualcuno per 5 secondi e chiedigli "cosa fa questo sito?". Se non lo sa dire, il titolo va cambiato.

## Passo 4 · Pulsanti Telegram e Calendar nella pagina di successo (quando B te lo dice)
**Prompt per Claude:**
> Nella pagina /booking/success, quando la prenotazione è `paid`, chiama `GET /api/bookings/<id>/telegram-link`. Se risponde 200, mostra il pulsante "Ricevi conferma e promemoria su Telegram" (apre l'url in una nuova scheda); se risponde 404, nascondilo. Se GET /api/bookings/<id> restituisce `calendarUrl`, mostra anche "Aggiungi a Google Calendar".

## Passo 5 · Dashboard tutor (3 punti, 15:30–16:30)
**Prompt per Claude:**
> Ridisegna src/app/tutor/page.tsx come dashboard del tutor, usando GET /api/tutor/dashboard?email=:
> 1. Accesso: il tutor inserisce l'email (salvala in localStorage, così al ritorno non deve reinserirla). Con 404 mostra "Non hai ancora pubblicato slot: crea il primo qui sotto".
> 2. In alto 3 schede: slot pubblicati, slot prenotati, incassi in €.
> 3. "Prossime lezioni": gli slot prenotati con studente, data e ora.
> 4. "I tuoi slot": tabella o elenco con un badge di stato colorato (Libero / In pagamento / Prenotato).
> 5. Modulo "Pubblica uno slot" più comodo: materia con suggerimenti, data e ora, durata in chip (30/60/90/120 minuti), prezzo in €. Dopo la pubblicazione aggiorna la dashboard e mostra un messaggio di conferma.
> Non cambiare le API. Se serve eliminare uno slot, dimmelo e lo chiedo ad A (DELETE /api/slots/:id).

**Verifica:** crei uno slot da /tutor, lo prenoti da /prenota in un'altra scheda e torni su /tutor: incasso e prossime lezioni sono aggiornati.

## Passo 6 · Rifinitura e test di usabilità (16:30, dopo il feature freeze)
1. **Test cronometrato:** prendi una persona che non ha mai visto l'app (un altro team, un volontario).
   Dille solo: "Prenota una lezione di Analisi per domani". Non aiutarla. Cronometra e annota dove esita.
   Scrivi il risultato nel diario di bordo, per esempio "16:40 · C · test usabilità: 48 secondi, esitazione sul filtro".
2. Correggi solo i 2–3 punti in cui ha esitato. **Prompt per Claude:**
   > Durante il test di usabilità l'utente ha esitato qui: <...>. Proponi la modifica più piccola che risolve il problema e applicala.
3. **Controllo di coerenza:** stessi colori, stessi pulsanti, stessi testi ("Prenota", non a volte "Prenota" e a volte "Book"), niente testo in inglese, nessun errore nella console del browser.
4. **Screenshot** per A (pitch): landing, /prenota, pagamento, successo, dashboard tutor. Caricali su Drive.

---

## Quando hai finito
- [ ] Nome, palette, font e logo applicati ovunque
- [ ] Flusso /prenota → pagamento → successo chiaro e ben fatto da telefono
- [ ] Messaggi d'errore chiari (slot già preso, rete, campi non validi)
- [ ] Landing con value proposition e i due pulsanti
- [ ] Dashboard tutor con statistiche, prossime lezioni e creazione degli slot
- [ ] Pulsanti Telegram e Calendar nella pagina di successo
- [ ] Test di usabilità fatto e annotato, screenshot consegnati

**Nel pitch:** mostri tu la landing e la dashboard del tutor.

**Al Q&A ("cosa hai fatto tu?"):** "Ho progettato l'identità visiva e il flusso di prenotazione: filtri per materia, slot raggruppati
per giorno, messaggi d'errore chiari, per esempio quando qualcuno prenota lo slot un istante prima. Ho fatto la landing e la dashboard
del tutor, e un test di usabilità cronometrato con un utente esterno, correggendo i punti in cui esitava."
