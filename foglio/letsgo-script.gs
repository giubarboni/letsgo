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

// Cosa legge il sito (nient'altro): Viaggio B2:B6, Programma A:I, Voli A:M, Auto A:P, Valigia A, Alloggi A:L.
function doGet() {
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone();
  const leggi = (scheda, colonne) => ss.getSheetByName(scheda).getRange(1, 1, ss.getSheetByName(scheda).getLastRow(), colonne).getValues().slice(1);
  const val = v => v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v;
  const righe = (scheda, colonne) => leggi(scheda, colonne).filter(r => r.some(c => c !== '')).map(r => r.map(val));
  const viaggio = ss.getSheetByName('Viaggio').getRange('B2:B6').getValues().map(r => val(r[0]));
  const giorni = righe('Programma', 9).filter(r => r[0] !== '');
  const paese = viaggio[3];
  const coordinate = {};
  giorni.forEach(g => { if (g[1] && !(g[1] in coordinate)) coordinate[g[1]] = COORD(g[1] + ', ' + paese); });
  const valigia = ss.getSheetByName('Valigia').getRange(1, 1, ss.getSheetByName('Valigia').getLastRow(), 1).getValues().map(r => r[0]);
  const uscita = {
    viaggio: { partenza: viaggio[0], ritorno: viaggio[1], persone: viaggio[2], paese: paese, cittaPartenza: viaggio[4] },
    giorni, coordinate,
    voli: righe('Voli', 13), auto: righe('Auto', 16), valigia,
    alloggi: ss.getSheetByName('Alloggi') ? righe('Alloggi', 12) : []
  };
  return ContentService.createTextOutput(JSON.stringify(uscita)).setMimeType(ContentService.MimeType.JSON);
}
