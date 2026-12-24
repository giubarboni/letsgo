# Spec — migrazione di LetsGo su Cloudflare

Stato: **in pausa dal 24 dicembre 2026.** Il sito resta su GitHub Pages; prima viene il database (`SPEC-database-cloudflare.md`, §11).

## Obiettivo

Pubblicare LetsGo su Cloudflare Workers (account personale), con aggiornamento a ogni push, senza cambiare come funziona il sito.

## Situazione attuale

- Hosting: GitHub Pages, `https://giubarboni.github.io/letsgo/`, repo `giubarboni/letsgo`, pubblico.
- Sito statico: nessuna build, nessun server. Tutto in cartella `letsgo/`, 28 MB (foto 11 MB, `.git` 17 MB).
- Dati: Google Apps Script (`FOGLIO` in `nav.js`), indipendente dall'host.
- Percorsi: tutti relativi. Unico indirizzo assoluto: `og:image` in `index.html:16`.
- App sulla Home dell'iPhone: manifest e service worker (`sw.js`) con copia offline.

## Cosa cambia e cosa no

- **Non cambia:** codice, dati, foglio, Apps Script, aspetto del sito.
- **Cambia:** l'indirizzo. Da `github.io/letsgo` a `letsgo.hello-tomorrow.workers.dev` (il sottodominio è dell'account, lo stesso della festa HT).
- **Conseguenza:** service worker, copia offline e cache Wikipedia (`wiki:<slug>`) sono legate all'indirizzo. Sul nuovo si riparte da zero.
- **Conseguenza:** l'app già sulla Home va rimessa dal nuovo indirizzo (Giulio e Elena). Le foto (10 MB) si riscaricano.

## Scelte da confermare

1. **Deploy:** (A) manuale con `npx wrangler deploy`; (B) automatico a ogni push, collegando il repo a Cloudflare (Workers Builds). Raccomandata B: resta la regola "modifica → commit → push".
2. **Dominio:** solo `workers.dev` per ora. Un dominio proprio si aggiunge dopo, senza rifare nulla.
3. **GitHub Pages:** lasciato attivo durante la prova (decisione già presa). Spegnimento a cura di Giulio, a migrazione verificata.

## File da aggiungere al repo

- `wrangler.jsonc`: nome `letsgo`, `assets.directory` = `.`, nessun `main` (solo file statici).
- `.assetsignore`: esclude `.git`, `.impeccable`, `foglio`, `.DS_Store`, `SPEC-cloudflare.md`, `wrangler.jsonc`. Senza, si pubblicherebbe anche lo storico git e lo script del foglio.
- Mai `_redirects`: non serve (sito a più pagine, non SPA) e su Workers rompe il deploy.

## Modifiche al codice

- `index.html:16`: `og:image` sul nuovo indirizzo. Unica modifica.
- `sw.js`: nessuna. Aggiornare comunque `CACHE` per forzare il rinnovo.

## Passi

1. Verificare i limiti Workers: max 25 MiB per file, 20.000 file. Il sito sta dentro con margine.
2. Aggiungere `wrangler.jsonc` e `.assetsignore`; cambiare `og:image`.
3. Primo deploy con `npx wrangler deploy`, accesso all'account personale.
4. Aprire il nuovo indirizzo e provare: Home, mappa, Voli, Auto, Dormire, Valigia, Budget.
5. Provare la **scrittura** nel foglio dal nuovo indirizzo (alloggio, valigia, volo): `doPost` finora è stato chiamato solo da `github.io`.
6. Provare l'offline: aprire, ricaricare in modalità aereo, controllare foto e pagine.
7. Se si sceglie B: collegare il repo in Cloudflare (root `.`, nessun build command, deploy `npx wrangler deploy`) e provare con un push piccolo.
8. Rimettere l'app sulla Home da `workers.dev` (Giulio e Elena).
9. Dopo qualche giorno senza problemi: spegnere GitHub Pages.

## Rischi

- **Apps Script e origine:** se rifiuta richieste dal nuovo indirizzo, il sito non legge né scrive. Si verifica al passo 5, prima di qualsiasi altro cambio.
- **Sito pubblico:** resta aperto a tutti, come ora. `doPost` senza password, URL nel repo pubblico: rischio già accettato, non peggiora.
- **Sottodominio condiviso:** `hello-tomorrow.workers.dev` ospita anche la festa HT. Nessun conflitto, solo il nome.

## Ritorno indietro

GitHub Pages resta attivo fino al passo 9: basta tornare al vecchio indirizzo. Nessun dato si perde, perché vive nel foglio.

## Dopo la migrazione

- Aggiornare la memoria del progetto: indirizzo, tipo di deploy, regola di push.
- Segnare in `DECISIONS.md` la scelta A o B.
