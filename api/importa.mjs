// Dal foglio al database: legge la risposta dello script Google e scrive dati.sql (poi: wrangler d1 execute letsgo --file dati.sql).
// ATTENZIONE: schema.sql svuota le tabelle. Dopo il passaggio a D1 non va più rilanciato, o si torna ai dati vecchi del foglio.
import { writeFileSync } from 'node:fs';
const SCRIPT = 'https://script.google.com/macros/s/AKfycbxJ9yiUvAH9bZ2JeltHj5YWQ5Hs-_KNHd5OFIoWYQocJrWVxu62dpSIB_-CF_e5zsC3Gw/exec';
const d = await (await fetch(SCRIPT)).json();
const val = v => typeof v === 'number' ? v : `'${String(v ?? '').replaceAll("'", "''")}'`;
const riga = (tab, col, v) => `INSERT INTO ${tab} (${col}) VALUES (${v.map(val)});`;
const senza = (r, ...via) => r.filter((_, i) => !via.includes(i)); // colonne calcolate: non si importano
const out = [
  riga('viaggio', Object.keys(d.viaggio), Object.values(d.viaggio)),
  ...Object.entries(d.coordinate).map(x => riga('tappe', ['nome', 'coordinate'], x)),
  ...d.giorni.map(r => riga('giorni', 'data,tappa,tipo,guida,cosa,dormiamo,stato,link,prezzo,solo', r)),
  ...d.alloggi.map(r => riga('alloggi', 'tappa,struttura,link,arrivo,partenza,stato,prezzo,pagato,chi,scadenza,foto', senza(r, 5, 9))),
  ...d.voli.map(r => riga('voli', 'volo,data,da,a,numero,oraP,oraA,stato,prezzo,linkCarta,linkInfo,bagagli,infoBagagli,passeggero', r)),
  ...d.auto.map(r => riga('auto', 'nome,modello,totale,stato,link,ritiro,riconsegna,posti,bagagli,cambio,clima,franchigia,cauzione', senza(r, 7, 8, 9))),
  ...d.spese.map(r => riga('spese', 'voce,importo,stato,persone', r)),
  ...d.valigia.map((t, i) => riga('valigia', 'posizione,testo', [i + 1, t]))
];
writeFileSync(new URL('dati.sql', import.meta.url), out.join('\n') + '\n');
writeFileSync(new URL('dati.json', import.meta.url), JSON.stringify({ ...d, passaggi: d.passaggi ?? [] })); // per il confronto (prova.mjs)
console.log(out.length, 'righe');
