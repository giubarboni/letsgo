// LetsGo: script del foglio. Una volta sola: Estensioni > Apps Script, incolla tutto (sostituisce il codice precedente), salva.
// 1) Funzioni usate dal foglio: COORD(luogo) e GUIDA(da; a).
// 2) Applicazione web: passa al sito solo le schede e le colonne elencate qui sotto. Tutto il resto del foglio resta privato.

function COORD(luogo) {
  if (!luogo) return '';
  const cache = CacheService.getScriptCache(), chiave = 'c:' + luogo, salvato = cache.get(chiave);
  if (salvato) return salvato;
  const r = Maps.newGeocoder().geocode(luogo).results[0];
  if (!r) return '';
  const v = r.geometry.location.lat.toFixed(4) + ',' + r.geometry.location.lng.toFixed(4);
  cache.put(chiave, v, 21600);
  return v;
}

function GUIDA(da, a) {
  if (!da || !a) return '';
  const cache = CacheService.getScriptCache(), chiave = 'g:' + da + '>' + a, salvato = cache.get(chiave);
  if (salvato) return Number(salvato);
  const rotta = Maps.newDirectionFinder().setOrigin(da).setDestination(a)
    .setMode(Maps.DirectionFinder.Mode.DRIVING).getDirections().routes[0];
  if (!rotta) return '';
  const ore = Math.round(rotta.legs[0].duration.value / 1800) / 2;
  cache.put(chiave, String(ore), 21600);
  return ore;
}

// Cosa legge il sito (nient'altro): Viaggio B2:B6, Programma A:J, Voli A:N, Auto A:P, Valigia A, Alloggi A:M, Spese A:D.
function datiViaggio() {
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone();
  const leggi = (scheda, colonne) => ss.getSheetByName(scheda).getRange(1, 1, ss.getSheetByName(scheda).getLastRow(), colonne).getValues().slice(1);
  const val = v => v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v;
  const righe = (scheda, colonne) => leggi(scheda, colonne).filter(r => r.some(c => c !== '')).map(r => r.map(val));
  const viaggio = ss.getSheetByName('Viaggio').getRange('B2:B6').getValues().map(r => val(r[0]));
  const giorni = righe('Programma', 10).filter(r => r[0] !== '');
  const paese = viaggio[3];
  const coordinate = {};
  giorni.forEach(g => { if (g[1] && !(g[1] in coordinate)) coordinate[g[1]] = COORD(g[1] + ', ' + paese); });
  const valigia = ss.getSheetByName('Valigia').getRange(1, 1, ss.getSheetByName('Valigia').getLastRow(), 1).getValues().map(r => r[0]);
  const uscita = {
    viaggio: { partenza: viaggio[0], ritorno: viaggio[1], persone: viaggio[2], paese: paese, cittaPartenza: viaggio[4] },
    giorni, coordinate,
    voli: righe('Voli', 14), auto: righe('Auto', 16), valigia,
    alloggi: ss.getSheetByName('Alloggi') ? righe('Alloggi', 13) : [],
    spese: ss.getSheetByName('Spese') ? righe('Spese', 4) : []
  };
  return uscita;
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify(datiViaggio())).setMimeType(ContentService.MimeType.JSON);
}

// Scrittura dal sito. Nessun codice: chi conosce l'indirizzo dello script può scrivere (l'indirizzo sta nel repository).
// Schede: Alloggi, Valigia, Voli (un volo per riga e per passeggero) e Auto. Programma: azione "giorno" (una notte = una riga, si ritrova per data). Alloggi: azione "alloggio" con vecchio (riga com'era, null se nuova) e nuovo (riga come deve diventare, null per eliminare).
const CARTE = '1g4AyFLnf59Fs9Qtr6UAlALL4DzNMAF3z'; // cartella Drive delle carte d'imbarco (condivisa solo con chi viaggia)
const COL_VOLI = ['volo', 'data', 'da', 'a', 'numero', 'oraP', 'oraA', 'stato', 'prezzo', 'linkCarta', 'linkInfo', 'bagagli', 'infoBagagli', 'passeggero'];
const COL_GIORNO = { tappa: 2, tipo: 3, cosa: 5, dormiamo: 6, stato: 7, link: 8, prezzo: 9, solo: 10 }; // numero di colonna di Programma; Data (A) e Guida (D) sono formule e non si toccano. J (solo) = "Giorno solo a": un giorno di confine tolto da una delle due tappe
const COL_AUTO = ['nome', 'modello', 'totale', 'stato', 'link', 'ritiro', 'riconsegna', null, null, null, 'posti', 'bagagli', 'cambio', 'clima', 'franchigia', 'cauzione']; // null = formule (giorni, prezzo al giorno, a persona)
const COL_ALLOGGI = ['tappa', 'struttura', 'link', 'arrivo', 'partenza', null, 'stato', 'prezzo', 'pagato', null, 'chi', 'scadenza']; // la colonna M (Foto) si riempie da sola dal link // null = formule del foglio, non si toccano

// Foto di copertina di un annuncio (Airbnb, Booking…): l'immagine che la pagina dichiara per le anteprime. Se non si trova, vuoto.
function fotoDaLink(link) {
  if (!/^https?:\/\//.test(link)) return '';
  try {
    const h = UrlFetchApp.fetch(link, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15' } }).getContentText();
    const m = h.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/);
    return m ? m[1].replace(/&amp;/g, '&') : '';
  } catch (x) { return ''; }
}
// Nome dell'annuncio (Airbnb, Booking…): il titolo della pagina prima del primo " - " o " – ". Se non si trova, vuoto.
function nomeDaLink(link) {
  if (!/^https?:\/\//.test(link)) return '';
  try {
    const h = UrlFetchApp.fetch(link, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15' } }).getContentText();
    const m = h.match(/<title[^>]*>([^<]+)<\/title>/);
    const t = m ? m[1].replace(/&amp;/g, '&').replace(/&#x27;|&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').split(/\s[-–—|]\s/)[0].trim() : '';
    return /^(airbnb|booking\.com)$/i.test(t) ? '' : t;
  } catch (x) { return ''; }
}
// Da lanciare a mano una volta dall'editor per riempire il nome degli alloggi che hanno un link ma nessun nome (o il nome della tappa).
function riempiNomi() {
  const s = SpreadsheetApp.getActive().getSheetByName('Alloggi'), n = s.getLastRow() - 1;
  if (n < 1) return;
  s.getRange(2, 1, n, 3).getValues().forEach((r, i) => { if (r[2] && (!r[1] || r[1] === r[0])) { const nome = nomeDaLink(r[2]); if (nome) s.getRange(i + 2, 2).setValue(nome); } });
}
// Da lanciare a mano una volta dall'editor per riempire la foto degli alloggi già nel foglio (poi ci pensa il salvataggio dal sito).
function riempiFoto() {
  const s = SpreadsheetApp.getActive().getSheetByName('Alloggi'), n = s.getLastRow() - 1;
  if (n < 1) return;
  s.getRange(2, 3, n, 1).getValues().forEach((r, i) => { if (r[0] && !s.getRange(i + 2, 13).getValue()) s.getRange(i + 2, 13).setValue(fotoDaLink(r[0])); });
}

// Dal 24 dic 2026 i dati stanno su Cloudflare (letsgo/api): da qui passano solo le carte d'imbarco e gli annunci di Booking.
// Per tornare al foglio: CHIUSO = false, nuova versione, e in nav.js rimettere l'indirizzo di questo script.
const CHIUSO = true;
function soloServizi(r) {
  if (r.azione === 'annuncio') {
    if (!/^https:\/\/([\w-]+\.)*booking\.com\//.test(r.link)) return { errore: 'Link non valido' };
    return { nome: nomeDaLink(r.link), foto: fotoDaLink(r.link) };
  }
  if (r.azione !== 'carta') return { errore: 'Il sito è stato aggiornato: chiudilo, riaprilo e riprova' }; // telefono con la versione vecchia
  const f = r.file, o = r.vecchio || {}, ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  if (!f || !ext[f.tipo]) return { errore: 'Solo PDF o immagini' };
  if (String(f.dati).length > 7e6) return { errore: 'File troppo grande (massimo circa 5 MB)' };
  const nome = [o.passeggero, o.volo, o.numero, o.data].filter(Boolean).join(' ').slice(0, 150) + '.' + ext[f.tipo];
  const file = DriveApp.getFolderById(CARTE).createFile(Utilities.newBlob(Utilities.base64Decode(f.dati), f.tipo, nome));
  return { link: file.getUrl() }; // la carta sostituita resta nella cartella: chi conosce l'indirizzo non deve poter cestinare file
}

function doPost(e) {
  if (CHIUSO) {
    let o; try { o = soloServizi(JSON.parse(e.postData.contents)); } catch (x) { o = { errore: String(x) }; }
    return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  }
  // a scrittura riuscita si rimandano al sito i dati aggiornati: evita una seconda richiesta (circa 3 secondi)
  const out = o => ContentService.createTextOutput(JSON.stringify(o.ok ? { ok: true, dati: datiViaggio() } : o)).setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const r = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone();
    const giorno = v => v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v);
    if (r.azione === 'valigia') { // r.op: aggiungi (dopo = riga dopo cui inserire), modifica o elimina (riga + vecchio = testo com'era, per controllo)
      const v = SpreadsheetApp.getActive().getSheetByName('Valigia');
      if (r.op === 'aggiungi') { if (!r.testo) return out({ errore: 'Testo vuoto' }); v.insertRowAfter(r.dopo); v.getRange(r.dopo + 1, 1).setValue(r.testo); return out({ ok: true }); }
      if (v.getRange(r.riga, 1).getValue() !== r.vecchio) return out({ errore: 'La lista è cambiata nel frattempo: ricarica la pagina' });
      if (r.op === 'elimina') v.deleteRow(r.riga); else if (r.op === 'modifica' && r.testo) v.getRange(r.riga, 1).setValue(r.testo); else return out({ errore: 'Operazione non valida' });
      return out({ ok: true });
    }
    if (r.azione === 'spesa') { // vecchio: voce com'era (null se nuova); nuovo: voce, importo a testa, stato, persone (lista; vuota = tutti); null per eliminare
      const s = ss.getSheetByName('Spese'), ultima = s.getLastRow(), n = r.nuovo;
      if (n && !n.voce) return out({ errore: 'Serve una voce' });
      let riga = 0;
      if (r.vecchio) {
        const i = s.getRange(2, 1, Math.max(ultima - 1, 1), 1).getValues().findIndex(x => x[0] === r.vecchio.voce);
        if (i < 0) return out({ errore: 'Questa spesa è cambiata nel frattempo: ricarica la pagina' });
        riga = i + 2;
      }
      if (!n) { s.deleteRow(riga); return out({ ok: true }); }
      if (!riga) { riga = ultima + 1; s.getRange(ultima, 1, 1, 4).copyTo(s.getRange(riga, 1, 1, 4)); }
      s.getRange(riga, 1, 1, 4).setValues([[n.voce, n.importo === '' ? '' : Number(n.importo), n.stato || '', (n.persone || []).join(', ')]]);
      return out({ ok: true });
    }
    if (r.azione === 'giorno') { // data (aaaa-mm-gg) + dati: si cambiano solo i campi presenti
      const s = ss.getSheetByName('Programma'), ultima = s.getLastRow(), d = r.dati || {};
      if (r.nuovo) { // giorno nuovo: r.dopo = data del giorno dopo cui inserirlo; nuovo = tappa, cosa, dormiamo, stato, link, prezzo
        const n = r.nuovo, k = s.getRange(2, 1, Math.max(ultima - 1, 1), 1).getValues().findIndex(x => giorno(x[0]) === r.dopo);
        if (k < 0) return out({ errore: 'Giorno non trovato: ricarica la pagina' });
        if (!String(n.tappa || '').trim()) return out({ errore: 'La tappa non può essere vuota' });
        s.insertRowAfter(k + 2);
        s.getRange(k + 2, 1, 1, 9).copyTo(s.getRange(k + 3, 1, 1, 9)); // formule di Data e Guida, formati e menu
        Object.keys(COL_GIORNO).forEach(c => { if (c !== 'tipo') s.getRange(k + 3, COL_GIORNO[c]).setValue(c === 'prezzo' && n[c] ? Number(n[c]) : (n[c] || '')); });
        const rit = ss.getSheetByName('Viaggio').getRange('B3'); // le date seguenti scalano di un giorno: il ritorno con loro, o l'ultimo giorno sparirebbe
        rit.setValue(new Date(rit.getValue().getTime() + 864e5));
        return out({ ok: true });
      }
      if (r.svuota) Object.keys(COL_GIORNO).forEach(k => d[k] = ''); // "elimina" un giorno: la data resta (è una formula), il resto si svuota
      else if ('tappa' in d && !String(d.tappa).trim()) return out({ errore: 'La tappa non può essere vuota' });
      const i = s.getRange(2, 1, Math.max(ultima - 1, 1), 1).getValues().findIndex(x => giorno(x[0]) === r.data);
      if (i < 0) return out({ errore: 'Giorno non trovato: ricarica la pagina' });
      Object.keys(COL_GIORNO).filter(k => k in d).forEach(k => s.getRange(i + 2, COL_GIORNO[k]).setValue(k === 'prezzo' && d[k] !== '' ? Number(d[k]) : d[k]));
      return out({ ok: true });
    }
    if (r.azione === 'auto') { // vecchio: nome + modello com'erano (null se nuovo); nuovo: i campi, null per eliminare
      const s = ss.getSheetByName('Auto'), ultima = s.getLastRow(), n = r.nuovo;
      if (n && !n.nome) return out({ errore: 'Serve un nome' });
      let riga = 0;
      if (r.vecchio) {
        const i = s.getRange(2, 1, Math.max(ultima - 1, 1), 2).getValues().findIndex(x => x[0] === r.vecchio.nome && x[1] === r.vecchio.modello);
        if (i < 0) return out({ errore: 'Questo veicolo è cambiato nel frattempo: ricarica la pagina' });
        riga = i + 2;
      }
      if (!n) { s.deleteRow(riga); return out({ ok: true }); }
      if (!riga) { riga = ultima + 1; s.getRange(ultima, 1, 1, 16).copyTo(s.getRange(riga, 1, 1, 16)); }
      COL_AUTO.forEach((k, i) => {
        if (!k) return;
        let v = n[k] ?? '';
        if (['totale', 'posti', 'franchigia', 'cauzione'].includes(k) && v !== '') v = Number(v);
        s.getRange(riga, i + 1).setValue(v);
      });
      return out({ ok: true });
    }
    if (r.azione === 'volo') { // vecchio: volo, data, numero, passeggero (null se nuovo); nuovo: i 14 campi (+ passeggeri = lista, per un volo nuovo), null per eliminare
      const s = ss.getSheetByName('Voli'), ultima = s.getLastRow(), n = r.nuovo;
      if (n && (!n.data || !n.da || !n.a)) return out({ errore: 'Servono data, partenza e arrivo' });
      let righe = [];
      if (r.vecchio) {
        const v = s.getRange(2, 1, Math.max(ultima - 1, 1), 14).getValues(), o = r.vecchio;
        const i = v.findIndex(x => x[0] === o.volo && giorno(x[1]) === o.data && x[4] === o.numero && x[13] === o.passeggero);
        if (i < 0) return out({ errore: 'Questo volo è cambiato nel frattempo: ricarica la pagina' });
        righe = [i + 2];
      } else {
        const chi = (n.passeggeri || []).filter(Boolean);
        if (!chi.length) return out({ errore: 'Scegli almeno un passeggero' });
        chi.forEach((p, k) => { const nr = ultima + 1 + k; s.getRange(ultima, 1, 1, 14).copyTo(s.getRange(nr, 1, 1, 14)); righe.push(nr); n['passeggero_' + nr] = p; });
      }
      if (!n) { s.deleteRow(righe[0]); return out({ ok: true }); }
      righe.forEach(riga => {
        COL_VOLI.forEach((k, i) => {
          let v = k === 'passeggero' && !r.vecchio ? n['passeggero_' + riga] : n[k] ?? '';
          const c = s.getRange(riga, i + 1);
          if (r.vecchio && giorno(c.getValue()) === String(v)) return; // invariato: non si tocca (così restano le formule del foglio)
          if (k === 'data') v = new Date(v + 'T12:00:00');
          else if (k === 'prezzo' || k === 'bagagli') v = v === '' ? '' : Number(v);
          else if (k === 'oraP' || k === 'oraA') c.setNumberFormat('@'); // le ore restano testo, come nel foglio
          c.setValue(v);
        });
      });
      return out({ ok: true });
    }
    if (r.azione === 'carta') { // vecchio: come per 'volo'; file: { tipo, dati (base64) } → salvato in Drive, il link va nel foglio
      const f = r.file, s = ss.getSheetByName('Voli'), o = r.vecchio;
      if (!f || !['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(f.tipo)) return out({ errore: 'Solo PDF o immagini' });
      if (String(f.dati).length > 7e6) return out({ errore: 'File troppo grande (massimo circa 5 MB)' });
      const v = s.getRange(2, 1, Math.max(s.getLastRow() - 1, 1), 14).getValues();
      const i = v.findIndex(x => x[0] === o.volo && giorno(x[1]) === o.data && x[4] === o.numero && x[13] === o.passeggero);
      if (i < 0) return out({ errore: 'Questo volo è cambiato nel frattempo: ricarica la pagina' });
      const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[f.tipo];
      const nome = [v[i][13], v[i][0], v[i][4], giorno(v[i][1])].filter(Boolean).join(' ') + '.' + ext;
      const file = DriveApp.getFolderById(CARTE).createFile(Utilities.newBlob(Utilities.base64Decode(f.dati), f.tipo, nome));
      const c = s.getRange(i + 2, COL_VOLI.indexOf('linkCarta') + 1), vecchia = String(c.getValue()).match(/[-\w]{25,}/);
      c.setValue(file.getUrl());
      try { const x = vecchia && DriveApp.getFileById(vecchia[0]); if (x && x.getParents().next().getId() === CARTE) x.setTrashed(true); } catch (e) {} // la carta sostituita va nel cestino
      return out({ ok: true });
    }
    if (r.azione !== 'alloggio') return out({ errore: 'Azione sconosciuta' });
    const s = ss.getSheetByName('Alloggi'), ultima = s.getLastRow();
    const n = r.nuovo;
    if (n && (!n.tappa || !n.arrivo || !n.partenza || n.partenza <= n.arrivo)) return out({ errore: 'Servono tappa e date (partenza dopo arrivo)' });
    // Riga da cambiare: si ritrova per tappa, struttura, arrivo e partenza (nel foglio non c'è un numero di riga stabile)
    let riga = 0;
    if (r.vecchio) {
      const v = s.getRange(2, 1, Math.max(ultima - 1, 1), 5).getValues();
      const i = v.findIndex(x => x[0] === r.vecchio.tappa && x[1] === r.vecchio.struttura && giorno(x[3]) === r.vecchio.arrivo && giorno(x[4]) === r.vecchio.partenza);
      if (i < 0) return out({ errore: 'Questo alloggio è cambiato nel frattempo: ricarica la pagina' });
      riga = i + 2;
    }
    if (!n) { s.deleteRow(riga); return out({ ok: true }); }
    if (!riga) { // nuova: sotto l'ultima, copiando formule, formati e menu dalla riga sopra
      riga = ultima + 1;
      s.getRange(ultima, 1, 1, 12).copyTo(s.getRange(riga, 1, 1, 12));
    }
    const linkPrima = r.vecchio ? s.getRange(riga, 3).getValue() : '';
    COL_ALLOGGI.forEach((k, i) => {
      if (!k) return;
      let v = n[k] ?? '';
      if (k === 'arrivo' || k === 'partenza' || k === 'scadenza') v = v ? new Date(v + 'T12:00:00') : '';
      else if (k === 'prezzo' || k === 'pagato') v = v === '' ? '' : Number(v);
      s.getRange(riga, i + 1).setValue(v);
    });
    const nomeC = s.getRange(riga, 2); // il nome si prende dall'annuncio se manca, se è il nome della tappa o se il link è cambiato lasciando il nome com'era
    if (n.link && (!n.struttura || n.struttura === n.tappa || (n.link !== linkPrima && r.vecchio && n.struttura === r.vecchio.struttura))) { const nome = nomeDaLink(n.link); if (nome) nomeC.setValue(nome); }
    const foto = s.getRange(riga, 13);
    if (!n.link) foto.setValue(''); else if (n.link !== linkPrima || !foto.getValue()) foto.setValue(fotoDaLink(n.link)); // foto nuova solo se il link è cambiato (o manca)
    return out({ ok: true });
  } catch (x) {
    return out({ errore: String(x) });
  } finally {
    lock.releaseLock();
  }
}
