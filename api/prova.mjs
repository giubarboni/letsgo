// Prove dell'API su un database appena importato, di norma LOCALE (scrive e cancella: mai su quello in uso).
// npx wrangler d1 execute letsgo --local --file schema.sql  (poi --file dati.sql), npx wrangler dev --port 8788, node prova.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const API = process.argv[2] || 'http://localhost:8788';
const leggi = async () => (await fetch(API)).json();
const manda = async (azione, dati) => (await fetch(API, { method: 'POST', body: JSON.stringify({ azione, ...dati }) })).json();
const ok = async (a, d) => { const r = await manda(a, d); assert.equal(r.ok, true, a + ': ' + r.errore); assert.deepEqual(r.dati, await leggi()); return r.dati; };
const no = async (a, d, m) => assert.match((await manda(a, d)).errore ?? 'NESSUN ERRORE', m);
const inizio = await leggi();
assert.deepEqual(inizio, JSON.parse(readFileSync(new URL('dati.json', import.meta.url)))); console.log('ok lettura identica allo script');
let d;

// valigia: aggiungi in mezzo, modifica, elimina = lista di partenza
d = await ok('valigia', { op: 'aggiungi', dopo: 3, testo: "L'ombrello" }); assert.deepEqual(d.valigia, inizio.valigia.toSpliced(3, 0, "L'ombrello"));
await no('valigia', { op: 'modifica', riga: 4, vecchio: 'altro', testo: 'x' }, /nel frattempo/);
d = await ok('valigia', { op: 'modifica', riga: 4, vecchio: "L'ombrello", testo: 'Cappello' }); assert.equal(d.valigia[3], 'Cappello');
d = await ok('valigia', { op: 'elimina', riga: 4, vecchio: 'Cappello' }); assert.deepEqual(d.valigia, inizio.valigia);
await no('valigia', { op: 'aggiungi', dopo: 3, testo: '' }, /vuoto/); d = await ok('valigia', { op: 'categoria', testo: 'Nuova' }); assert.deepEqual(d.valigia.slice(-2), ['', 'Nuova']);
await ok('valigia', { op: 'aggiungi', dopo: d.valigia.length, testo: 'Voce' }); await no('valigia', { op: 'categoria', testo: ' ' }, /vuoto/);
d = await leggi(); await no('valigia', { op: 'eliminaCategoria', riga: d.valigia.length, vecchio: 'Voce' }, /non valida/);
d = await ok('valigia', { op: 'eliminaCategoria', riga: d.valigia.length - 1, vecchio: 'Nuova' }); assert.deepEqual(d.valigia, inizio.valigia);
{ const n = inizio.valigia.indexOf('', 1) + 2, nome = inizio.valigia[n - 1], fine = inizio.valigia.indexOf('', n); // una categoria in mezzo
  d = await ok('valigia', { op: 'eliminaCategoria', riga: n, vecchio: nome }); assert.deepEqual(d.valigia, inizio.valigia.toSpliced(n - 1, fine - n + 2));
  console.log('ok categoria eliminata'); }
for (const vecchio of []) { d = await leggi(); d = await ok('valigia', { op: 'elimina', riga: d.valigia.length, vecchio }); } inizio.valigia = (await leggi()).valigia; console.log('ok valigia');

// spesa
d = await ok('spesa', { vecchio: null, nuovo: { voce: 'Prova', importo: '12.5', stato: 'Prenotato', persone: ['Giulio', 'Elena'] } }); assert.deepEqual(d.spese.at(-1), ['Prova', 12.5, 'Prenotato', 'Giulio, Elena']);
d = await ok('spesa', { vecchio: { voce: 'Prova' }, nuovo: { voce: 'Prova 2', importo: '', stato: 'Da prenotare', persone: [] } }); assert.deepEqual(d.spese.at(-1), ['Prova 2', '', 'Da prenotare', '']);
await no('spesa', { vecchio: { voce: 'Prova' }, nuovo: null }, /nel frattempo/); await no('spesa', { vecchio: null, nuovo: { voce: '' } }, /Serve una voce/);
await no('spesa', { vecchio: null, nuovo: { voce: 'x', importo: 'abc' } }, /Numero/);
d = await ok('spesa', { vecchio: { voce: 'Prova 2' }, nuovo: null }); assert.deepEqual(d, inizio); console.log('ok spesa');

// giorno: cambiano solo i campi mandati
const g = inizio.giorni[2];
d = await ok('giorno', { data: g[0], dati: { cosa: 'Uno\nDue' } }); assert.deepEqual(d.giorni[2], g.with(4, 'Uno\nDue'));
d = await ok('giorno', { data: g[0], dati: { dormiamo: 'Marrakech', solo: 'Fes' } }); assert.deepEqual(d.giorni[2], g.with(4, 'Uno\nDue').with(5, 'Marrakech').with(9, 'Fes'));
d = await ok('giorno', { data: g[0], dati: { cosa: g[4], dormiamo: g[5], solo: g[9] } }); assert.deepEqual(d, inizio);
await no('giorno', { data: '2020-01-01', dati: { cosa: 'x' } }, /non trovato/); await no('giorno', { data: g[0], dati: { guida: 3 } }, /non valida/); console.log('ok giorno');

// auto: colonne calcolate comprese
d = await ok('auto', { vecchio: null, nuovo: { nome: 'Quad', totale: '160', posti: '2', bagagli: '1 grande' } });
assert.deepEqual(d.auto.at(-1), ['Quad', '', 160, '', '', '', '', 16, 10, 40, 2, '1 grande', '', '', '', '']);
d = await ok('auto', { vecchio: { nome: 'Quad', modello: '' }, nuovo: { nome: 'Quad', modello: 'M', totale: '' } }); assert.deepEqual(d.auto.at(-1).slice(7, 10), [16, '', '']);
await no('auto', { vecchio: { nome: 'Quad', modello: '' }, nuovo: null }, /nel frattempo/);
d = await ok('auto', { vecchio: { nome: 'Quad', modello: 'M' }, nuovo: null }); assert.deepEqual(d, inizio); console.log('ok auto');

// volo: una riga per passeggero; carta d'imbarco
const v = { volo: 'Altro', data: '2027-01-05', da: 'A', a: 'B', numero: 'XX 1', oraP: '08:05', prezzo: '20', bagagli: '1' };
d = await ok('volo', { vecchio: null, nuovo: { ...v, passeggeri: ['Giada', 'Lollo'] } }); assert.equal(d.voli.length, inizio.voli.length + 2);
assert.deepEqual(d.voli.at(-1), ['Altro', '2027-01-05', 'A', 'B', 'XX 1', '08:05', '', '', 20, '', '', 1, '', 'Lollo']);
const chi = p => ({ volo: 'Altro', data: '2027-01-05', numero: 'XX 1', passeggero: p });
d = await ok('carta', { vecchio: chi('Lollo'), link: 'https://drive.google.com/file/d/prova/view' }); assert.match(d.voli.at(-1)[9], /prova/);
await no('carta', { vecchio: chi('Lollo'), link: 'https://esempio.com/x' }, /Link/);
await no('volo', { vecchio: null, nuovo: { ...v, passeggeri: [] } }, /passeggero/); await no('volo', { vecchio: null, nuovo: { ...v, a: '' } }, /Servono/); await no('volo', { vecchio: chi('Elena'), nuovo: null }, /nel frattempo/);
d = await ok('volo', { vecchio: chi('Giada'), nuovo: { ...v, passeggero: 'Elena' } }); assert.equal(d.voli.at(-2)[13], 'Elena');
await ok('volo', { vecchio: chi('Elena'), nuovo: null }); d = await ok('volo', { vecchio: chi('Lollo'), nuovo: null }); assert.deepEqual(d, inizio); console.log('ok volo e carta');

// alloggio
const a = { tappa: 'Fes', struttura: 'Riad', arrivo: '2027-01-01', partenza: '2027-01-03', stato: 'Prenotato', prezzo: '100', pagato: '30', chi: 'Elena', scadenza: '' }, ka = s => ({ tappa: 'Fes', struttura: s, arrivo: a.arrivo, partenza: a.partenza });
d = await ok('alloggio', { vecchio: null, nuovo: a }); assert.deepEqual(d.alloggi.at(-1), ['Fes', 'Riad', '', '2027-01-01', '2027-01-03', 2, 'Prenotato', 100, 30, 70, 'Elena', '', '']);
d = await ok('alloggio', { vecchio: ka('Riad'), nuovo: { ...a, struttura: 'Dar', prezzo: '' } }); assert.deepEqual(d.alloggi.at(-1).slice(7, 10), ['', 30, '']);
await no('alloggio', { vecchio: ka('Riad'), nuovo: null }, /nel frattempo/); await no('alloggio', { vecchio: null, nuovo: { ...a, partenza: a.arrivo } }, /partenza dopo/); await no('alloggio', { vecchio: null, nuovo: { ...a, link: 'javascript:alert(1)' } }, /link/);
d = await ok('alloggio', { vecchio: ka('Dar'), nuovo: null }); assert.deepEqual(d, inizio);
const vero = inizio.alloggi.find(r => /airbnb/.test(r[2])); // annuncio vero: nome e foto arrivano da soli
d = await ok('alloggio', { vecchio: null, nuovo: { ...a, struttura: '', link: vero[2] } }); const n = d.alloggi.at(-1); console.log('   annuncio:', n[1], '|', n[12].slice(0, 60));
await ok('alloggio', { vecchio: ka(n[1]), nuovo: null }); console.log('ok alloggio');

// tappa di passaggio
const p = { data: inizio.giorni[3][0], nome: 'Volubilis' };
d = await ok('passaggio', { op: 'aggiungi', ...p, coordinate: '34.0734,-5.5553' }); assert.deepEqual(d.passaggi, [[p.data, p.nome]]); assert.equal(d.coordinate.Volubilis, '34.0734,-5.5553');
await no('passaggio', { op: 'aggiungi', ...p, coordinate: '1,1' }, /già/); await no('passaggio', { op: 'aggiungi', ...p, nome: '<b>', coordinate: '1,1' }, /non valido/);
await no('passaggio', { op: 'aggiungi', data: '2020-01-01', nome: 'X', coordinate: '1,1' }, /fuori/); await no('passaggio', { op: 'aggiungi', ...p, nome: 'X', coordinate: 'qui' }, /Posizione/);
d = await ok('passaggio', { op: 'elimina', ...p }); assert.deepEqual(d.passaggi, []); delete d.coordinate.Volubilis; assert.deepEqual(d, inizio); console.log('ok passaggio');

for (const x of ['fetch', 'constructor', 'toString']) await no(x, {}, /sconosciuta/);
await no('alloggio', {}, /non valida/); assert.match((await (await fetch(API, { method: 'POST', body: '{' })).json()).errore, /non valida/);
const fine = await leggi(); delete fine.coordinate.Volubilis; assert.deepEqual(fine, inizio); console.log('TUTTO OK: dati finali uguali a quelli di partenza');
