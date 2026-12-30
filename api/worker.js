// API di LetsGo: stesse richieste e stesse risposte dello script del foglio (foglio/letsgo-script.gs), ma i dati stanno in D1.
// GET = tutti i dati del viaggio. POST = una modifica ({ azione, ... }), risponde { ok, dati } o { errore }.
// Aperta a tutti in lettura e scrittura (scelta di Giulio). Ogni scrittura finisce nella tabella "modifiche".

const COL = {
  giorni: ['data', 'tappa', 'tipo', 'guida', 'cosa', 'dormiamo', 'stato', 'link', 'prezzo', 'solo'],
  alloggi: ['tappa', 'struttura', 'link', 'arrivo', 'partenza', 'stato', 'prezzo', 'pagato', 'chi', 'scadenza', 'foto', 'persone'],
  voli: ['volo', 'data', 'da', 'a', 'numero', 'oraP', 'oraA', 'stato', 'prezzo', 'linkCarta', 'linkInfo', 'bagagli', 'infoBagagli', 'passeggero', 'pagatoDa', 'prenotazione'],
  auto: ['nome', 'modello', 'totale', 'stato', 'link', 'ritiro', 'riconsegna', 'posti', 'bagagli', 'cambio', 'clima', 'franchigia', 'cauzione', 'pagatoDa', 'persone'],
  spese: ['voce', 'importo', 'stato', 'persone', 'pagatoDa']
};
const NUMERI = ['prezzo', 'pagato', 'totale', 'posti', 'franchigia', 'cauzione', 'importo'];
const DATE = ['data', 'arrivo', 'partenza', 'ritorno', 'scadenza'];
const LINK = ['link', 'linkCarta', 'linkInfo'];

const SCRIPT = 'https://script.google.com/macros/s/AKfycbxJ9yiUvAH9bZ2JeltHj5YWQ5Hs-_KNHd5OFIoWYQocJrWVxu62dpSIB_-CF_e5zsC3Gw/exec'; // script Google ridotto: annunci di Booking (che blocca Cloudflare) e carte d'imbarco

class Errore extends Error {} // errori da mostrare a chi usa il sito
const TARDI = cosa => new Errore(`${cosa} nel frattempo: ricarica la pagina`);
const notti = (da, a) => Math.round((Date.parse(a) - Date.parse(da)) / 864e5);

// ---------- Lettura: la forma è quella di datiViaggio() nello script (righe = liste, nell'ordine delle colonne del foglio)
async function dati(db) {
  const q = s => db.prepare(s);
  const [v, t, g, al, vo, au, sp, va, pa, ch] = (await db.batch([q('SELECT * FROM viaggio'), q('SELECT * FROM tappe ORDER BY id'), q('SELECT * FROM giorni ORDER BY data'),
    q('SELECT * FROM alloggi ORDER BY id'), q('SELECT * FROM voli ORDER BY id'), q('SELECT * FROM auto ORDER BY id'), q('SELECT * FROM spese ORDER BY id'),
    q('SELECT testo FROM valigia ORDER BY posizione'), q('SELECT data, nome FROM passaggi ORDER BY id'), q('SELECT nome, uscito FROM viaggiatori ORDER BY id')])).map(r => r.results);
  const w = { ...v[0], persone: ch.filter(x => !x.uscito).length }, righe = (x, k) => x.map(r => COL[k].map(c => r[c] ?? '')), giorniViaggio = notti(w.partenza, w.ritorno);
  return {
    viaggio: w,
    viaggiatori: ch, // anche chi è uscito dal viaggio: resta nelle spese già fatte
    giorni: righe(g, 'giorni'),
    coordinate: Object.fromEntries(t.map(x => [x.nome, x.coordinate])),
    voli: righe(vo, 'voli'),
    // in mezzo i valori che nel foglio erano formule: giorni, prezzo al giorno, a persona
    auto: righe(au, 'auto').map(r => [...r.slice(0, 7), giorniViaggio, r[2] === '' ? '' : r[2] / giorniViaggio, r[2] === '' ? '' : r[2] / (r.at(-1) ? r.at(-1).split(', ').length : w.persone), ...r.slice(7)]),
    valigia: va.map(x => x.testo),
    // idem: notti dopo la partenza, da pagare dopo il pagato
    alloggi: righe(al, 'alloggi').map(r => [...r.slice(0, 5), notti(r[3], r[4]), ...r.slice(5, 8), typeof r[6] === 'number' ? r[6] - (Number(r[7]) || 0) : '', ...r.slice(8)]),
    spese: righe(sp, 'spese'),
    passaggi: pa.map(x => [x.data, x.nome])
  };
}

// ---------- Controllo di quello che arriva: l'indirizzo è pubblico
function pulisci(n, campi) {
  const out = {};
  for (const k of campi) {
    let v = n[k] ?? '';
    if (NUMERI.includes(k) || (k === 'bagagli' && campi.includes('passeggero'))) { // i bagagli dell'auto sono testo, quelli del volo un numero
      if (v !== '') { v = Number(v); if (!Number.isFinite(v)) throw new Errore('Numero non valido: ' + k); }
    } else {
      v = String(v);
      if (v.length > 5000) throw new Errore('Testo troppo lungo');
      if (v && DATE.includes(k) && !(/^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)))) throw new Errore('Data non valida');
      if (v && LINK.includes(k) && !/^https?:\/\//.test(v)) throw new Errore('Il link deve iniziare con https://');
    }
    out[k] = v;
  }
  return out;
}

// Riga com'era, cercata con i suoi valori (come faceva lo script); se non c'è più, qualcuno l'ha cambiata.
async function trova(db, tab, chiavi, errore) {
  const k = Object.keys(chiavi), r = await db.prepare(`SELECT * FROM ${tab} WHERE ${k.map(c => c + ' = ?').join(' AND ')} ORDER BY id LIMIT 1`).bind(...k.map(c => chiavi[c] ?? '')).first();
  if (!r) throw errore;
  return r;
}
const inserisci = (db, tab, n) => { const k = Object.keys(n); return db.prepare(`INSERT INTO ${tab} (${k}) VALUES (${k.map(() => '?')})`).bind(...Object.values(n)); };
const aggiorna = (db, tab, id, n) => db.prepare(`UPDATE ${tab} SET ${Object.keys(n).map(k => k + ' = ?')} WHERE id = ?`).bind(...Object.values(n), id);
const cancella = (db, tab, id) => db.prepare(`DELETE FROM ${tab} WHERE id = ?`).bind(id);
// Aggiungi (vecchio assente), modifica o elimina (nuovo assente) una riga.
const cambia = (db, tab, prima, n) => !n ? cancella(db, tab, prima.id) : prima ? aggiorna(db, tab, prima.id, n) : inserisci(db, tab, n);

// Chi ha speso dei soldi va sempre indicato: serve ai conti di ognuno (pagina Budget).
const serveChi = (pagato, chi) => { if (pagato && !chi) throw new Errore('Scegli chi ha pagato'); };

// Quote congelate: "persone" vuoto = tutti i viaggiatori di adesso. Prima che qualcuno entri o esca, nelle cose già pagate si scrivono i nomi
// di chi c'era: così i saldi già fatti non cambiano.
const congela = (db, nomi) => ['spese', 'alloggi', 'auto'].map(t => db.prepare(`UPDATE ${t} SET persone = ? WHERE COALESCE(persone, '') = '' AND (stato = 'Pagato'${t === 'alloggi' ? " OR (typeof(pagato) IN ('integer', 'real') AND pagato > 0)" : ''})`).bind(nomi));
const giornoBreve = x => new Date(x + 'T12:00Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const tra = (da, a) => Array.from({ length: notti(da, a) + 1 }, (_, i) => new Date(Date.parse(da) + i * 864e5).toISOString().slice(0, 10));

// ---------- Azioni: ognuna rende { sql: istruzioni da eseguire insieme, prima: righe com'erano }
const AZIONI = {
  // Il viaggio: si cambiano solo i campi presenti (nome, partenza, ritorno); entra ed esce = nomi dei viaggiatori.
  async viaggio(db, r) {
    const w = await db.prepare('SELECT * FROM viaggio').first(), sql = [], prima = { viaggio: w };
    if ('nome' in r) {
      const nome = String(r.nome ?? '').trim();
      if (!nome || nome.length > 60) throw new Errore('Serve un nome, di 60 lettere al massimo');
      sql.push(db.prepare('UPDATE viaggio SET nome = ?').bind(nome));
    }
    if ('partenza' in r || 'ritorno' in r) {
      const { partenza: da, ritorno: a } = pulisci({ partenza: w.partenza, ritorno: w.ritorno, ...r }, ['partenza', 'ritorno']);
      if (!da || !a || a <= da) throw new Errore('Il ritorno deve essere dopo la partenza');
      if (notti(da, a) > 366) throw new Errore('Il viaggio può durare al massimo un anno');
      const fuori = x => (x < da && x >= w.partenza) || (x > a && x <= w.ritorno);
      const [giorni, alloggi, voli, passaggi] = (await db.batch(['giorni ORDER BY data', 'alloggi ORDER BY arrivo', 'voli ORDER BY data, id', 'passaggi ORDER BY data'].map(t => db.prepare('SELECT * FROM ' + t)))).map(x => x.results);
      const resta = [ // accorciando non si perde niente: prima si sposta quello che resta fuori
        ...voli.filter(x => fuori(x.data)).map(x => `${x.volo === 'Bus' ? 'Bus' : 'Volo'} di ${x.passeggero || 'tutti'} (${giornoBreve(x.data)})`),
        ...alloggi.filter(x => !['Cancellato', 'Da cancellare'].includes(x.stato) && (x.stato !== 'Da prenotare' || x.link || x.prezzo || x.chi || x.scadenza || (x.struttura && x.struttura !== x.tappa)) && (fuori(x.arrivo) || fuori(x.partenza)))
          .map(x => `Alloggio a ${x.tappa} (${giornoBreve(x.arrivo)} – ${giornoBreve(x.partenza)})`),
        ...passaggi.filter(x => fuori(x.data)).map(x => `Tappa ${x.nome} (${giornoBreve(x.data)})`),
        ...giorni.filter(x => fuori(x.data) && x.cosa).map(x => `Attività del ${giornoBreve(x.data)}`)];
      if (resta.length) throw new Errore('Fuori dalle nuove date resterebbero:\n' + resta.map(x => '• ' + x).join('\n') + '\nSpostali o toglili, poi riprova.');
      const ci = new Set(giorni.map(x => x.data));
      prima.giorni = giorni.filter(x => x.data < da || x.data > a);
      sql.push(db.prepare('UPDATE viaggio SET partenza = ?, ritorno = ?').bind(da, a), db.prepare('DELETE FROM giorni WHERE data < ? OR data > ?').bind(da, a),
        ...tra(da, a).filter(x => !ci.has(x)).map(x => inserisci(db, 'giorni', Object.fromEntries(COL.giorni.map(k => [k, k === 'data' ? x : '']))))); // giorni nuovi vuoti: il sito chiede dove si dorme
    }
    const lista = x => [].concat(x ?? []).map(n => String(n).trim()), entra = lista(r.entra), esce = [...new Set(lista(r.esce))];
    if (entra.length || esce.length) {
      const ch = (await db.prepare('SELECT * FROM viaggiatori ORDER BY id').all()).results, attivi = ch.filter(x => !x.uscito), uguale = n => x => x.nome.toLowerCase() === n.toLowerCase();
      if (entra.some(n => !n || n.length > 30 || /[<>"&,]/.test(n))) throw new Errore('Nome del viaggiatore non valido');
      if (entra.some(n => attivi.some(uguale(n))) || new Set(entra.map(n => n.toLowerCase())).size < entra.length) throw new Errore('Questo nome c’è già');
      if (esce.some(n => !attivi.some(x => x.nome === n))) throw TARDI('L’elenco dei viaggiatori è cambiato');
      const quanti = attivi.length + entra.length - esce.length;
      if (quanti < 1 || quanti > 20) throw new Errore('Servono da 1 a 20 viaggiatori');
      prima.viaggiatori = ch;
      sql.push(...congela(db, attivi.map(x => x.nome).join(', ')), ...esce.map(n => db.prepare('UPDATE viaggiatori SET uscito = 1 WHERE nome = ?').bind(n)),
        ...entra.map(n => { const era = ch.find(uguale(n)); return era ? aggiorna(db, 'viaggiatori', era.id, { uscito: 0 }) : inserisci(db, 'viaggiatori', { nome: n, uscito: 0 }); })); // chi era uscito e torna è la stessa persona
    }
    if (!sql.length) throw new Errore('Niente da salvare');
    return { prima, sql };
  },

  async passaggio(db, r) { // tappa di passaggio aggiunta dal sito: op aggiungi (data, nome, coordinate "lat,lon") o elimina (data, nome)
    const nome = String(r.nome ?? '').trim(), data = String(r.data ?? '');
    if (r.op === 'elimina') { const prima = await trova(db, 'passaggi', { data, nome }, TARDI('Questa tappa è cambiata')); return { prima, sql: [cancella(db, 'passaggi', prima.id)] }; }
    if (r.op !== 'aggiungi') throw new Errore('Operazione non valida');
    if (!nome || nome.length > 80 || /[<>"&]/.test(nome)) throw new Errore('Nome della tappa non valido');
    if (!await db.prepare('SELECT 1 FROM giorni WHERE data = ?').bind(data).first()) throw new Errore('La data è fuori dal viaggio');
    if (await db.prepare('SELECT 1 FROM passaggi WHERE data = ? AND nome = ?').bind(data, nome).first()) throw new Errore('Questa tappa c’è già in quel giorno');
    const c = String(r.coordinate ?? '');
    if (!/^-?\d{1,2}(\.\d+)?,-?\d{1,3}(\.\d+)?$/.test(c)) throw new Errore('Posizione non valida');
    return { sql: [db.prepare('INSERT OR IGNORE INTO tappe (nome, coordinate) VALUES (?, ?)').bind(nome, c), inserisci(db, 'passaggi', { data, nome })] };
  },

  async valigia(db, r) { // op: aggiungi (dopo = riga dopo cui inserire), modifica o elimina (riga + vecchio = testo com'era)
    const testo = String(r.testo ?? '').trim();
    if (testo.length > 500) throw new Errore('Testo troppo lungo');
    if (r.op === 'categoria') { // nuova sezione in fondo: riga vuota + titolo
      if (!testo) throw new Errore('Testo vuoto');
      const inFondo = t => db.prepare('INSERT INTO valigia (posizione, testo) SELECT COALESCE(MAX(posizione), 0) + 1, ? FROM valigia').bind(t);
      return { sql: [inFondo(''), inFondo(testo)] };
    }
    if (r.op === 'aggiungi') {
      if (!testo) throw new Errore('Testo vuoto');
      if (!Number.isInteger(r.dopo)) throw new Errore('Operazione non valida');
      return { sql: [db.prepare('UPDATE valigia SET posizione = posizione + 1 WHERE posizione > ?').bind(r.dopo), db.prepare('INSERT INTO valigia (posizione, testo) VALUES (?, ?)').bind(r.dopo + 1, testo)] };
    }
    const prima = await trova(db, 'valigia', { posizione: r.riga, testo: r.vecchio }, TARDI('La lista è cambiata'));
    if (r.op === 'eliminaCategoria') { // il titolo (la riga data), le sue voci e la riga vuota che la separa
      const righe = (await db.prepare('SELECT * FROM valigia ORDER BY posizione').all()).results, i = righe.findIndex(x => x.id === prima.id);
      if (!prima.testo || (i > 0 && righe[i - 1].testo)) throw new Errore('Operazione non valida');
      let a = i, b = righe.findIndex((x, k) => k > i && !x.testo);
      if (b < 0) { b = righe.length - 1; if (a > 0) a--; } // era l'ultima: se ne va la riga vuota che la precede
      const via = righe.slice(a, b + 1);
      return { prima: via, sql: [...via.map(x => cancella(db, 'valigia', x.id)), db.prepare('UPDATE valigia SET posizione = posizione - ? WHERE posizione > ?').bind(via.length, righe[b].posizione)] };
    }
    if (r.op === 'elimina') return { prima, sql: [cancella(db, 'valigia', prima.id), db.prepare('UPDATE valigia SET posizione = posizione - 1 WHERE posizione > ?').bind(prima.posizione)] };
    if (r.op === 'modifica' && testo) return { prima, sql: [aggiorna(db, 'valigia', prima.id, { testo })] };
    throw new Errore('Operazione non valida');
  },

  async spesa(db, { vecchio, nuovo }) {
    if (nuovo && !nuovo.voce) throw new Errore('Serve una voce');
    serveChi(nuovo?.stato === 'Pagato', nuovo?.pagatoDa);
    const prima = vecchio && await trova(db, 'spese', { voce: vecchio.voce }, TARDI('Questa spesa è cambiata'));
    return { prima, sql: [cambia(db, 'spese', prima, nuovo && pulisci({ ...nuovo, persone: [].concat(nuovo.persone ?? []).join(', ') }, COL.spese))] };
  },

  async giorno(db, { data, dati: d = {} }) { // si cambiano solo i campi presenti
    const campi = ['cosa', 'dormiamo', 'solo'].filter(k => k in d), prima = await db.prepare('SELECT * FROM giorni WHERE data = ?').bind(String(data)).first();
    if (!prima) throw new Errore('Giorno non trovato: ricarica la pagina');
    if (!campi.length) throw new Errore('Operazione non valida');
    const n = pulisci(d, campi);
    return { prima, sql: [db.prepare(`UPDATE giorni SET ${campi.map(k => k + ' = ?')} WHERE data = ?`).bind(...campi.map(k => n[k]), data)] };
  },

  async auto(db, { vecchio, nuovo }) {
    if (nuovo && !nuovo.nome) throw new Errore('Serve un nome');
    serveChi(nuovo?.stato === 'Pagato', nuovo?.pagatoDa);
    const prima = vecchio && await trova(db, 'auto', { nome: vecchio.nome, modello: vecchio.modello }, TARDI('Questo veicolo è cambiato'));
    return { prima, sql: [cambia(db, 'auto', prima, nuovo && { ...pulisci(nuovo, COL.auto), persone: prima?.persone ?? '' })] };
  },

  async volo(db, { vecchio, nuovo }) { // un volo nuovo = una riga per passeggero
    if (nuovo && (!nuovo.data || !nuovo.da || !nuovo.a)) throw new Errore('Servono data, partenza e arrivo');
    serveChi(nuovo?.stato === 'Pagato', nuovo?.pagatoDa);
    if (vecchio) { const prima = await volo(db, vecchio); return { prima, sql: [cambia(db, 'voli', prima, nuovo && pulisci(nuovo, COL.voli))] }; }
    const chi = [].concat(nuovo?.passeggeri ?? []).filter(Boolean).slice(0, 20);
    if (!chi.length) throw new Errore('Scegli almeno un passeggero');
    return { sql: chi.map(passeggero => inserisci(db, 'voli', pulisci({ ...nuovo, passeggero }, COL.voli))) };
  },

  async carta(db, { vecchio, link }) { // il file lo salva in Drive lo script Google; qui arriva solo il link
    if (!/^https:\/\/(drive|docs)\.google\.com\//.test(link)) throw new Errore('Link non valido');
    const prima = await volo(db, vecchio);
    return { prima, sql: [aggiorna(db, 'voli', prima.id, { linkCarta: link })] };
  },

  async alloggio(db, { vecchio, nuovo: n }) {
    if (n && (!n.tappa || !n.arrivo || !n.partenza || n.partenza <= n.arrivo)) throw new Errore('Servono tappa e date (partenza dopo arrivo)');
    const prima = vecchio && await trova(db, 'alloggi', { tappa: vecchio.tappa, struttura: vecchio.struttura, arrivo: vecchio.arrivo, partenza: vecchio.partenza }, TARDI('Questo alloggio è cambiato'));
    if (!n) return { prima, sql: [cambia(db, 'alloggi', prima, null)] };
    serveChi(n.stato === 'Pagato' || Number(n.pagato) > 0, n.chi);
    const nuovo = pulisci(n, COL.alloggi.filter(k => k !== 'foto')), linkNuovo = nuovo.link !== (prima?.link ?? '');
    nuovo.persone = prima?.persone ?? ''; // il modulo non le chiede
    nuovo.foto = nuovo.link && !linkNuovo ? prima.foto : ''; // foto nuova solo se il link è cambiato (o manca)
    // il nome si prende dall'annuncio se manca, se è il nome della tappa o se il link è cambiato lasciando il nome com'era
    const nome = !nuovo.struttura || nuovo.struttura === nuovo.tappa || (linkNuovo && prima && nuovo.struttura === prima.struttura);
    if (nuovo.link && (nome || !nuovo.foto)) { // si aspetta l'annuncio al massimo 4 secondi (Booking 10); se non risponde si salva lo stesso
      let a = await leggiAnnuncio(nuovo.link).catch(() => ({}));
      if (!a.foto && linkNuovo && /^https:\/\/([\w-]+\.)*booking\.com\//.test(nuovo.link)) a = await daGoogle(nuovo.link).catch(() => a);
      if (nome && a.nome) nuovo.struttura = a.nome;
      nuovo.foto ||= a.foto || '';
    }
    return { prima, sql: [cambia(db, 'alloggi', prima, nuovo)] };
  }
};
const volo = (db, o) => trova(db, 'voli', { volo: o?.volo, data: o?.data, numero: o?.numero, passeggero: o?.passeggero }, TARDI('Questo volo è cambiato'));

// ---------- Annunci (Airbnb, Booking…): nome e foto che la pagina dichiara. Se non si trovano, vuoti.
const decodifica = s => s.replace(/&#x([\da-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16))).replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(x))
  .replace(/&([a-z])(acute|grave|circ|uml|tilde|cedil);/gi, (_, l, a) => (l + { acute: '\u0301', grave: '\u0300', circ: '\u0302', uml: '\u0308', tilde: '\u0303', cedil: '\u0327' }[a.toLowerCase()]).normalize('NFC')) // &eacute; = é
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
async function leggiAnnuncio(link) {
  if (!/^https:\/\/([\w-]+\.)*(airbnb\.[a-z.]{2,6}|booking\.com)\//.test(link)) return { nome: '', foto: '' }; // solo questi siti: il Worker non deve scaricare indirizzi qualsiasi
  const r = await fetch(link, { signal: AbortSignal.timeout(4000), headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', 'Accept-Language': 'it-IT,it' } });
  if (r.status !== 200) return { nome: '', foto: '', stato: r.status };
  let titolo = '', foto = '';
  await new HTMLRewriter().on('head > title', { text(t) { titolo += t.text; } })
    .on('meta[property="og:image"]', { element(e) { foto ||= e.getAttribute('content') || ''; } }).transform(r).arrayBuffer();
  const nome = decodifica(titolo).split(/\s[-–—|]\s/)[0].trim();
  return { nome: /^(airbnb|booking\.com)$/i.test(nome) ? '' : nome, foto: /^https:\/\//.test(foto) ? decodifica(foto) : '', stato: r.status };
}
async function daGoogle(link) {
  const a = await (await fetch(SCRIPT, { method: 'POST', body: JSON.stringify({ azione: 'annuncio', link }), signal: AbortSignal.timeout(10000) })).json();
  return { nome: decodifica(String(a.nome ?? '')), foto: /^https:\/\//.test(a.foto) ? a.foto : '' };
}

// ---------- Richieste
const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const rispondi = o => Response.json(o, { headers: CORS });
export default {
  async fetch(req, env) {
    const db = env.DB;
    try {
      if (req.method === 'GET') return rispondi(await dati(db));
      if (req.method !== 'POST') return new Response(null, { status: 405, headers: CORS });
      const testo = await req.text();
      if (testo.length > 100000) throw new Errore('Richiesta troppo grande');
      let r; try { r = JSON.parse(testo); } catch { throw new Errore('Richiesta non valida'); }
      if (!r || !Object.hasOwn(AZIONI, r.azione)) throw new Errore('Azione sconosciuta');
      if (r.azione in { spesa: 1, auto: 1, volo: 1, alloggio: 1 } && !r.vecchio && !r.nuovo) throw new Errore('Operazione non valida');
      const { sql, prima } = await AZIONI[r.azione](db, r);
      await db.batch([...sql, db.prepare('INSERT INTO modifiche (richiesta, prima) VALUES (?, ?)').bind(testo, prima ? JSON.stringify(prima) : '')]); // tutte o nessuna
      return rispondi({ ok: true, dati: await dati(db) });
    } catch (e) {
      if (!(e instanceof Errore)) console.error(e);
      if (req.method === 'GET') return new Response('Dati non disponibili', { status: 500, headers: CORS });
      return rispondi({ errore: e instanceof Errore ? e.message : 'Salvataggio non riuscito: riprova' });
    }
  }
};
