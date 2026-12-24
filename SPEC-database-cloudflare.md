# Spec — dal foglio Google a un database Cloudflare

**Eseguita il 24 dicembre 2026.** API: `https://letsgo-api.hello-tomorrow.workers.dev`, codice in `api/`.

Differenze rispetto a quanto scritto sotto:
- Passaggio fatto subito, prima del viaggio (scelta di Giulio). Nessun codice di accesso: resta pubblico.
- Annunci: Airbnb li legge il Worker; Booking blocca Cloudflare, quindi passa dallo script Google. Si leggono prima di salvare, massimo 4 secondi (Booking 10), solo per link nuovi.
- Sostituendo una carta d'imbarco, il file vecchio resta nella cartella Drive.
- Modifiche che prima si facevano solo nel foglio (§12): si chiedono a Claude.

Comandi, dalla cartella `api/`: pubblicare `npx wrangler deploy`; interrogare `npx wrangler d1 execute letsgo --remote --command "SELECT ..."`; provare in locale: vedi `prova.mjs`.
**Mai rilanciare `schema.sql` sul database vero:** svuota le tabelle.
Fonti: `foglio/letsgo-script.gs`, pagine del sito, formule del foglio, risposta reale dello script, documentazione Cloudflare.

## 1. In breve

- **Obiettivo:** ogni modifica salvata in meno di 1 secondo. Oggi fino a 10.
- **Cosa si sostituisce:** il foglio diventa un database (D1), lo script diventa un programma su Cloudflare (Worker).
- **Cosa resta uguale:** pagine, aspetto, indirizzo del sito, app sulla Home, GitHub Pages.
- **Quando:** costruzione e prove in qualsiasi momento; passaggio **dopo il rientro del 13 gennaio 2027** (vedi §9).
- **Costo:** zero, dentro il piano gratuito (§10).

## 2. Come funziona oggi e domani

| | Oggi | Domani |
|---|---|---|
| Pagine | GitHub Pages | GitHub Pages |
| Dati | Foglio Google | D1, database SQL di Cloudflare |
| Programma che legge e scrive | Apps Script | Worker |
| Carte d'imbarco | Cartella Drive | Cartella Drive |
| Copia offline | Sul telefono | Sul telefono, invariata |

Il Worker serve perché una pagina non può parlare direttamente con D1: la chiave finirebbe nel repo pubblico.

**Regola di progetto: stesso contratto.** Il Worker riceve le stesse richieste e restituisce gli stessi dati dello script, nella stessa forma. Le pagine non si accorgono del cambio.

## 3. Inventario delle funzioni dello script

| Funzione | Cosa fa | Nel Worker |
|---|---|---|
| `doGet` / `datiViaggio` | Restituisce tutti i dati in un colpo | Da riscrivere: legge 8 tabelle in una sola chiamata |
| `doPost` | Riceve una modifica, la scrive, rimanda i dati | Da riscrivere: una funzione per azione (§4) |
| `COORD` | Coordinate di una tappa da Google Maps | **Non serve:** si importano i valori (§5) |
| `GUIDA` | Ore di guida tra due tappe da Google Maps | **Non serve:** si importano i valori (§5) |
| `fotoDaLink` | Foto di copertina dall'annuncio | Da riscrivere, con una prova preliminare (§6) |
| `nomeDaLink` | Nome dell'alloggio dall'annuncio | Come sopra |
| `riempiNomi`, `riempiFoto` | Riempimento una tantum, a mano | Non servono più |
| `LockService` | Evita due scritture insieme | `batch()` di D1: tutte le istruzioni o nessuna |

## 4. Le azioni di scrittura

Tutte rispondono `{ ok: true, dati }` oppure `{ errore: "messaggio" }`, con gli stessi messaggi di oggi.

| Azione | Operazioni | Come ritrova la riga | Particolarità da mantenere |
|---|---|---|---|
| `alloggio` | aggiungi, modifica, elimina | tappa + struttura + arrivo + partenza | Partenza dopo arrivo. Nome e foto dal link se mancano o se il link cambia |
| `giorno` | modifica | data | Cambia solo i campi ricevuti: `cosa`, `dormiamo`, `solo` |
| `volo` | aggiungi, modifica, elimina | volo + data + numero + passeggero | Un volo nuovo crea una riga per passeggero |
| `carta` | carica | come `volo` | Il file va in Drive, nel database va il link (§7) |
| `auto` | aggiungi, modifica, elimina | nome + modello | L'ordine conta: le foto sono assegnate per posizione |
| `spesa` | aggiungi, modifica, elimina | voce | `persone` vuoto = tutti |
| `valigia` | aggiungi, modifica, elimina | numero di riga + testo com'era | Inserire o togliere una voce sposta le successive |

- Se la riga non si trova, l'errore resta "è cambiato nel frattempo: ricarica la pagina".
- **Da non riportare:** `giorno` con `nuovo` (aggiunge un giorno e sposta le date) e con `svuota`. Nessuna pagina li usa; il primo è stato abbandonato l'11 dicembre.

## 5. Le formule del foglio

| Formula | Dove | Domani |
|---|---|---|
| Data del giorno | Programma A | Valore salvato: è la chiave della riga |
| Ore di guida | Programma D | Valore importato |
| Coordinate | calcolate dallo script | Valore importato, tabella `tappe` |
| Data e partenza dell'andata | Voli B, C | Valore importato |
| Giorni, prezzo al giorno, a persona | Auto H, I, J | Calcolati dal Worker a ogni lettura |
| Notti, da pagare | Alloggi F, J | Calcolati dal Worker a ogni lettura |

**Perché Google Maps non serve più:** coordinate e ore di guida dipendono solo dalla colonna Tappa, e il sito non la modifica mai. Serviranno di nuovo solo se si aggiunge al sito la modifica delle tappe.

## 6. Nome e foto dagli annunci

È il punto più incerto. Prova del 24 dicembre, da un computer e non da Cloudflare:

- **Airbnb:** risponde, la foto si trova.
- **Booking:** risponde con una pagina di controllo anti-robot, senza foto.

Da Cloudflare il risultato può essere diverso. Per questo si prova **per primo**, con un Worker minimo:

1. Se funziona: lo fa il Worker.
2. Se è bloccato: resta nello script Google, ridotto a due compiti (annunci e carte d'imbarco).

In entrambi i casi il salvataggio non aspetta l'annuncio: l'alloggio si salva subito, nome e foto arrivano alla lettura successiva. È **l'unica differenza visibile** rispetto a oggi.

Da correggere nel passaggio: i nomi con caratteri codificati (oggi un alloggio mostra `D&eacute;couverte`).

## 7. Carte d'imbarco

- **Restano su Drive**, nella cartella condivisa solo con chi viaggia.
- L'archivio di Cloudflare (R2) è scartato: senza un accesso protetto, chi ha il link aprirebbe documenti personali.
- La pagina Voli manda il file allo script Google ridotto, riceve il link e lo passa al Worker. Cambia solo `caricaCarta` in `voli.html`.
- Resta lento come oggi, ma è un'operazione rara.

## 8. Tabelle

Vuoto nel database = `''` verso le pagine, come oggi. Date come testo `aaaa-mm-gg`: spariscono i problemi di fuso (il foglio è impostato su Los Angeles).

- **viaggio** (una riga): partenza, ritorno, persone, paese, citta_partenza
- **tappe**: nome, coordinate
- **giorni**: data (chiave), tappa, tipo, guida, cosa, dormiamo, stato, link, prezzo, solo
- **alloggi**: id, tappa, struttura, link, arrivo, partenza, stato, prezzo, pagato, chi, scadenza, foto
- **voli**: id, volo, data, da, a, numero, ora_p, ora_a, stato, prezzo, link_carta, link_info, bagagli, info_bagagli, passeggero
- **auto**: id, nome, modello, totale, stato, link, ritiro, riconsegna, posti, bagagli, cambio, clima, franchigia, cauzione
- **spese**: id, voce, importo, stato, persone
- **valigia**: id, posizione, testo (le righe vuote separano le sezioni e vanno conservate)
- **modifiche**: id, quando, azione, prima, dopo (§8.1)

### 8.1 Annullare un errore

Oggi si usa la cronologia versioni del foglio. Domani:

- **Tabella `modifiche`:** ogni scrittura salva com'era la riga prima. Si ripristina una singola modifica.
- **Time Travel di D1:** riporta tutto il database a un momento degli ultimi 7 giorni.
- Entrambi passano da Claude: non c'è un pulsante nel sito.

## 9. Passi

**Fase A — costruzione (il sito non cambia)**

1. Prova degli annunci da Cloudflare (§6).
2. Creare database e Worker `letsgo-api`, account personale, area Europa occidentale. Codice in `letsgo/api/`.
3. Importare i dati dalla risposta dello script attuale. Ripetibile quante volte serve.
4. Lettura. **Prova:** la risposta del Worker e quella dello script devono essere identiche.
5. Scritture, un'azione alla volta, su un database di prova. **Prova automatica** per aggiungi, modifica, elimina e riga non trovata.
6. Prova del sito intero in locale, collegato al database di prova.

**Fase B — passaggio (dopo il 13 gennaio)**

7. Ultima importazione, nuovo confronto, foglio in sola lettura.
8. Cambiare `FOGLIO` in `nav.js` e la versione in `sw.js`, poi push.
9. Ogni telefono apre il sito due volte: la prima carica ancora la versione vecchia dalla copia offline.
10. Misurare il tempo di una modifica, dallo stesso telefono.

**Perché dopo il viaggio:** si parte il 28 dicembre. Un guasto in Marocco si corregge solo da un computer, e il sito serve proprio in quei giorni.

**Ritorno indietro:** rimettere il vecchio indirizzo in `nav.js`. Le modifiche fatte dopo il passaggio vanno riportate nel foglio a mano, leggendole da `modifiche`.

## 10. Limiti del piano gratuito

| Limite | Valore | Uso previsto |
|---|---|---|
| Richieste al Worker | 100.000 al giorno | Decine o centinaia |
| Righe lette | 5 milioni al giorno | Circa 120 per apertura |
| Righe scritte | 100.000 al giorno | Decine |
| Spazio | 500 MB per database | Meno di 1 MB |
| Calcolo per richiesta | 10 millisecondi | Da controllare solo per le pagine degli annunci |

## 11. Hosting: restare su GitHub Pages

**Raccomandazione: restare.** Spostare le pagine non le rende più veloci, cambia l'indirizzo e obbliga a reinstallare l'app sulla Home.

Avrebbe senso spostarsi solo per:

- proteggere il sito con un accesso via email (Cloudflare Access);
- rendere privato il repo senza pagare GitHub.

Il Worker potrà ospitare anche le pagine in seguito, senza rifare il lavoro. Dettagli in `SPEC-cloudflare.md`.

## 12. Cosa si perde senza il foglio

Queste cose oggi si fanno **solo** nel foglio, il sito non le permette:

- cambiare date del viaggio, numero di persone, paese;
- cambiare tappa o tipo di un giorno;
- aggiungere, rinominare o togliere una sezione della valigia;
- preparare un viaggio nuovo copiando il foglio.

Dopo il passaggio si chiedono a Claude, oppure si aggiungono al sito.
Le schede che il sito non legge (Budget, TO DO, ELENA FA COSE, Istruzioni) restano nel foglio. Il Budget del foglio però non si aggiorna più, perché le sue formule leggono Programma e Viaggio.

## 13. Sicurezza

- **Come oggi:** chi conosce l'indirizzo può leggere e scrivere, e l'indirizzo è nel repo pubblico. Decisione già presa, qui invariata.
- **In più rispetto a oggi:** controllo di date, numeri, link e lunghezza dei testi; registro delle modifiche.
- **Possibile dopo:** un codice condiviso, chiesto una volta per telefono.

## 14. Decisioni aperte

1. **Passaggio dopo il 13 gennaio?** Raccomandato: sì.
2. **Modifiche oggi solo nel foglio (§12):** a Claude o nel sito? Raccomandato: a Claude, e nel sito solo quelle che risultano frequenti.
3. **Codice di accesso per scrivere?** Raccomandato: sì, il passaggio è il momento più economico per aggiungerlo.

## 15. Finito quando

- Lettura identica a quella dello script, campo per campo.
- Tutte le azioni del §4 provate, comprese quelle che devono dare errore.
- Una modifica dal telefono si salva in meno di 1 secondo.
- L'app già installata funziona senza reinstallarla, anche offline.
- Una modifica sbagliata è stata annullata almeno una volta, per prova.
