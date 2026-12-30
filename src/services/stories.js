// Stories: het tabblad waarin de klant de geplande dagelijkse stories ziet en kan aanpassen.
// n8n plant (BA - Stories - Planner) en plaatst (BA - Stories - Plaatsen). Het portaal leest en wijzigt alleen
// de tabellen stories_kanalen en stories_planning. Doet de klant niets, dan gaat een geplande story vanzelf live.
//
// Zichtbaar: een klant ziet het tabblad pas als zichtbaar_voor_klant aan staat bij een van zijn kanalen.
// Kijkt Dylan mee vanuit de admin, dan ziet hij het tabblad zodra de klant kanalen heeft.
const beeldbank = require('./beeldbank');

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const KANALEN = process.env.N8N_STORIES_KANALEN_TABLE_ID || 'Gr4X5785VfjGQfdH';
const PLANNING = process.env.N8N_STORIES_PLANNING_TABLE_ID || 'zmgWlWWCrXE1Fxcb';
const MAX_TEKST = 80;
const PLAATS_UUR = 10; // n8n plaatst om 10:07, tot 10:00 kan een story van vandaag nog worden aangepast
const DAGEN_TERUG = 14;

async function tabel(id, pad, opties = {}) {
  const key = process.env.N8N_API_KEY;
  if (!key) throw new Error('N8N_API_KEY is niet gezet.');
  const res = await fetch(`${N8N_BASE_URL}/api/v1/data-tables/${id}${pad}`, { ...opties, headers: { 'X-N8N-API-KEY': key, 'Content-Type': 'application/json' } });
  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (e) { /* geen JSON */ }
  if (!res.ok) throw new Error(`n8n tabel gaf een fout (${res.status})`);
  return data;
}

const eq = (columnName, value) => ({ columnName, condition: 'eq', value });

async function lees(id, filters) {
  const alle = [];
  let cursor = '';
  for (let i = 0; i < 20; i += 1) {
    const f = encodeURIComponent(JSON.stringify({ type: 'and', filters }));
    const data = await tabel(id, `/rows?limit=250&filter=${f}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    alle.push(...(data.data || []));
    if (!data.nextCursor) break;
    cursor = data.nextCursor;
  }
  return alle;
}

const wijzigRij = (id, filters, data) => tabel(id, '/rows/update', { method: 'PATCH', body: JSON.stringify({ filter: { type: 'and', filters }, data, returnData: false }) });

function nuInNederland(nu = new Date()) {
  const d = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(nu).map((p) => [p.type, p.value]));
  return { datum: `${d.year}-${d.month}-${d.day}`, uur: Number(d.hour) };
}

function magWijzigen(rij, nu) {
  if (!rij || !['gepland', 'overgeslagen'].includes(rij.status)) return false;
  const t = nuInNederland(nu);
  return rij.datum > t.datum || (rij.datum === t.datum && t.uur < PLAATS_UUR);
}

function fout(status, tekst) { return Object.assign(new Error(tekst), { status }); }

async function kanalenVan(naam) {
  return (await lees(KANALEN, [eq('client_name', naam)])).sort((a, b) => Number(a.volgorde || 0) - Number(b.volgorde || 0));
}

const zichtbareKanalen = (kanalen, isAdmin) => kanalen.filter((k) => isAdmin || k.zichtbaar_voor_klant === true);

async function overzicht(naam, isAdmin, nu) {
  const kanalen = zichtbareKanalen(await kanalenVan(naam), isAdmin);
  if (!kanalen.length) return { beschikbaar: false };
  const { datum } = nuInNederland(nu);
  const terug = new Date(Date.parse(datum) - DAGEN_TERUG * 86400000).toISOString().slice(0, 10);
  const ids = kanalen.map((k) => k.kanaal_id);
  const rijen = (await lees(PLANNING, [eq('client_name', naam), { columnName: 'datum', condition: 'gte', value: terug }])).filter((r) => ids.includes(r.kanaal_id)).sort((a, b) => a.datum.localeCompare(b.datum));
  return {
    beschikbaar: true,
    vandaag: datum,
    maxTekst: MAX_TEKST,
    kanalen: kanalen.map((k) => ({ id: k.kanaal_id, naam: k.naam, website: k.website, actief: k.actief === true, testmodus: k.testmodus !== false, gepauzeerd: k.gepauzeerd === true })),
    stories: rijen.map((r) => ({ id: r.story_id, kanaal: r.kanaal_id, datum: r.datum, tekst: r.tekst || '', alt: r.alt_tekst || '', seizoen: r.seizoen || '', status: r.status, driveFileId: r.drive_file_id, versie: r.aangepast_op || '', kanWijzigen: magWijzigen(r, nu) }))
  };
}

async function zoekStory(naam, storyId, isAdmin) {
  const rij = (await lees(PLANNING, [eq('story_id', String(storyId)), eq('client_name', naam)]))[0];
  const kanaal = rij && zichtbareKanalen(await kanalenVan(naam), isAdmin).find((k) => k.kanaal_id === rij.kanaal_id);
  if (!kanaal) throw fout(404, 'Deze story is niet gevonden.');
  return { rij, kanaal };
}

async function wijzig(naam, storyId, invoer, isAdmin, nu) {
  const { rij } = await zoekStory(naam, storyId, isAdmin);
  if (!magWijzigen(rij, nu)) throw fout(409, 'Deze story kan niet meer worden gewijzigd.');
  const data = {};
  if (invoer.tekst !== undefined) {
    const tekst = String(invoer.tekst).replace(/\s+/g, ' ').trim();
    if (!tekst) throw fout(400, 'Vul een tekst in.');
    if (tekst.length > MAX_TEKST) throw fout(400, `De tekst mag maximaal ${MAX_TEKST} tekens zijn.`);
    data.tekst = tekst;
  }
  if (invoer.driveFileId !== undefined) {
    const foto = (await beeldbank.lijstAfbeeldingen(naam)).find((a) => a.driveFileId === String(invoer.driveFileId));
    if (!foto) throw fout(400, 'Deze foto staat niet in jullie beeldbank.');
    data.drive_file_id = foto.driveFileId;
    data.alt_tekst = foto.alt || '';
  }
  if (invoer.overslaan !== undefined) data.status = invoer.overslaan ? 'overgeslagen' : 'gepland';
  if (!Object.keys(data).length) throw fout(400, 'Er is niets gewijzigd.');
  data.aangepast_op = new Date().toISOString();
  // De status in het filter voorkomt dat een story die n8n net plaatst nog wordt gewijzigd.
  await wijzigRij(PLANNING, [eq('story_id', rij.story_id), eq('client_name', naam), eq('status', rij.status)], data);
  return { ok: true };
}

async function pauzeer(naam, kanaalId, aan, isAdmin) {
  const kanaal = zichtbareKanalen(await kanalenVan(naam), isAdmin).find((k) => k.kanaal_id === String(kanaalId));
  if (!kanaal) throw fout(404, 'Dit kanaal is niet gevonden.');
  await wijzigRij(KANALEN, [eq('kanaal_id', kanaal.kanaal_id), eq('client_name', naam)], { gepauzeerd: Boolean(aan) });
  return { ok: true, gepauzeerd: Boolean(aan) };
}

async function teken(rij, kanaal) {
  const foto = await beeldbank.haalAfbeelding(rij.client_name, rij.drive_file_id);
  if (!foto.ok) throw fout(502, 'De foto kon niet worden opgehaald.');
  return require('./storyBeeld').maakStory(foto.buffer, { tekst: rij.tekst, website: kanaal.website, kleur: kanaal.kleur });
}

async function beeldVoorKlant(naam, storyId, isAdmin) {
  const { rij, kanaal } = await zoekStory(naam, storyId, isAdmin);
  return teken(rij, kanaal);
}

// Openbaar adres waar Meta het beeld ophaalt. De sleutel is lang en willekeurig en staat alleen in de planning.
// Werkt alleen voor een actief kanaal, op de dag zelf en alleen terwijl n8n de story plaatst.
async function beeldOpSleutel(sleutel, nu) {
  if (!/^[a-z0-9]{32}$/.test(String(sleutel || ''))) return null;
  const rij = (await lees(PLANNING, [eq('beeld_sleutel', sleutel)]))[0];
  if (!rij || rij.status !== 'bezig' || rij.datum !== nuInNederland(nu).datum) return null;
  const kanaal = (await kanalenVan(rij.client_name)).find((k) => k.kanaal_id === rij.kanaal_id);
  if (!kanaal || kanaal.actief !== true || kanaal.testmodus !== false) return null;
  return teken(rij, kanaal);
}

module.exports = { overzicht, wijzig, pauzeer, beeldVoorKlant, beeldOpSleutel, magWijzigen, nuInNederland, MAX_TEKST };
