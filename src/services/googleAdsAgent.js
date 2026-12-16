// Google Ads agent: de actiepunten die de n8n workflows (detector en agent) in het register zetten.
// Het register is de n8n Data Table "agent_actiepunten". Dit scherm is alleen een frontend erop, net als
// het Kennisdocument (zie kennisdocument.js). Alles gaat via de n8n public API met X-N8N-API-KEY.
// Afwijzen vraagt een reden. Die reden gaat naar de tabel "agent_klantkennis", zodat de agent het punt
// niet opnieuw voorstelt zonder nieuw bewijs.

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const PUNTEN_TABLE_ID = process.env.N8N_AGENT_ACTIEPUNTEN_TABLE_ID || 'L5QE16ahxRM0sYCJ';
const KENNIS_TABLE_ID = process.env.N8N_AGENT_KLANTKENNIS_TABLE_ID || 'Bxw6HFaTv801OUOd';
const RAPPORTEN_TABLE_ID = process.env.N8N_AGENT_RAPPORTEN_TABLE_ID || 'Rjj8lYmgvjGHHr8Y';
const GESCHIEDENIS_TABLE_ID = process.env.N8N_AGENT_GESCHIEDENIS_TABLE_ID || '2rBUNJ9uhzN22nD0';

const STATUSSEN = ['open', 'gedaan', 'afgewezen', 'verlopen'];
const PRIORITEITEN = ['Hoog', 'Middel', 'Laag'];

function getApiKey() {
  const key = process.env.N8N_API_KEY;
  if (!key) throw new Error('N8N_API_KEY is niet gezet: het Google Ads agent tabblad kan niet bij n8n.');
  return key;
}

async function n8n(tabel, pad, opties = {}) {
  const res = await fetch(`${N8N_BASE_URL}/api/v1/data-tables/${tabel}${pad}`, {
    ...opties,
    headers: { 'X-N8N-API-KEY': getApiKey(), 'Content-Type': 'application/json', ...(opties.headers || {}) }
  });
  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = { message: raw }; }
  if (!res.ok) throw new Error(`n8n gaf een fout (${res.status}): ${data.message || raw || 'onbekend'}`);
  return data;
}

function filterEq(...paren) {
  return { type: 'and', filters: paren.map(([columnName, value]) => ({ columnName, condition: 'eq', value })) };
}

function normaliseer(r) {
  return {
    sleutel: r.sleutel || '',
    klant: r.klant || '',
    kanaal: r.kanaal || '',
    detector: r.detector || '',
    soort: r.soort || '',
    waar: r.waar || '',
    voorstel: r.voorstel || '',
    waarom: r.waarom || '',
    cijfers: r.cijfers || '',
    prioriteit: r.prioriteit || '',
    eigenaar: r.eigenaar || '',
    status: r.status || 'open',
    afwijsreden: r.afwijsreden || '',
    eerstGezien: r.eerst_gezien || '',
    laatstGezien: r.laatst_gezien || '',
    keerGezien: Number(r.keer_gezien) || 0,
    gedaanOp: r.gedaan_op || '',
    effect: r.effect || '',
    bron: r.bron || '',
    maand: r.maand || '',
    bijgewerkt: r.bijgewerkt || ''
  };
}

const PRIO_VOLGORDE = { Hoog: 0, Middel: 1, Laag: 2 };
function sorteer(punten) {
  const statusVolgorde = { open: 0, gedaan: 1, afgewezen: 2, verlopen: 3 };
  return [...punten].sort((a, b) =>
    (statusVolgorde[a.status] ?? 9) - (statusVolgorde[b.status] ?? 9)
    || (PRIO_VOLGORDE[a.prioriteit] ?? 9) - (PRIO_VOLGORDE[b.prioriteit] ?? 9)
    || String(b.laatstGezien).localeCompare(String(a.laatstGezien)));
}

async function lijst() {
  const rijen = [];
  let cursor;
  do {
    const q = new URLSearchParams({ limit: '250' });
    if (cursor) q.set('cursor', cursor);
    const res = await n8n(PUNTEN_TABLE_ID, `/rows?${q.toString()}`);
    rijen.push(...(res.data || []));
    cursor = res.nextCursor || undefined;
  } while (cursor);
  return sorteer(rijen.map(normaliseer));
}

// Observaties en vragen van de agent staan als klantkennis: soort "agent observaties" (tekst) en
// "agent vragen" (JSON lijst met id, vraag en opties). Een antwoord van Dylan is een eigen rij met
// soort "antwoord" en onderwerp "antwoord: <id>", zodat de agent het bij de volgende run leest.
async function notities() {
  const rijen = [];
  let cursor;
  do {
    const q = new URLSearchParams({ limit: '250' });
    if (cursor) q.set('cursor', cursor);
    const res = await n8n(KENNIS_TABLE_ID, `/rows?${q.toString()}`);
    rijen.push(...(res.data || []));
    cursor = res.nextCursor || undefined;
  } while (cursor);
  const uit = { observaties: [], vragen: [], antwoorden: [] };
  for (const r of rijen) {
    if (r.soort === 'agent observaties') uit.observaties.push({ klant: r.klant || '', tekst: r.tekst || '', bijgewerkt: r.bijgewerkt || '' });
    if (r.soort === 'agent vragen') {
      let lijst = [];
      try { lijst = JSON.parse(r.tekst || '[]'); } catch (_) { lijst = []; }
      if (Array.isArray(lijst)) for (const v of lijst) if (v && v.id && v.vraag) uit.vragen.push({ klant: r.klant || '', id: String(v.id), vraag: String(v.vraag), opties: Array.isArray(v.opties) ? v.opties.map(String) : [] });
    }
    if (r.soort === 'antwoord' && String(r.onderwerp || '').startsWith('antwoord: ')) uit.antwoorden.push({ klant: r.klant || '', id: String(r.onderwerp).slice('antwoord: '.length) });
  }
  return uit;
}

// Een antwoord van Dylan wordt klantkennis. Het vervangt een eerder antwoord op dezelfde vraag.
async function beantwoord({ klant, id, vraag, antwoord }) {
  const tekst = String(antwoord || '').trim();
  if (!klant || !id) throw new Error('Klant of vraag ontbreekt.');
  if (tekst.length < 2) throw new Error('Geef een antwoord.');
  const nu = new Date().toISOString();
  await n8n(KENNIS_TABLE_ID, '/rows/upsert', {
    method: 'POST',
    body: JSON.stringify({
      filter: filterEq(['klant', klant], ['onderwerp', `antwoord: ${id}`]),
      data: { klant, kanaal: 'google_ads', soort: 'antwoord', onderwerp: `antwoord: ${id}`, tekst: `Vraag van de agent: ${String(vraag || '').slice(0, 400)} Antwoord van Dylan: ${tekst.slice(0, 1000)}`, bron: `Dylan via portaal, ${nu.slice(0, 10)}`, bijgewerkt: nu.slice(0, 10) }
    })
  });
}

// Zet de status van een punt. Afwijzen kan niet zonder reden.
async function zetStatus(sleutel, { status, afwijsreden, door }) {
  if (!sleutel) throw new Error('Sleutel ontbreekt.');
  if (!STATUSSEN.includes(status)) throw new Error('Onbekende status.');
  const reden = String(afwijsreden || '').trim();
  if (status === 'afgewezen' && reden.length < 5) throw new Error('Geef bij afwijzen een reden, zodat de agent het punt niet opnieuw voorstelt.');

  const bestaand = (await n8n(PUNTEN_TABLE_ID, `/rows?${new URLSearchParams({ limit: '1', filter: JSON.stringify(filterEq(['sleutel', sleutel])) })}`)).data || [];
  if (!bestaand.length) throw new Error('Dit punt staat niet (meer) in het register.');
  const punt = bestaand[0];
  const nu = new Date().toISOString();

  const data = { status, bijgewerkt: nu };
  if (status === 'afgewezen') data.afwijsreden = reden;
  if (status === 'open') { data.afwijsreden = ''; data.gedaan_op = ''; }
  if (status === 'gedaan') data.gedaan_op = nu.slice(0, 10);
  await n8n(PUNTEN_TABLE_ID, '/rows/update', { method: 'PATCH', body: JSON.stringify({ filter: filterEq(['sleutel', sleutel]), data }) });

  // Het logboek is een hulpmiddel: een fout daar mag de statuswissel niet laten mislukken.
  try {
    await n8n(GESCHIEDENIS_TABLE_ID, '/rows/upsert', {
      method: 'POST',
      body: JSON.stringify({
        filter: filterEq(['sleutel', sleutel], ['moment', nu]),
        data: { sleutel, klant: punt.klant || '', moment: nu, gebeurtenis: 'status gewijzigd', van_status: punt.status || '', naar_status: status, door: door || 'portaal', opmerking: reden }
      })
    });
  } catch (_) { /* negeren */ }

  // Een afwijsreden is klantkennis: de agent leest die bij elke run.
  if (status === 'afgewezen') {
    await n8n(KENNIS_TABLE_ID, '/rows/upsert', {
      method: 'POST',
      body: JSON.stringify({
        filter: filterEq(['klant', punt.klant || ''], ['onderwerp', `afgewezen: ${sleutel}`]),
        data: {
          klant: punt.klant || '',
          kanaal: punt.kanaal || 'Google Ads',
          soort: 'afgewezen punt',
          onderwerp: `afgewezen: ${sleutel}`,
          tekst: `Voorstel "${punt.voorstel || punt.waar || sleutel}" is afgewezen. Reden: ${reden}`,
          bron: 'portaal',
          bijgewerkt: nu
        }
      })
    });
  }
}

// Wekelijkse rapporten: de n8n workflow "Google Ads agent Rapport" zet per klant en week een rij in
// de tabel agent_rapporten. De kolom "inhoud" is het volledige rapport als JSON tekst.
function rapportRij(r) {
  return { sleutel: r.sleutel || '', klant: r.klant || '', weekTot: r.week_tot || '', gemaakt: r.gemaakt || '', titel: r.titel || '', kort: kortRapport(r.inhoud) };
}

// Alleen wat het overzicht in het portaal nodig heeft: conclusie, resultaat per campagne en wat nu moet.
function kortRapport(inhoud) {
  let r;
  try { r = JSON.parse(inhoud || '{}'); } catch (_) { return null; }
  const c = r.cijfers || {};
  const t = r.tekst || {};
  const a = (c.account && c.account.vier) || {};
  const o = (c.account && c.account.vorige_vier) || {};
  return {
    conclusie: t.conclusie || '',
    omslag: c.omslagpunt_roas,
    account: { kosten: a.kosten, omzet: a.omzet, roas: a.roas, winst: a.winst, vorigeRoas: o.roas, vorigeWinst: o.winst },
    campagnes: (c.campagnes || []).map((x) => {
      const twaalf = x.oordeel_op === 'twaalf weken';
      const m = (twaalf ? x.twaalf_weken : x.vier) || {};
      const oordeel = x.oordeel_op ? x.oordeel_op !== 'te weinig data' : !!x.genoeg_data;
      return { naam: x.naam, kosten: m.kosten, roas: m.roas, vorigeRoas: (x.vorige_vier || {}).roas, winst: m.winst, genoegData: oordeel, periode: twaalf ? '12 weken' : '4 weken' };
    }),
    doeNu: (t.doe_nu || []).map((x) => ({ opdracht: x.opdracht, onderbouwing: x.onderbouwing || '', letOp: x.let_op })),
    letOp: ((r.controle || {}).getallen_niet_in_cijfers || []).length
  };
}

async function rapporten() {
  const rijen = [];
  let cursor;
  do {
    const q = new URLSearchParams({ limit: '250' });
    if (cursor) q.set('cursor', cursor);
    const res = await n8n(RAPPORTEN_TABLE_ID, `/rows?${q.toString()}`);
    rijen.push(...(res.data || []));
    cursor = res.nextCursor || undefined;
  } while (cursor);
  return rijen.map(rapportRij).filter((r) => r.sleutel)
    .sort((a, b) => String(b.weekTot).localeCompare(String(a.weekTot)) || a.klant.localeCompare(b.klant));
}

// Geeft het hele rapport terug als object, of null als de sleutel niet bestaat.
async function rapport(sleutel) {
  if (!sleutel) throw new Error('Sleutel ontbreekt.');
  const q = new URLSearchParams({ limit: '1', filter: JSON.stringify(filterEq(['sleutel', sleutel])) });
  const rijen = (await n8n(RAPPORTEN_TABLE_ID, `/rows?${q.toString()}`)).data || [];
  if (!rijen.length) return null;
  try { return JSON.parse(rijen[0].inhoud || '{}'); } catch (_) { throw new Error('Het rapport is niet leesbaar opgeslagen.'); }
}

module.exports = { lijst, notities, beantwoord, zetStatus, rapporten, rapport, STATUSSEN, PRIORITEITEN, normaliseer, sorteer, rapportRij };
