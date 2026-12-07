// Beeldbank: afbeeldingen die de klant (of Dylan) aanlevert. Het portaal verkleint de afbeelding in de browser
// en stuurt hem hier naartoe. Deze service geeft hem door aan de n8n workflow "BA - Shared - Beeldbank Verwerk",
// die de map, bestandsnaam en alt tekst bepaalt en de afbeelding in de Drive beeldmap van de klant zet.
// De tabel beeldbank (n8n data table) bevat per klant wat er al staat.
const { n8nTabel } = require('./aiZichtbaarheid');

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const TABLE_ID = process.env.N8N_BEELDBANK_TABLE_ID || 'sAkIrfiuFopOFoxw';
const WEBHOOK_URL = process.env.N8N_BEELDBANK_WEBHOOK_URL || `${N8N_BASE_URL}/webhook/beeldbank-upload`;
const VERWIJDER_URL = process.env.N8N_BEELDBANK_VERWIJDER_URL || `${N8N_BASE_URL}/webhook/beeldbank-verwijder`;
const VOORBEELD_URL = process.env.N8N_BEELDBANK_VOORBEELD_URL || `${N8N_BASE_URL}/webhook/beeldbank-voorbeeld`;
const MAX_VOORBEELD_BYTES = 8000000;
const TOEGESTANE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BASE64 = 6000000;

// Elke klant met een Drive beeldmap (beeld_map_id in de Clients tabel) krijgt de beeldbank.
// Uit te zetten per klant met beeldbank: false in clients.js. Aanzetten zonder beeldmap kan met beeldbank: true
// of via de omgevingsvariabele BEELDBANK_KLANTEN (ids, met komma).
const CLIENTS_TABLE_ID = process.env.N8N_CLIENTS_TABLE_ID || '42vYfT6ktan72bpa';
const heeftMapCache = new Map();

async function heeftBeeldmap(klantNaam, tabelFn) {
  const sleutel = String(klantNaam || '');
  const nu = Date.now();
  const bewaard = heeftMapCache.get(sleutel);
  if (bewaard && nu - bewaard.tijd < 60000) return bewaard.waarde;
  let waarde = false;
  try {
    const rijen = await (tabelFn || n8nTabel)(CLIENTS_TABLE_ID, [{ columnName: 'client_name', condition: 'eq', value: sleutel }]);
    waarde = String((rijen[0] || {}).beeld_map_id || '').trim() !== '';
  } catch (err) {
    console.error('Beeldmap controleren mislukt:', err.message);
    return false;
  }
  heeftMapCache.set(sleutel, { tijd: nu, waarde });
  return waarde;
}

async function beeldbankAan(config, tabelFn) {
  if (!config) return false;
  if (config.beeldbank === false) return false;
  if (config.beeldbank === true) return true;
  const lijst = String(process.env.BEELDBANK_KLANTEN || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (lijst.includes(String(config.id || '').toLowerCase())) return true;
  return heeftBeeldmap(config.naam, tabelFn);
}

async function lijstAfbeeldingen(klantNaam) {
  const rijen = await n8nTabel(TABLE_ID, [{ columnName: 'client_name', condition: 'eq', value: klantNaam }]);
  return rijen
    .map((r) => ({
      driveFileId: r.drive_file_id || '',
      map: r.drive_map || '',
      bestandsnaam: r.bestandsnaam || '',
      alt: r.alt_tekst || '',
      toegevoegd: r.toegevoegd || r.createdAt || '',
      bron: r.bron || ''
    }))
    .sort((a, b) => String(b.toegevoegd).localeCompare(String(a.toegevoegd)));
}

// Controleert de invoer en geeft hem door aan n8n. Geeft het antwoord van de workflow terug
// (status geplaatst, duplicaat, onzeker of fout).
async function stuurAfbeelding(klantNaam, invoer) {
  const mime = String(invoer.mime || '').toLowerCase();
  const data = String(invoer.dataBase64 || '').replace(/^data:[^,]*,/, '');
  if (!TOEGESTANE_TYPES.includes(mime)) return { status: 'fout', melding: 'Alleen JPG, PNG of WebP is toegestaan.' };
  if (data.length < 100) return { status: 'fout', melding: 'De afbeelding is leeg.' };
  if (data.length > MAX_BASE64) return { status: 'fout', melding: 'De afbeelding is te groot, ook na verkleinen.' };
  const token = process.env.N8N_BEELDBANK_TOKEN;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-Beeldbank-Token'] = token;
  const res = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      clientName: klantNaam,
      dataBase64: data,
      mime,
      bestandsnaam: String(invoer.bestandsnaam || '').slice(0, 120),
      breedte: Number(invoer.breedte) || 0,
      hoogte: Number(invoer.hoogte) || 0,
      hint: String(invoer.hint || '').slice(0, 200),
      mapNaam: String(invoer.mapNaam || '').trim().slice(0, 40)
    })
  });
  const tekst = await res.text();
  let antwoord = null;
  try { antwoord = JSON.parse(tekst); } catch (e) { /* geen JSON */ }
  if (!antwoord) return { status: 'fout', melding: res.ok ? 'De beeldbank gaf een onbegrijpelijk antwoord.' : `De beeldbank is niet bereikbaar (${res.status}).` };
  return antwoord;
}

// Verwijdert een afbeelding: n8n zet het bestand in de Drive prullenbak en haalt de regel uit de beeldbank.
// n8n controleert zelf dat het bestand bij deze klant hoort. Actie 'opschonen' haalt regels weg waarvan het
// bestand al uit Drive verdwenen is (bijvoorbeeld handmatig verwijderd).
async function stuurVerwijdering(klantNaam, actie, driveFileId) {
  const token = process.env.N8N_BEELDBANK_TOKEN;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-Beeldbank-Token'] = token;
  const res = await fetch(VERWIJDER_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ actie, clientName: klantNaam, driveFileId: String(driveFileId || '').trim() })
  });
  const tekst = await res.text();
  let antwoord = null;
  try { antwoord = JSON.parse(tekst); } catch (e) { /* geen JSON */ }
  if (!antwoord) return { status: 'fout', melding: res.ok ? 'De beeldbank gaf een onbegrijpelijk antwoord.' : `De beeldbank is niet bereikbaar (${res.status}).` };
  return antwoord;
}

// Haalt de afbeelding van een bestand uit de beeldbank op, zodat het portaal een voorbeeld kan tonen.
// n8n controleert zelf dat het bestand bij deze klant hoort. Geeft { ok, buffer, mime } of { ok: false, status }.
async function haalAfbeelding(klantNaam, driveFileId) {
  const id = String(driveFileId || '').trim();
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(id)) return { ok: false, status: 400 };
  const token = process.env.N8N_BEELDBANK_TOKEN;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-Beeldbank-Token'] = token;
  const res = await fetch(VOORBEELD_URL, { method: 'POST', headers, body: JSON.stringify({ clientName: klantNaam, driveFileId: id }) });
  if (!res.ok) return { ok: false, status: res.status === 404 ? 404 : 502 };
  const mime = String(res.headers && res.headers.get ? res.headers.get('content-type') || '' : '').split(';')[0].trim().toLowerCase();
  if (!TOEGESTANE_TYPES.includes(mime)) return { ok: false, status: 502 };
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_VOORBEELD_BYTES) return { ok: false, status: 502 };
  return { ok: true, buffer, mime };
}

function verwijderAfbeelding(klantNaam, driveFileId) {
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(String(driveFileId || '').trim())) return Promise.resolve({ status: 'fout', melding: 'Deze afbeelding kan niet verwijderd worden.' });
  return stuurVerwijdering(klantNaam, 'verwijder', driveFileId);
}

function ruimOp(klantNaam) {
  return stuurVerwijdering(klantNaam, 'opschonen', '');
}

module.exports = { beeldbankAan, lijstAfbeeldingen, stuurAfbeelding, haalAfbeelding, verwijderAfbeelding, ruimOp, TOEGESTANE_TYPES, MAX_BASE64 };
