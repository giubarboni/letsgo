-- LetsGo: tabelle del viaggio. Vuoto = '' (come nel foglio), date = testo aaaa-mm-gg.
-- Le colonne senza tipo tengono numeri e testi così come arrivano (un prezzo può essere un numero o vuoto).
DROP TABLE IF EXISTS viaggio; DROP TABLE IF EXISTS tappe; DROP TABLE IF EXISTS giorni; DROP TABLE IF EXISTS alloggi;
DROP TABLE IF EXISTS voli; DROP TABLE IF EXISTS auto; DROP TABLE IF EXISTS spese; DROP TABLE IF EXISTS valigia; DROP TABLE IF EXISTS passaggi; DROP TABLE IF EXISTS viaggiatori;
CREATE TABLE viaggio (partenza, ritorno, persone, paese, cittaPartenza, nome);
CREATE TABLE viaggiatori (id INTEGER PRIMARY KEY, nome UNIQUE, uscito INTEGER DEFAULT 0); -- chi esce resta: le sue spese contano nei saldi
CREATE TABLE tappe (id INTEGER PRIMARY KEY, nome UNIQUE, coordinate);
CREATE TABLE giorni (data PRIMARY KEY, tappa, tipo, guida, cosa, dormiamo, stato, link, prezzo, solo);
CREATE TABLE alloggi (id INTEGER PRIMARY KEY, tappa, struttura, link, arrivo, partenza, stato, prezzo, pagato, chi, scadenza, foto, persone);
CREATE TABLE voli (id INTEGER PRIMARY KEY, volo, data, da, a, numero, oraP, oraA, stato, prezzo, linkCarta, linkInfo, bagagli, infoBagagli, passeggero, pagatoDa, prenotazione);
CREATE TABLE auto (id INTEGER PRIMARY KEY, nome, modello, totale, stato, link, ritiro, riconsegna, posti, bagagli, cambio, clima, franchigia, cauzione, pagatoDa, persone);
CREATE TABLE spese (id INTEGER PRIMARY KEY, voce, importo, stato, persone, pagatoDa);
CREATE TABLE valigia (id INTEGER PRIMARY KEY, posizione INTEGER, testo);
-- Tappe di passaggio aggiunte dal sito (le coordinate stanno in tappe).
CREATE TABLE IF NOT EXISTS passaggi (id INTEGER PRIMARY KEY, data, nome);
-- Registro: ogni scrittura con le righe com'erano prima. Non si svuota quando si reimporta.
CREATE TABLE IF NOT EXISTS modifiche (id INTEGER PRIMARY KEY, quando DEFAULT CURRENT_TIMESTAMP, richiesta, prima);
