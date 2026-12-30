// Prove di "Modifica viaggio" su un database LOCALE (scrive: mai su quello in uso). Parte da una copia dei dati veri:
// npx wrangler d1 execute letsgo --local --file <copia.sql>, npx wrangler dev --port 8788, node prova-viaggio.mjs
import assert from 'node:assert/strict';
const API = 'http://localhost:8788', leggi = async () => (await fetch(API)).json();
const manda = async (azione, dati) => (await fetch(API, { method: 'POST', body: JSON.stringify({ azione, ...dati }) })).json();
const ok = async (a, d) => { const r = await manda(a, d); assert.equal(r.ok, true, a + ': ' + r.errore); return r.dati; };
const no = async (d, m) => assert.match((await manda('viaggio', d)).errore ?? 'NESSUN ERRORE', m);
const i = await leggi(), attivi = d => d.viaggiatori.filter(x => !x.uscito).map(x => x.nome);
let d = await ok('viaggio', { nome: ' Prova ' }); assert.equal(d.viaggio.nome, 'Prova'); await no({ nome: ' ' }, /nome/); await no({}, /Niente/);
await ok('viaggio', { nome: i.viaggio.nome }); assert.deepEqual(await leggi(), i);

// date: allungare aggiunge giorni vuoti, tornare indietro li toglie; accorciare con cose fuori si blocca
d = await ok('viaggio', { partenza: '2026-12-27', ritorno: '2027-01-15' }); assert.equal(d.giorni.length, i.giorni.length + 3); assert.equal(d.giorni[0][0], '2026-12-27'); assert.equal(d.giorni.at(-1)[1], '');
d = await ok('viaggio', { partenza: i.viaggio.partenza, ritorno: i.viaggio.ritorno }); assert.deepEqual(d, i);
await no({ ritorno: '2027-01-10' }, /Volo di[^]*Attività del/); await no({ ritorno: '2026-12-01' }, /dopo la partenza/); await no({ ritorno: '2030-01-01' }, /un anno/); await no({ ritorno: 'x' }, /Data/); assert.deepEqual(await leggi(), i);

// viaggiatori: chi esce resta nelle spese pagate; chi entra non eredita quelle vecchie
await no({ entra: ['giulio'] }, /già/); await no({ entra: ['A, B'] }, /non valido/); await no({ esce: ['Nessuno'] }, /nel frattempo/); await no({ esce: attivi(i) }, /da 1/); await no({ entra: ['Bo', 'bo'] }, /già/);
d = await ok('viaggio', { entra: ['Prova'], esce: ['Lollo'] }); assert.deepEqual(attivi(d), ['Giulio', 'Elena', 'Giada', 'Prova']); assert.equal(d.viaggio.persone, 4);
const prima = attivi(i).join(', ');
for (const s of d.spese) assert.equal(s[3], s[2] === 'Pagato' ? i.spese.find(x => x[0] === s[0])[3] || prima : i.spese.find(x => x[0] === s[0])[3]);
let congelati = 0; for (const a of d.alloggi) { const f = a[6] === 'Pagato' || a[8] > 0; congelati += f; assert.equal(a[13], f ? prima : ''); } assert.ok(congelati);
const p = d.alloggi.find(a => a[13]); // modificare un alloggio pagato non cambia chi lo divide
d = await ok('alloggio', { vecchio: { tappa: p[0], struttura: p[1], arrivo: p[3], partenza: p[4] }, nuovo: { tappa: p[0], struttura: p[1], link: p[2], arrivo: p[3], partenza: p[4], stato: p[6], prezzo: p[7], pagato: p[8], chi: p[10], scadenza: p[11] } });
assert.deepEqual(d.alloggi.find(a => a[1] === p[1] && a[3] === p[3]), p);
d = await ok('viaggio', { entra: ['lollo'], esce: ['Prova'] }); assert.deepEqual(attivi(d), attivi(i)); console.log('TUTTO OK');
