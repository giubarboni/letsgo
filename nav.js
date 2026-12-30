// Parti comuni a tutte le pagine: dati dal foglio, navbar, funzionamento offline.
const PAGES = [['mappa', 'index.html', 'Mappa'], ['voli', 'voli.html', 'Viaggio'], ['auto', 'auto.html', 'Auto'], ['dormire', 'dormire.html', 'Dormire'], ['budget', 'budget.html', 'Budget']];
const cur = document.body.dataset.page;

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// Dati del viaggio: stanno in un database Cloudflare e arrivano dalla sua API (cartella api/).
// Se c'è una copia salvata si parte subito da quella e, se qualcosa è cambiato, la pagina si ridisegna appena arriva
// la risposta (evento 'viaggio'). Senza copia (prima volta) si aspetta la rete.
const API = 'https://letsgo-api.hello-tomorrow.workers.dev';
// Viaggiatori di adesso: arrivano dai dati (questi valgono solo finché non arrivano). Chi è uscito resta in TUTTI: compare nelle spese già fatte.
let PERSONE = ['Giulio', 'Elena', 'Giada', 'Lollo'], TUTTI = PERSONE;
const leggiPersone = d => { if (d.viaggiatori) { TUTTI = d.viaggiatori.map(x => x.nome); PERSONE = d.viaggiatori.filter(x => !x.uscito).map(x => x.nome); } return d; };
const annuncia = d => dispatchEvent(new CustomEvent('viaggio', { detail: leggiPersone(d) }));
const viaggio = () => viaggio.p ||= (() => {
  let copia = null; try { copia = JSON.parse(localStorage.getItem('viaggio')); } catch {}
  const rete = fetch(API).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { try { localStorage.setItem('viaggio', JSON.stringify(d)); } catch {} return leggiPersone(d); });
  if (!copia) return rete;
  rete.then(d => { if (JSON.stringify(d) !== JSON.stringify(copia)) annuncia(d); }).catch(() => {});
  return Promise.resolve(leggiPersone(copia));
})();

// Scrittura: l'API risponde con i dati aggiornati e le pagine si ridisegnano. Serve la rete.
async function scrivi(azione, dati) {
  const r = await fetch(API, { method: 'POST', body: JSON.stringify({ azione, ...dati }) }).then(x => x.json()); // testo semplice: niente richiesta preliminare
  if (r.errore) throw new Error(r.errore);
  const d = r.dati;
  localStorage.setItem('viaggio', JSON.stringify(d));
  try { sessionStorage.removeItem('ricarica'); } catch {} // la mappa si ricarica subito (di solito al massimo una volta al minuto)
  annuncia(d);
}

// Chi sta usando l'app: si sceglie al primo accesso e resta su questo telefono. Si cambia dal badge "me" in Modifica viaggio.
const chiSono = () => { let n = null; try { n = localStorage.getItem('chiSono'); } catch {} return TUTTI.includes(n) ? n : null; };
const badgeMe = () => el('span', 'me', 'me');
function scegliChiSono() {
  const lista = el('div', 'opzioni'), attuale = chiSono();
  const scelgo = n => { localStorage.setItem('chiSono', n); chiudi(); dispatchEvent(new Event('chiSono')); };
  for (const n of PERSONE) { const b = el('button', 'opzione', n); b.type = 'button'; b.setAttribute('aria-pressed', n === attuale); b.onclick = () => scelgo(n); lista.append(b); }
  const altro = el('button', 'btn-testo', 'Il mio nome non c’è'); altro.type = 'button';
  altro.onclick = () => { chiudi(); formModale('Aggiungiti al viaggio', [['nome', 'Il tuo nome', 'text']], {}, async ({ nome }) => {
    await scrivi('viaggio', { entra: [nome] }); localStorage.setItem('chiSono', PERSONE.find(p => p.toLowerCase() === nome.toLowerCase())); dispatchEvent(new Event('chiSono')); }, null, ['nome']); };
  const chiudi = modale('Chi sei?', el('p', '', 'Così vedi per primi i tuoi biglietti e i tuoi conti.'), lista, altro);
  try { sessionStorage.setItem('chiSonoChiesto', 1); } catch {} // chi chiude senza scegliere lo rivede alla prossima apertura dell'app
}

// Modulo in finestra, uguale per tutte le schede. righe: [chiave, nome, tipo] oppure due insieme (stessa riga); tipo = text, url, date, number, time, textarea, una funzione (campo su misura: { nodo, leggi }),
// { altri: 'titolo', righe: [...] } (sezione chiusa), 'persone' (caselle, valore = lista) o una lista di scelte (menu). salva(valori) ed elimina() tornano una promessa: se falliscono, l'errore si legge nel modulo.
function formModale(titolo, righe, dato, salva, elimina, obbligatori = [], domanda = ['Eliminare definitivamente?', 'Se vuoi solo tenerne traccia, usa lo stato Cancellato.']) {
  const f = el('form', 'modulo'), leggi = {}, err = el('p', 'err'), az = el('div', 'azioni'), ok = el('button', 'btn primario', 'Salva'), ann = el('button', 'btn-testo', 'Annulla'); let chiudi;
  const campo = ([k, nome, tipo]) => {
    if (typeof tipo === 'function') { const c = tipo(); leggi[k] = c.leggi; return c.nodo; } // campo su misura
    if (tipo === 'persone') { // i viaggiatori di adesso, più chi è uscito ma c'è già in questa riga
      const w = el('div', 'persone'), cb = [...new Set([...PERSONE, ...dato[k] || []])].map(p => { const l = el('label', 'casella'), c = el('input'); c.type = 'checkbox'; c.checked = !dato[k] || dato[k].includes(p); c.value = p; l.append(c, p); w.append(l); return c; });
      leggi[k] = () => cb.filter(c => c.checked).map(c => c.value); const b = el('div', 'gruppo'); b.append(el('span', '', nome), w); return b;
    }
    const l = el('label', '', nome), i = Array.isArray(tipo) ? el('select') : tipo === 'textarea' ? el('textarea') : el('input'), v = dato[k] ?? '';
    if (Array.isArray(tipo)) for (const o of (tipo.includes(v) ? tipo : [v, ...tipo])) i.append(new Option(o || '—', o));
    else if (tipo === 'textarea') i.rows = 3;
    else { i.type = tipo; if (tipo === 'number') { i.step = '0.01'; i.min = '0'; i.inputMode = 'decimal'; } }
    i.value = v; i.required = obbligatori.includes(k); leggi[k] = () => i.value.trim(); l.append(i); return l;
  };
  for (const r of righe) { if (r.altri) { const d = el('details', 'altri'); d.append(el('summary', '', r.altri)); r.righe.forEach(x => { if (Array.isArray(x[0])) { const g = el('div', 'coppia'); x.forEach(y => g.append(campo(y))); d.append(g); } else d.append(campo(x)); }); f.append(d); } else if (Array.isArray(r[0])) { const g = el('div', 'coppia'); r.forEach(x => g.append(campo(x))); f.append(g); } else f.append(campo(r)); }
  ok.type = 'submit'; ann.type = 'button'; ann.onclick = () => chiudi(); // Annulla a sinistra, Salva (primario) a destra
  az.append(ann, ok);
  const vai = async fn => {
    err.textContent = ''; const b = [...az.children]; b.forEach(x => x.disabled = true); ok.textContent = 'Salvo…';
    try { await fn(); chiudi(); }
    catch (x) { err.textContent = x.message === 'Failed to fetch' ? 'Serve la rete per salvare' : x.message; b.forEach(y => y.disabled = false); ok.textContent = 'Salva'; }
  };
  f.onsubmit = e => { e.preventDefault(); vai(() => salva(Object.fromEntries(Object.entries(leggi).map(([k, g]) => [k, g()])))); };
  if (elimina) { const del = el('button', 'btn-testo', 'Elimina'); del.type = 'button'; del.onclick = async () => { if (await conferma(...domanda)) vai(elimina); }; del.style.marginRight = 'auto'; az.prepend(del); }
  f.append(err, az); chiudi = modale(titolo, f);
}

// Formati: "28 dic", "28–29 dic", "430,51 €", "6,5 h"
const GIORNO = d => new Date(d + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }).replace('.', '');
const INTERVALLO = (da, a) => da === a ? GIORNO(da) : da.slice(0, 7) === a.slice(0, 7) ? `${+da.slice(8)}–${GIORNO(a)}` : `${GIORNO(da)} – ${GIORNO(a)}`;
const EURO = v => typeof v === 'number' ? v.toLocaleString('it-IT', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €' : v;
const ORE = h => h === '' ? '' : String(h).replace('.', ',') + ' h';
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Dal programma (un giorno per riga) alle tappe: giorni consecutivi nello stesso posto.
const TIPI = { 'Natura': 'nat', 'Città / cultura': 'city', 'Costa': 'coast', 'Transito': 'transit' };
function tappe(d) {
  const out = [];
  out.vuoti = []; // giorni svuotati (senza tappa): una notte senza dove dormire è un errore da segnalare
  // Tappe di passaggio aggiunte dal sito: prima della tappa del giorno se quel giorno ci si arriva a dormire, se no dopo.
  const righe = [...d.giorni], notteDi = x => { const r = d.giorni.find(g => g[0] === x); return r ? slug(r[5] || r[1] || '') : ''; };
  for (const [data, nome] of d.passaggi || []) {
    let i = righe.findIndex(r => r[0] === data && !r.pass); if (i < 0) continue;
    const r = righe[i], arriva = r[1] && slug(r[1]) !== notteDi(DOPO(data, -1)) && slug(r[1]) === notteDi(data);
    if (!arriva) do i++; while (righe[i]?.pass && righe[i][0] === data);
    righe.splice(i, 0, Object.assign([data, nome, '', '', '', '', '', '', ''], { pass: true }));
  }
  // Gita da dove si resta a dormire (stesso posto la notte prima e quella dopo): il percorso ci torna.
  for (const data of new Set((d.passaggi || []).map(p => p[0]))) {
    const base = notteDi(data), i = righe.findLastIndex(r => r.pass && r[0] === data);
    if (i < 0 || !base || base !== notteDi(DOPO(data, -1))) continue;
    const r = d.giorni.find(g => g[0] === data);
    righe.splice(i + 1, 0, Object.assign([data, r[5] || r[1], '', '', '', '', '', '', ''], { pass: true, ritorno: true }));
  }
  for (const riga of righe) {
    const [data, nome, tipo, guida, cosa, dorm, stato, link, prezzo] = riga;
    if (!nome) { if (!dorm) out.vuoti.push({ data, notte: data < d.viaggio.ritorno }); continue; }
    let t = out.at(-1);
    if (!t || t.nome !== nome) out.push(t = { n: out.length + 1, nome, slug: slug(nome), tipo: TIPI[tipo] || 'city', guida, ll: (d.coordinate[nome] || '').split(',').map(Number), giorni: [], notti: 0 });
    const notte = !riga.pass && data < d.viaggio.ritorno; // l'ultimo giorno non ha notte
    t.giorni.push({ data, cosa, dorm, stato, link, prezzo, notte, pass: riga.pass });
  }
  // Notti per il segnaposto sulla mappa: ogni notte va al posto dove si dorme ("Dormiamo a", vuoto = la tappa del giorno).
  // Se il posto ricorre (Marrakech), alla sua ultima tappa iniziata entro quella data. Una tappa senza notti è "di passaggio".
  out.forEach(t => t.date = []);
  for (const r of d.giorni) {
    if (r[0] >= d.viaggio.ritorno || !(r[5] || r[1])) continue;
    const c = out.filter(t => t.slug === slug(r[5] || r[1])), t = c.filter(t => t.giorni[0].data <= r[0]).at(-1) || c[0] || out.find(t => t.giorni.some(g => g.data === r[0] && !g.pass));
    t?.date.push(r[0]);
  }
  out.forEach(t => t.date.sort());
  for (const t of out) {
    t.notti = t.date.length;
    const ultima = t.giorni.at(-1).data, dopo = t.date.length ? [...t.date].sort().at(-1) : null; // l'ultima notte finisce il giorno dopo
    t.da = [t.giorni[0].data, ...t.date].sort()[0];
    t.a = dopo ? new Date(new Date(dopo + 'T12:00').getTime() + 864e5).toISOString().slice(0, 10) : ultima;
  }
  // errore: la tappa che precede una notte vuota (o la prima, se la notte vuota è all'inizio) si colora di rosso
  const err = new Set(soste(d).filter(s => s.errore).flatMap(s => s.date)); // rosso: il segnaposto che ha le notti della sosta in errore
  for (const t of out) { t.errore = t.date.some(x => err.has(x)); t.aggiunta = t.giorni.some(g => g.pass); }
  return out;
}
// Soste: notti di fila nello stesso posto. Le notti sono fisse (i voli lo sono), i giorni stanno tra due notti:
// una sosta va dal giorno di arrivo a quello di partenza, e i giorni di confine compaiono in due soste.
// Un posto dove non si dorme (Casablanca, Gole del Todra) è solo un passaggio: non ha una sosta propria.
const DOPO = (x, n = 1) => { const y = new Date(x + 'T12:00'); y.setDate(y.getDate() + n); return y.toISOString().slice(0, 10); };
function soste(d) {
  const out = [], rit = d.viaggio.ritorno, righe = d.giorni;
  out.vuoti = []; // notti senza posto (riga svuotata)
  righe.forEach((r, i) => {
    if (r[0] >= rit) return;
    const nome = r[5] || r[1], p = out.at(-1);
    if (!nome) return out.vuoti.push(r[0]);
    if (p && p.slug === slug(nome) && p.date.at(-1) === righe[i - 1]?.[0]) p.date.push(r[0]);
    else out.push({ n: out.length + 1, nome, slug: slug(nome), date: [r[0]] });
  });
  for (const s of out) {
    s.notti = s.date.length; s.da = s.date[0]; s.a = DOPO(s.date.at(-1));
  }
  // un giorno di confine sta in tutte e due le soste, salvo che la colonna J ("Giorno solo a") nomini la vicina: allora sta solo lì
  for (const s of out) {
    const vicina = x => x === s.da ? out.find(u => u.a === x) : x === s.a ? out.find(u => u.da === x) : null;
    s.giorni = righe.filter(r => r[0] >= s.da && r[0] <= s.a && !(r[9] && slug(r[9]) !== s.slug && slug(r[9]) === vicina(r[0])?.slug))
      .map(r => ({ data: r[0], cosa: r[4], notte: r[0] < rit }));
  }
  for (const v of out.vuoti) { const s = out.filter(s => s.da < v).at(-1) || out[0]; if (s) s.errore = true; } // la sosta prima di una notte senza posto si colora di rosso
  return out;
}

// Soggiorni: notti consecutive nella stessa tappa e nella stessa struttura.
function soggiorni(d) {
  const out = [];
  for (const t of tappe(d)) for (const g of t.giorni) {
    if (!g.notte) continue;
    const s = out.at(-1);
    if (s && s.tappa === t.nome && s.struttura === g.dorm) { s.notti++; s.a = g.data; s.prezzo ||= g.prezzo; }
    else out.push({ tappa: t.nome, slug: t.slug, struttura: g.dorm, stato: g.stato, link: g.link, prezzo: g.prezzo, notti: 1, da: g.data, a: g.data });
  }
  return out;
}

// Alloggi dalla scheda Alloggi (una riga per prenotazione, anche più di una per notte).
// Nessuno spostamento automatico: il sito segnala soltanto.
//  - di troppo: alloggio Prenotato con almeno una notte fuori dalle notti della sua tappa (si guarda per nome della tappa)
//  - alternativa: due alloggi Prenotati sulle stesse notti della stessa tappa (non è un errore: serve per ricordare la scadenza)
//  - cancellati: fuori dall'elenco normale; contano solo per quanto è già stato pagato
// riga "da prenotare" senza nessun dato: nel sito è solo il segnaposto di una notte
// Stati di una spesa: "Pagato" è un "Prenotato" già saldato.
const STATI = ['Da prenotare', 'Prenotato', 'Pagato'];
const confermato = s => s === 'Prenotato' || s === 'Pagato';
const alloggioVuoto = v => v.stato === 'Da prenotare' && !v.foto && !v.link && !v.prezzo && !v.chi && !v.scadenza && !(v.struttura && v.struttura !== v.tappa);
function alloggi(d) {
  const notti = {};
  for (const t of tappe(d)) for (const x of t.date) (notti[t.slug] ||= new Set()).add(x);
  const giorni = (da, a) => { const out = []; for (let x = new Date(da + 'T12:00'), f = new Date(a + 'T12:00'); x < f; x.setDate(x.getDate() + 1)) out.push(x.toISOString().slice(0, 10)); return out; };
  const tutti = d.alloggi.filter(r => r[0] && r[3] && r[4]).map(([tappa, struttura, link, arrivo, partenza, , stato, prezzo, pagato, , chi, scadenza, foto, persone]) => {
    const date = giorni(arrivo, partenza), sl = slug(tappa), pag = stato === 'Pagato' && typeof prezzo === 'number' ? prezzo : typeof pagato === 'number' ? pagato : 0;
    return { tappa, slug: sl, struttura, link, foto, da: arrivo, a: partenza, notti: date.length, date, stato, prezzo, pagato: pag, chi, scadenza, persone: persone ? persone.split(', ') : [], // vuoto = tutti
      daPagare: typeof prezzo === 'number' ? prezzo - pag : '', fuori: date.filter(x => !notti[sl]?.has(x)) };
  });
  for (const v of tutti) if (alloggioVuoto(v)) v.fuori = []; // un segnaposto senza dati non è un alloggio da segnalare
  // "Da cancellare": prenotato per sicurezza. Non conta per notti, mappa e budget.
  const daCancellare = tutti.filter(v => v.stato === 'Da cancellare').sort((x, y) => (x.scadenza || '9').localeCompare(y.scadenza || '9'));
  for (const v of daCancellare) v.fuori = [];
  const attivi = tutti.filter(v => !['Cancellato', 'Da cancellare'].includes(v.stato)).sort((x, y) => x.da.localeCompare(y.da));
  for (const v of attivi) v.alternativa = !confermato(v.stato) ? [] : attivi.filter(w => w !== v && confermato(w.stato) && w.slug === v.slug && w.date.some(x => v.date.includes(x))).map(w => w.struttura || w.tappa);
  return { attivi, daCancellare, cancellati: tutti.filter(v => v.stato === 'Cancellato'), troppi: attivi.filter(v => v.fuori.length) };
}

// Descrizioni e foto delle tappe: dati/tappe.md (le cura chi gestisce il sito). Chiave: nome della tappa, senza accenti né parentesi.
const contenuti = () => contenuti.p ||= fetch('dati/tappe.md').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => {
  const out = {};
  for (const b of t.split(/^## /m).slice(1)) {
    const [head, ...rest] = b.split('\n'), body = rest.join('\n');
    const [sl, nome] = head.split(' — ');
    const sec = n => (body.split(new RegExp(`^### ${n}\\s*$`, 'm'))[1] || '').split(/^### /m)[0];
    const items = x => x.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2).trim());
    const foto = l => { const [src, cap, cred, url] = l.split(' | '); return { src, cap, cred, url }; };
    out[sl.trim()] = { nome: nome.trim(), desc: body.split(/^### /m)[0].trim(), foto: items(sec('Foto')).map(foto), alloggio: items(sec('Alloggio')).map(foto)[0] };
  }
  return out;
});

// Tappe senza sezione in dati/tappe.md: testo da Wikipedia e foto da Wikimedia Commons, cercati per coordinate.
// Il risultato resta sul telefono (se Wikipedia non risponde non si salva nulla e si riprova). Stessa forma di contenuti(): { desc, foto: [{ src, cap, cred, url }] }.
const memo = {};
const automatico = t => memo[t.slug] ||= (async () => {
  const k = 'wiki:' + t.slug;
  try { const c = JSON.parse(localStorage.getItem(k)); if (c) return c; } catch {}
  const [la, lo] = t.ll; if (!(la && lo)) return { desc: '', foto: [] };
  let ko = false; // l'API di Wikipedia a volte risponde "troppo occupata": si riprova, e se non va non si salva niente
  const pagine = async (host, p) => {
    for (let i = 0; i < 5; i++) try {
      const j = await fetch(`https://${host}/w/api.php?action=query&generator=geosearch&ggscoord=${la}|${lo}&format=json&origin=*&${p}`).then(r => r.json());
      if (!j.error) return Object.values(j.query?.pages || {});
      await new Promise(r => setTimeout(r, 1000 * (i + 1)));
    } catch {}
    ko = true; return [];
  };
  const [wiki, commons] = await Promise.all([
    pagine('it.wikipedia.org', 'ggsradius=10000&ggslimit=10&prop=extracts|pageimages&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=800'),
    pagine('commons.wikimedia.org', 'ggsnamespace=6&ggsradius=3000&ggslimit=50&prop=imageinfo&iiprop=url|extmetadata|mime|size&iiurlwidth=800')]);
  // Il testo si accetta solo se il titolo dell'articolo è la tappa (meglio nessun testo che quello sbagliato).
  const p = wiki.sort((a, b) => a.index - b.index).find(w => slug(w.title) === t.slug) || wiki.find(w => slug(w.title).length > 3 && t.slug.includes(slug(w.title)));
  const testo = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.trim();
  // solo foto grandi e orizzontali: le altre sono spesso scansioni d'archivio
  const foto = commons.filter(c => { const i = c.imageinfo?.[0]; return i?.mime === 'image/jpeg' && i.extmetadata.LicenseShortName && i.width >= 1600 && i.width / i.height >= 1.3; }).slice(0, 3).map(c => {
    const i = c.imageinfo[0], m = i.extmetadata;
    return { src: i.thumburl, cap: c.title.replace(/^File:|\.jpe?g$|\s*-?\s*panoramio.*$/gi, '').replace(/_/g, ' '), cred: `${testo(m.Artist?.value) || 'Wikimedia Commons'} · ${m.LicenseShortName.value}`, url: i.descriptionurl };
  });
  if (/\.jpe?g/i.test(p?.thumbnail?.source)) foto.unshift({ src: p.thumbnail.source, cap: p.title, cred: 'Wikipedia', url: `https://it.wikipedia.org/?curid=${p.pageid}` });
  const out = { desc: (p?.extract || '').replace(/\s*\([^)]*\)/g, '').split('\n')[0], foto };
  if (ko) delete memo[t.slug]; else try { localStorage.setItem(k, JSON.stringify(out)); } catch {}
  return out;
})();

// Icone Material Symbols: vuote per le sezioni, piene per quella attuale. Salvate qui per funzionare anche offline.
const MONETA = 'M480-120a360 360 0 1 0 0-720 360 360 0 0 0 0 720Zm0-60a300 300 0 1 1 0-600 300 300 0 0 1 0 600Z', BARRE = 'M330-520h300v-50H330Zm0 120h300v-50H330Z'; // moneta con due barre (budget)
const ICONE = {
  budget: [MONETA + BARRE, 'M480-120a360 360 0 1 0 0-720 360 360 0 0 0 0 720Z' + BARRE],
  mappa: ['m612-120-263-93-179 71q-17 9-33.5-1T120-173v-558q0-13 7.5-23t19.5-15l202-71 263 92 178-71q17-8 33.5 1.5T840-788v565q0 11-7.5 19T814-192l-202 72Zm-34-75v-505l-196-66v505l196 66Zm60 0 142-47v-512l-142 54v505Zm-458-12 142-54v-505l-142 47v512Zm458-493v505-505Zm-316-66v505-505Z', 'm612-120-263-93-179 71q-17 9-33.5-1T120-173v-558q0-13 7.5-23t19.5-15l202-71 263 92 178-71q17-8 33.5 1.5T840-788v565q0 11-7.5 19T814-192l-202 72Zm-34-75v-505l-196-66v505l196 66Z'],
  voli: ['M285-80v-83l124-86v-172L80-288v-102l329-231v-188q0-29 21-50t50-21q29 0 50 21t21 50v188l329 231v102L551-421v172l123 86v83l-194-59-195 59Z', 'M285-80v-83l124-86v-172L80-288v-102l329-231v-188q0-29 21-50t50-21q29 0 50 21t21 50v188l329 231v102L551-421v172l123 86v83l-194-59-195 59Z', true], // l'aereo è una sagoma piena: la versione vuota è lo stesso disegno solo a contorno
  auto: ['M200-204v54q0 12.75-8.62 21.37Q182.75-120 170-120h-20q-12.75 0-21.37-8.63Q120-137.25 120-150v-324l85-256q5-14 16.5-22t26.5-8h464q15 0 26.5 8t16.5 22l85 256v324q0 12.75-8.62 21.37Q822.75-120 810-120h-21q-13 0-21-8.63-8-8.62-8-21.37v-54H200Zm3-330h554l-55-166H258l-55 166Zm-23 60v210-210Zm105.76 160q23.24 0 38.74-15.75Q340-345.5 340-368q0-23.33-15.75-39.67Q308.5-424 286-424q-23.33 0-39.67 16.26Q230-391.47 230-368.24q0 23.24 16.26 38.74 16.27 15.5 39.5 15.5ZM675-314q23.33 0 39.67-15.75Q731-345.5 731-368q0-23.33-16.26-39.67Q698.47-424 675.24-424q-23.24 0-38.74 16.26-15.5 16.27-15.5 39.5 0 23.24 15.75 38.74Q652.5-314 675-314Zm-495 50h600v-210H180v210Z', 'M200-204v54q0 12.75-8.62 21.37Q182.75-120 170-120h-20q-12.75 0-21.37-8.63Q120-137.25 120-150v-324l85-256q5-14 16.5-22t26.5-8h464q15 0 26.5 8t16.5 22l85 256v324q0 12.75-8.62 21.37Q822.75-120 810-120h-21q-12.75 0-21.37-8.63Q759-137.25 759-150v-54H200Zm3-330h554l-55-166H258l-55 166Zm82.76 220q23.24 0 38.74-15.75Q340-345.5 340-368q0-23.33-15.75-39.67Q308.5-424 286-424q-23.33 0-39.67 16.26Q230-391.47 230-368.24q0 23.24 16.26 38.74 16.27 15.5 39.5 15.5ZM675-314q23.33 0 39.67-15.75Q731-345.5 731-368q0-23.33-16.26-39.67Q698.47-424 675.24-424q-23.24 0-38.74 16.26-15.5 16.27-15.5 39.5 0 23.24 15.75 38.74Q652.5-314 675-314Z'],
  dormire: ['M80-200v-255q0-25 10-47t30-36v-116q0-45 30.5-75.5T226-760h180q22 0 41 10t33 27q14-17 32.5-27t40.5-10h180q45 0 76 30.5t31 75.5v116q20 14 30 36t10 47v255h-60v-80H140v80H80Zm430-355h270v-99q0-20-13.5-33T733-700H550q-17 0-28.5 14T510-654v99Zm-330 0h270v-99q0-18-11.5-32T410-700H226q-19 0-32.5 13.5T180-654v99Zm-40 215h680v-115q0-17-11.5-28.5T780-495H180q-17 0-28.5 11.5T140-455v115Zm680 0H140h680Z', 'M80-200v-255q0-25 10-47t30-36v-116q0-45 30.5-75.5T226-760h180q22 0 41 10t33 27q14-17 32.5-27t40.5-10h180q45 0 76 30.5t31 75.5v116q20 14 30 36t10 47v255h-60v-80H140v80H80Zm430-355h270v-99q0-20-13.5-33T733-700H550q-17 0-28.5 14T510-654v99Zm-330 0h270v-99q0-18-11.5-32T410-700H226q-19 0-32.5 13.5T180-654v99Z'],
  valigia: ['M260-120q-24.75 0-42.37-17.63Q200-155.25 200-180v-480q0-24.75 17.63-42.38Q235.25-720 260-720h105v-100q0-24.75 17.63-42.38Q400.25-880 425-880h110q24.75 0 42.38 17.62Q595-844.75 595-820v100h105q24.75 0 42.38 17.62Q760-684.75 760-660v480q0 24.75-17.62 42.37Q724.75-120 700-120q0 17-11.5 28.5T660-80q-17 0-28.5-11.5T620-120H340q0 17-11.5 28.5T300-80q-17 0-28.5-11.5T260-120Zm0-60h440v-480H260v480Zm105-60h60v-360h-60v360Zm170 0h60v-360h-60v360ZM425-720h110v-100H425v100Zm55 300Z', 'M260-120q-24.75 0-42.37-17.63Q200-155.25 200-180v-480q0-24.75 17.63-42.38Q235.25-720 260-720h105v-100q0-24.75 17.63-42.38Q400.25-880 425-880h110q24.75 0 42.38 17.62Q595-844.75 595-820v100h105q24.75 0 42.38 17.62Q760-684.75 760-660v480q0 24.75-17.62 42.37Q724.75-120 700-120q0 17-11.5 28.5T660-80q-17 0-28.5-11.5T620-120H340q0 17-11.5 28.5T300-80q-17 0-28.5-11.5T260-120Zm105-120h60v-360h-60v360Zm170 0h60v-360h-60v360ZM425-720h110v-100H425v100Z']
};
const INFO = 'M453-280h60v-240h-60v240Zm50.5-323.2q9.5-9.2 9.5-22.8 0-14.45-9.48-24.22-9.48-9.78-23.5-9.78t-23.52 9.78Q447-640.45 447-626q0 13.6 9.48 22.8 9.48 9.2 23.5 9.2t23.52-9.2ZM480.27-80q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Zm.23-60Q622-140 721-239.5t99-241Q820-622 721.19-721T480-820q-141 0-240.5 98.81T140-480q0 141 99.5 240.5t241 99.5Zm-.5-340Z'; // icona "info"
const iconaSvg = (d, size = 24) => `<svg viewBox="0 -960 960 960" width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;

// Finestra con titolo e contenuto (si chiude con ×, tocco fuori o Esc).
function modale(titolo, ...nodi) {
  // Titolo e × restano fermi in alto; il contenuto scorre sotto e svanisce in un gradiente (stile.css)
  const ov = el('div', 'dlg-ov'), box = el('div', 'dlg'), head = el('div', 'dlg-head'), corpo = el('div', 'dlg-corpo'), x = el('button', 'dlg-x');
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); x.type = 'button'; x.setAttribute('aria-label', 'Chiudi');
  x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z"/></svg>';
  const chiudi = () => { ov.remove(); removeEventListener('keydown', esc); chiudi.dopo?.(); }, esc = e => { if (e.key === 'Escape' && ov === [...document.querySelectorAll('.dlg-ov')].at(-1)) chiudi(); }; // con due finestre aperte, solo quella davanti
  x.onclick = chiudi; ov.onclick = e => { if (e.target === ov) chiudi(); }; addEventListener('keydown', esc);
  head.append(el('h2', '', titolo), x); corpo.append(...nodi); box.append(head, corpo); ov.append(box); document.body.append(ov);
  return chiudi;
}

// Conferma nel nostro stile (al posto di confirm del browser): ritorna una promessa, true se si conferma. Esc, × e clic fuori valgono come Annulla.
function conferma(titolo, testo, azione = 'Elimina') {
  return new Promise(ris => {
    const p = el('p', '', testo), az = el('div', 'azioni'), ok = el('button', 'btn primario pericolo', azione), ann = el('button', 'btn-testo', 'Annulla');
    ok.type = ann.type = 'button'; az.append(ann, ok); p.style.marginBottom = '16px';
    const chiudi = modale(titolo, p, az); let fatto = false;
    const fine = v => { if (!fatto) { fatto = true; ris(v); } };
    chiudi.dopo = () => fine(false); ann.onclick = () => chiudi(); ok.onclick = () => { fine(true); chiudi(); };
  });
}

// Avviso nel nostro stile (al posto di alert del browser).
function avviso(titolo, testo) {
  const p = el('p', '', testo), az = el('div', 'azioni'), ok = el('button', 'btn primario', 'Ok'); ok.type = 'button'; p.style.marginBottom = '16px'; az.append(ok);
  const chiudi = modale(titolo, p, az); ok.onclick = () => chiudi();
}

// Barra in alto con una icona per sezione, uguale su tutte le pagine.
const navbar = el('nav', 'navbar'); navbar.setAttribute('aria-label', 'Sezioni');
const icona = id => {
  const [vuota, piena, contorno] = ICONE[id], attuale = id === cur, linea = contorno && !attuale;
  return `<svg viewBox="0 -960 960 960" width="24" height="24" fill="${linea ? 'none' : 'currentColor'}"${linea ? ' stroke="currentColor" stroke-width="55" stroke-linejoin="round"' : ''}><path d="${attuale ? piena : vuota}"/></svg>`;
};
navbar.innerHTML = PAGES.map(([id, href, nome]) => `<a href="${href}" title="${nome}" aria-label="${nome}"${id === cur ? ' aria-current="page"' : ''}>${icona(id)}</a>`).join('');
document.body.prepend(navbar);
// Titolo della pagina (la mappa ha quello del pannello).
if (cur !== 'mappa') document.querySelector('.page').prepend(el('h1', 'ptitle', PAGES.find(p => p[0] === cur)[2]));

const root = document.getElementById('root');
// Tab della sezione Viaggio: Voli e Bus stanno in voli.html (il cancelletto dice quale), la Valigia in valigia.html.
const tabViaggio = attiva => {
  const t = el('nav', 'tabs'); t.setAttribute('aria-label', 'Viaggio');
  for (const [n, href] of [['Voli', 'voli.html#voli'], ['Bus', 'voli.html#bus'], ['Valigia', 'valigia.html']]) {
    const a = el('a', '', n); a.href = href; if (n === attiva) a.setAttribute('aria-current', 'page'); t.append(a);
  }
  return t;
};
// Bottone "+ Aggiungi …" (testo blu); nelPannello = nel titolo della pagina, a destra (si rimpiazza quando la pagina si ridisegna)
const MATITA = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const aggiungi = (label, click) => { const b = el('button', 'btn-testo'); b.type = 'button'; b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>'; b.append(label); b.onclick = click; return b; };
const aggiungiNelTitolo = b => { const t = document.querySelector('.ptitle'); t.querySelector('.btn-testo')?.remove(); t.classList.add('con-azione'); t.append(b); };
// Bottoni di una scheda: senza link (documento non ancora caricato) restano disattivati.
const bottoni = (act, lista) => { for (const [l, u] of lista) {
  const b = u ? el('a', 'btn', l) : el('button', 'btn', l);
  if (u) { b.href = u; b.target = '_blank'; b.rel = 'noopener'; } else { b.type = 'button'; b.disabled = true; b.title = 'Non ancora disponibile'; }
  act.append(b);
} };
// Disegna la pagina con i dati del viaggio; se non arrivano e non c'è una copia, lo dice.
const pagina = disegna => {
  let d;
  const ridisegna = () => { if (d) { root.replaceChildren(...root.querySelectorAll('.ptitle')); disegna(d); } }; // il titolo resta
  viaggio().then(x => disegna(d ||= x)).catch(() => root.append(el('p', 'intro', 'Dati non disponibili.')));
  addEventListener('viaggio', e => { d = e.detail; ridisegna(); });
  addEventListener('chiSono', ridisegna);
};
viaggio().then(() => { let chiesto; try { chiesto = sessionStorage.getItem('chiSonoChiesto'); } catch {} if (!chiSono() && !chiesto) scegliChiSono(); }).catch(() => {});

// Offline: dopo la prima apertura con rete il sito resta sul telefono (sw.js).
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active.postMessage('foto')).catch(() => {});

const CAMPI_VOLO = ['volo', 'data', 'da', 'a', 'numero', 'oraP', 'oraA', 'stato', 'prezzo', 'linkCarta', 'linkInfo', 'bagagli', 'infoBagagli', 'passeggero', 'pagatoDa', 'prenotazione'];
function moduloVolo(riga, tipo = 'Andata') {
  const dato = riga ? Object.fromEntries(CAMPI_VOLO.map((k, i) => [k, riga[i]])) : { volo: tipo, stato: 'Da prenotare' };
  const righe = [['volo', 'Tipo', ['Andata', 'Ritorno', 'Altro', 'Bus']], riga ? ['passeggero', 'Passeggero', PERSONE] : ['passeggeri', 'Passeggeri', 'persone'], ['data', 'Data', 'date'], [['da', 'Da', 'text'], ['a', 'A', 'text']], ['numero', 'Numero volo', 'text'], ['prenotazione', 'Numero di prenotazione', 'text'], [['oraP', 'Ora partenza', 'time'], ['oraA', 'Ora arrivo', 'time']], ['stato', 'Stato', STATI], ['pagatoDa', 'Pagato da (obbligatorio se Pagato)', ['', ...PERSONE]], ['prezzo', 'Prezzo (€)', 'number'], ['linkCarta', 'Link carta d’imbarco', 'url'], ['linkInfo', 'Link maggiori informazioni', 'url'], ['bagagli', 'Bagagli (n.)', 'number'], ['infoBagagli', 'Info bagagli, una per riga', 'textarea']];
  const vecchio = riga ? { volo: riga[0], data: riga[1], numero: riga[4], passeggero: riga[13] } : null;
  formModale(riga ? 'Modifica biglietto' : 'Aggiungi biglietto', righe, dato, nuovo => scrivi('volo', { vecchio, nuovo }), riga && (() => scrivi('volo', { vecchio, nuovo: null })), ['data', 'da', 'a']);
}
// Aggiungere (riga assente) o modificare un veicolo: scrive nel database tramite scrivi() (nav.js). Giorni, prezzo al giorno e a persona li calcola l'API.
const CAMPI_AUTO = ['nome', 'modello', 'totale', 'stato', 'link', 'ritiro', 'riconsegna', null, null, null, 'posti', 'bagagli', 'cambio', 'clima', 'franchigia', 'cauzione', 'pagatoDa'];
function moduloAuto(riga) {
  const dato = riga ? Object.fromEntries(CAMPI_AUTO.map((k, i) => [k, riga[i]])) : { stato: 'Da prenotare' };
  const righe = [['nome', 'Nome (es. Auto 2, Quad)', 'text'], ['modello', 'Modello e noleggiatore', 'textarea'], ['stato', 'Stato', STATI], ['pagatoDa', 'Pagato da (obbligatorio se Pagato)', ['', ...PERSONE]], ['totale', 'Totale noleggio (€)', 'number'], ['link', 'Link maggiori informazioni', 'url'], ['ritiro', 'Ritiro (data, ora, luogo)', 'text'], ['riconsegna', 'Riconsegna', 'text'], [['posti', 'Posti', 'number'], ['bagagli', 'Bagagli', 'text']], [['cambio', 'Cambio (M/A)', ['', 'M', 'A']], ['clima', 'Clima', 'text']], [['franchigia', 'Franchigia (€)', 'number'], ['cauzione', 'Cauzione (€)', 'number']]];
  const vecchio = riga ? { nome: riga[0], modello: riga[1] } : null;
  formModale(riga ? 'Modifica veicolo' : 'Aggiungi veicolo', righe, dato, nuovo => scrivi('auto', { vecchio, nuovo }), riga && (() => scrivi('auto', { vecchio, nuovo: null })), ['nome']);
}
// Aggiungere (v assente) o modificare un alloggio: scrive nel database tramite scrivi() (nav.js).
function moduloAlloggio(d, v, base = {}) {
  const nomi = [...new Set(soste(d).map(t => t.nome))], dato = { tappa: v?.tappa ?? base.tappa, struttura: v?.struttura, link: v?.link, arrivo: v?.da ?? base.arrivo, partenza: v?.a ?? base.partenza, stato: v?.stato ?? 'Da prenotare', prezzo: v?.prezzo, pagato: v?.pagato || '', chi: v?.chi, scadenza: v?.scadenza };
  const tappaCampo = ['tappa', 'Tappa', nomi], fissa = v || base.tappa; // la tappa si chiede solo se non è già nota
  const righe = [...(fissa ? [] : [tappaCampo]), ['link', 'Link (Airbnb, Booking…)', 'url'], [['arrivo', 'Arrivo', 'date'], ['partenza', 'Partenza', 'date']], ['stato', 'Stato', [...STATI, 'Da cancellare', 'Cancellato']], ['chi', 'Chi ha prenotato e paga', ['', ...PERSONE]],
    { altri: 'Altri dettagli', righe: [['struttura', 'Nome alloggio (se vuoto, quello dell’annuncio)', 'text'], [['prezzo', 'Prezzo totale (€)', 'number'], ['pagato', 'Pagato (€)', 'number']], ['scadenza', 'Cancellazione gratuita fino al', 'date']] }];
  const vecchio = v ? { tappa: v.tappa, struttura: v.struttura, arrivo: v.da, partenza: v.a } : null;
  formModale(v ? 'Modifica alloggio' : base.tappa ? 'Aggiungi notte' : 'Aggiungi alloggio', righe, dato, nuovo => {
    if (nuovo.partenza <= nuovo.arrivo) throw new Error('La partenza deve essere dopo l’arrivo');
    return scrivi('alloggio', { vecchio, nuovo: { tappa: dato.tappa, ...nuovo } }); // la tappa nota non è nel modulo
  }, null, ['tappa', 'arrivo', 'partenza']); // niente Elimina qui: l'icona sta sulla scheda in Dormire
}

// Quello che si vede solo aprendo la card: pagamenti, chi ha prenotato, scadenza, alternativa.
const dettagliAlloggio = v => [
  v.stato !== 'Da prenotare' && v.daPagare !== undefined && typeof v.prezzo === 'number' ? `Pagato ${EURO(v.pagato)} · Da pagare ${EURO(v.daPagare)}` : '',
  v.chi ? `Prenotato da ${v.chi}` : '',
  v.scadenza && v.stato !== 'Da cancellare' ? `Cancellazione gratuita fino al ${GIORNO(v.scadenza)}` : '',
  v.alternativa?.length ? `In alternativa a ${v.alternativa.join(', ')}` : ''
].filter(Boolean);
const matitaAlloggio = () => { const b = el('button', 'stay-mod'); b.type = 'button'; b.setAttribute('aria-label', 'Modifica alloggio'); b.innerHTML = MATITA; return b; };
const cestinoAlloggio = v => {
  const b = el('button', 'stay-mod elimina'); b.type = 'button'; b.setAttribute('aria-label', 'Elimina alloggio'); b.innerHTML = iconaCestino;
  b.onclick = async () => {
    if (!await conferma('Eliminare definitivamente?', 'Se vuoi solo tenerne traccia, usa lo stato Cancellato.')) return;
    b.disabled = true;
    scrivi('alloggio', { vecchio: { tappa: v.tappa, struttura: v.struttura, arrivo: v.da, partenza: v.a }, nuovo: null }).catch(e => { b.disabled = false; avviso('Alloggio non eliminato', e.message === 'Failed to fetch' ? 'Serve la rete per salvare' : e.message); });
  };
  return b;
};
const iconaCestino = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
// Scheda di un alloggio: la stessa nella pagina Dormire e nei blocchi notte della mappa. prima() gira prima di aprire il modulo.
function schedaAlloggio(v, foto, d, prima) {
  const nome = v.struttura && v.struttura !== v.tappa ? v.struttura : 'Alloggio da scegliere', via = v.stato === 'Da cancellare', a = el('article', via || v.fuori?.length ? 'stay troppo' : 'stay'), extra = dettagliAlloggio(v);
  a.innerHTML = `
    <div class="stay-top"><div class="stay-txt"><div class="stay-head"><span>${v.tappa}</span><div class="stay-actions"></div></div><b title="${nome}">${nome}</b><span>${INTERVALLO(v.da, v.a)}</span>${via && v.scadenza ? `<strong class="stay-entro">Cancella entro il ${GIORNO(v.scadenza)}</strong>` : ''}</div>
    <div class="stay-photo"><span class="stato ${confermato(v.stato) ? 'ok' : via ? 'avviso' : ''}">${v.stato}</span>${foto ? `<img src="${foto}" alt="" loading="lazy">` : ''}</div></div>`;
  const az = a.querySelector('.stay-actions'), m = matitaAlloggio(); m.onclick = () => { prima?.(); moduloAlloggio(d, v); }; az.append(m);
  if (v.link) { // tutta la card porta all'annuncio; il titolo è il link vero (tastiera e lettori di schermo)
    const l = el('a', '', nome); l.href = v.link; l.target = '_blank'; l.rel = 'noopener'; a.querySelector('b').replaceChildren(l); a.classList.add('link');
    a.onclick = e => { if (!e.target.closest('a, button, .stay-more')) l.click(); };
    const go = el('button', 'stay-mod'); go.type = 'button'; go.setAttribute('aria-label', 'Apri annuncio'); go.innerHTML = iconaSvg('m242-246-42-42 412-412H234v-60h480v480h-60v-378L242-246Z', 18); go.onclick = () => l.click(); az.append(go);
  }
  if (extra.length) { // chiusa resta solo l'essenziale
    const piu = el('div', 'stay-more'), apri = el('button', 'btn stay-apri', 'Mostra dettagli'); piu.hidden = true; extra.forEach(t => piu.append(el('div', '', t)));
    apri.type = 'button'; apri.setAttribute('aria-expanded', 'false');
    apri.onclick = () => { piu.hidden = !piu.hidden; apri.setAttribute('aria-expanded', !piu.hidden); apri.textContent = piu.hidden ? 'Mostra dettagli' : 'Nascondi dettagli'; };
    a.querySelector('.stay-txt').append(piu, apri);
  }
  return a;
}
