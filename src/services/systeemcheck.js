// Systeemcheck (1-12-2026): de motorweergave voor Blogr. en Pagr. Per onderdeel rood, oranje of groen.
// Dit is geen AI, het zijn vaste controles met echt bewijs.
//
// Regels uit het betrouwbaarheidsontwerp:
//   1. We meten wat er echt gebeurt (laatste geslaagde run, een echte aanroep), niet of een instelling aan staat.
//   2. Stilte is nooit groen. Kon iets niet gemeten worden of is het nooit geslaagd, dan is het oranje of rood.
//   3. Bij rood gaat er een Telegram melding. Geen routineberichten en geen rapporten.
//   4. De uitkomst wordt bewaard in de n8n tabel systeemcontrole (status alleen bij verandering, logboek erbij).
//   5. Een externe n8n bewaker kijkt elk uur of deze check zelf nog draait (/api/admin/systeemcheck/gezond).
//
// De pure functies staan bovenaan en worden getest in test/systeemcheck.test.js.

const UUR = 60 * 60 * 1000;
const DAG = 24 * UUR;

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const TABEL_ID = process.env.N8N_SYSTEEMCONTROLE_TABLE_ID || 'owZqW4vVABxdCN6c';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_ALERT_CHAT_ID || '-5566675177';
const ONDERWERPCONTROLE_PAD = process.env.N8N_ONDERWERPCONTROLE_PATH || 'onderwerpcontrole-7f3a9c2e41b8d605';
const HERINNERING_UREN = 24;

// Workflows waarvan we een geslaagde run verwachten. maxUren is de ruimte tussen twee runs plus marge.
const BEWAAKTE_WORKFLOWS = [
  { id: 'OFaqM2j9kr7LsjL1', naam: 'Kannibalisatie (wekelijks)', component: 'kannibalisatie', maxUren: 8 * 24 },
  { id: 'c3ijN25FN8Dm2X8M', naam: 'Linkbeheer (wekelijks)', component: 'links', maxUren: 8 * 24 },
  { id: '8GpVS5PUXC9sDPeb', naam: 'AI meting (wekelijks, maandag)', component: 'ai_meting', maxUren: 8 * 24 },
  { id: 'jRS3dJpkQCDkJbuE', naam: 'Basecamp publicatie sync (dagelijks)', component: 'publicatie', maxUren: 36 },
  { id: 'fSzlxcOugBitYc8P', naam: 'PPExport publicatie sync (uurlijks)', component: 'publicatie', maxUren: 6 },
  { id: 'vSTJQb8L9tjUGMfu', naam: 'Prestatie orchestrator (dagelijks)', component: 'prestaties', maxUren: 36 },
  { id: 'WnrIvt3dEWeT0gCf', naam: 'Kwaliteitscheck (dagelijks)', component: 'techniek', maxUren: 36 }
];

const NIVEAU_GEWICHT = { rood: 3, oranje: 2, groen: 1, uit: 0 };

// Een workflow is groen als de laatste geslaagde run recent genoeg is. Nooit geslaagd of niet te meten is oranje, te oud is rood.
function beoordeelRun({ laatsteSucces, maxUren, nu = Date.now(), gemeten = true, nooitGeslaagdOranje = true }) {
  if (!gemeten) return { kleur: 'oranje', tekst: 'Kon niet worden gemeten' };
  if (!laatsteSucces) return nooitGeslaagdOranje ? { kleur: 'oranje', tekst: 'Nog nooit geslaagd gedraaid' } : { kleur: 'rood', tekst: 'Nog nooit geslaagd gedraaid' };
  const uren = (nu - Date.parse(laatsteSucces)) / UUR;
  if (!Number.isFinite(uren)) return { kleur: 'oranje', tekst: 'Tijdstip van de laatste run is onleesbaar' };
  if (uren > maxUren) return { kleur: 'rood', tekst: `Laatste geslaagde run was ${leeftijd(uren)} geleden, hoort binnen ${leeftijd(maxUren)}` };
  return { kleur: 'groen', tekst: `Laatste geslaagde run ${leeftijd(uren)} geleden` };
}

function leeftijd(uren) {
  if (uren < 1) return 'minder dan een uur';
  if (uren < 48) return `${Math.round(uren)} uur`;
  return `${Math.round(uren / 24)} dagen`;
}

// Slechtste kleur van een lijst onderdelen. Een lege lijst is oranje: er is niets gemeten.
function slechtste(kleuren) {
  const lijst = (kleuren || []).filter((k) => k && k !== 'uit');
  if (!lijst.length) return 'oranje';
  return lijst.reduce((a, b) => (NIVEAU_GEWICHT[b] > NIVEAU_GEWICHT[a] ? b : a), 'groen');
}

// Zet een signaal uit de cockpit om naar het onderdeel waar het bij hoort.
function componentVanSignaal(s) {
  const t = String((s && s.tekst) || '');
  if (/geblokkeerd|niet in Google|noindex|canonical|paginabron/i.test(t)) return 'veiligheid';
  if (/interne link/i.test(t)) return 'links';
  if (/kannibalisatie/i.test(t)) return 'kannibalisatie';
  if (/AI meting|AI zichtbaarheid/i.test(t)) return 'ai_meting';
  const soort = s && s.soort;
  if (soort === 'data') return 'prestaties';
  if (soort === 'klant') return 'portaal';
  if (soort === 'kwaliteit') return 'kwaliteit';
  if (soort === 'blog' || soort === 'techniek') return 'publicatie';
  return 'publicatie';
}

const COMPONENT_NAMEN = {
  portaal: 'Portaal',
  ai_meting: 'AI meting',
  prestaties: 'Prestaties',
  publicatie: 'Publicatie',
  links: 'Links',
  kannibalisatie: 'Kannibalisatie',
  veiligheid: 'Veiligheid',
  kwaliteit: 'Kwaliteit'
};
const COMPONENT_VOLGORDE = ['portaal', 'publicatie', 'kwaliteit', 'prestaties', 'ai_meting', 'links', 'kannibalisatie', 'veiligheid'];

// Per klant de onderdelen met een kleur. machine = de uitkomst van de bewaakte workflows (per onderdeel).
function componentenVoorKlant({ klant, signalen = [], machine = {}, instellingen = {} }) {
  const per = {};
  for (const id of COMPONENT_VOLGORDE) per[id] = [];
  for (const s of signalen) {
    if (!s || (s.niveau !== 'rood' && s.niveau !== 'oranje')) continue;
    per[componentVanSignaal(s)].push({ kleur: s.niveau, tekst: s.tekst });
  }
  const uit = [];
  for (const id of COMPONENT_VOLGORDE) {
    let kleur = slechtste([...per[id].map((x) => x.kleur), 'groen']);
    let tekst = per[id].length ? per[id][0].tekst : 'Draait goed';
    // Onderdelen die van een gedeelde workflow afhangen krijgen ook de uitkomst van het echte bewijs.
    const gedeeld = machine[id];
    if (gedeeld && gedeeld.kleur && gedeeld.kleur !== 'groen' && id !== 'publicatie' && id !== 'prestaties') {
      if (NIVEAU_GEWICHT[gedeeld.kleur] > NIVEAU_GEWICHT[kleur]) { kleur = gedeeld.kleur; tekst = gedeeld.tekst; }
    }
    if (id === 'ai_meting' && instellingen.aiMeting === false) { kleur = 'uit'; tekst = 'Staat uit voor deze klant'; }
    if (id === 'kannibalisatie' && String(instellingen.kannibalisatie || '').toLowerCase() === 'uit') { kleur = 'uit'; tekst = 'Staat uit voor deze klant'; }
    uit.push({ id, naam: COMPONENT_NAMEN[id], kleur, tekst, aantal: per[id].length });
  }
  return { klant: klant.id, naam: klant.naam, componenten: uit, kleur: slechtste(uit.map((c) => c.kleur)) };
}

// Wat moet er gebeuren met de nieuwe stand ten opzichte van de vorige? Pure functie, getest.
// vorige: { status, sinds, gemeld } of null. Geeft { actie, bijwerken } terug.
function beslisOverGang({ vorige, nieuw, nu = Date.now() }) {
  const was = vorige ? vorige.status : null;
  const bijwerken = !vorige || vorige.status !== nieuw;
  let actie = 'geen';
  if (nieuw === 'rood') {
    const gemeld = vorige && vorige.gemeld ? Date.parse(vorige.gemeld) : NaN;
    if (was !== 'rood') actie = 'meld_rood';
    else if (!Number.isFinite(gemeld) || nu - gemeld > HERINNERING_UREN * UUR) actie = 'herinner_rood';
  } else if (was === 'rood') {
    actie = 'meld_hersteld';
  }
  return { actie, bijwerken };
}

function telegramTekst({ actie, titel, tekst }) {
  if (actie === 'meld_hersteld') return `Weer in orde: ${titel}. ${tekst}`;
  if (actie === 'herinner_rood') return `Nog steeds rood: ${titel}. ${tekst}`;
  return `Rood: ${titel}. ${tekst}`;
}

// Laatste rij per sleutel van de status rijen (de rijen staan op volgorde van aanmaken).
function huidigeStanden(rijen) {
  const kaart = {};
  for (const r of rijen || []) {
    if (r && r.soort === 'status' && r.sleutel) kaart[r.sleutel] = r;
  }
  return kaart;
}

// ---- Echte metingen ----

function getApiKey() {
  const key = process.env.N8N_API_KEY;
  if (!key) throw new Error('N8N_API_KEY is niet gezet');
  return key;
}

async function n8nGet(pad, fetchFn = globalThis.fetch) {
  const res = await fetchFn(`${N8N_BASE_URL}/api/v1${pad}`, { headers: { 'X-N8N-API-KEY': getApiKey() }, signal: AbortSignal.timeout(20000) });
  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (e) { /* geen json */ }
  if (!res.ok) throw new Error(`n8n gaf ${res.status}`);
  return data;
}

async function meetN8n(deps = {}) {
  try {
    await (deps.n8nGet || n8nGet)('/workflows?limit=1');
    return { sleutel: 'machine:n8n', naam: 'n8n bereikbaar', kleur: 'groen', tekst: 'De n8n server antwoordt' };
  } catch (err) {
    return { sleutel: 'machine:n8n', naam: 'n8n bereikbaar', kleur: 'rood', tekst: `n8n antwoordt niet: ${err.message}` };
  }
}

// Laatste geslaagde run van een workflow, en of er sindsdien alleen maar fouten waren.
async function meetWorkflow(w, deps = {}) {
  const get = deps.n8nGet || n8nGet;
  const nu = deps.nu || Date.now();
  try {
    // Eerst: bestaat de workflow nog en staat hij aan? Een gearchiveerde of uitgezette workflow is nooit "gewoon nog niet gedraaid".
    let wf = null;
    try { wf = await get(`/workflows/${encodeURIComponent(w.id)}`); } catch (err) {
      if (/\b404\b/.test(err.message)) return { sleutel: `machine:wf:${w.id}`, naam: w.naam, component: w.component, kleur: 'rood', tekst: 'Deze workflow bestaat niet meer in n8n' };
    }
    if (wf && (wf.isArchived || wf.active === false)) {
      return { sleutel: `machine:wf:${w.id}`, naam: w.naam, component: w.component, kleur: 'rood', tekst: wf.isArchived ? 'Deze workflow is gearchiveerd' : 'Deze workflow staat uit' };
    }
    const ok = await get(`/executions?workflowId=${encodeURIComponent(w.id)}&status=success&limit=1`);
    const laatste = ((ok.data || [])[0] || {}).startedAt || null;
    const b = beoordeelRun({ laatsteSucces: laatste, maxUren: w.maxUren, nu });
    return { sleutel: `machine:wf:${w.id}`, naam: w.naam, component: w.component, kleur: b.kleur, tekst: b.tekst };
  } catch (err) {
    const b = beoordeelRun({ gemeten: false });
    return { sleutel: `machine:wf:${w.id}`, naam: w.naam, component: w.component, kleur: b.kleur, tekst: `${b.tekst}: ${err.message}` };
  }
}

// Echte aanroep van de onderwerpcontrole: met een lege lijst bestaande onderwerpen kost dit geen AI aanroep.
async function meetOnderwerpcontrole(deps = {}) {
  const fetchFn = deps.fetch || globalThis.fetch;
  try {
    const res = await fetchFn(`${N8N_BASE_URL}/webhook/${ONDERWERPCONTROLE_PAD}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Systeemcheck', taal: 'nl', producten: 'Blogr.', kandidaten: [{ titel: 'Systeemcheck test', hoofdkeyword: 'systeemcheck test', cluster: '' }], bestaand: [] }),
      signal: AbortSignal.timeout(60000)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !Array.isArray(data.resultaten) || !data.resultaten.length) {
      return { sleutel: 'machine:onderwerpcontrole', naam: 'Onderwerpcontrole', component: 'kannibalisatie', kleur: 'rood', tekst: `Gaf geen bruikbaar antwoord (status ${res.status})` };
    }
    return { sleutel: 'machine:onderwerpcontrole', naam: 'Onderwerpcontrole', component: 'kannibalisatie', kleur: 'groen', tekst: 'Geeft een geldig antwoord op een echte aanroep' };
  } catch (err) {
    return { sleutel: 'machine:onderwerpcontrole', naam: 'Onderwerpcontrole', component: 'kannibalisatie', kleur: 'rood', tekst: `Niet bereikbaar: ${err.message}` };
  }
}

// ---- Opslag in de n8n tabel systeemcontrole ----

async function leesRijen(deps = {}) {
  const get = deps.n8nGet || n8nGet;
  const rijen = [];
  let cursor = '';
  for (let i = 0; i < 20; i++) {
    const data = await get(`/data-tables/${TABEL_ID}/rows?limit=250${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
    rijen.push(...(data.data || []));
    if (!data.nextCursor) break;
    cursor = data.nextCursor;
  }
  return rijen;
}

async function n8nPost(pad, body, fetchFn = globalThis.fetch) {
  const res = await fetchFn(`${N8N_BASE_URL}/api/v1${pad}`, {
    method: 'POST', headers: { 'X-N8N-API-KEY': getApiKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}), signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`n8n gaf ${res.status}`);
  return res.json().catch(() => ({}));
}

async function schrijfRijen(rijen, deps = {}) {
  if (!rijen.length) return;
  const fetchFn = deps.fetch || globalThis.fetch;
  const res = await fetchFn(`${N8N_BASE_URL}/api/v1/data-tables/${TABEL_ID}/rows`, {
    method: 'POST',
    headers: { 'X-N8N-API-KEY': getApiKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: rijen, returnType: 'count' }),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`Opslaan in systeemcontrole mislukte (${res.status})`);
}

async function stuurTelegram(tekst, deps = {}) {
  const fetchFn = deps.fetch || globalThis.fetch;
  try {
    const res = await fetchFn(`${N8N_BASE_URL}/webhook/stuur-telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, message: tekst }),
      signal: AbortSignal.timeout(20000)
    });
    return res.ok;
  } catch (err) {
    console.error('[systeemcheck] Telegram melding mislukt:', err.message);
    return false;
  }
}

// Verwerkt de nieuwe standen: bepaalt meldingen, schrijft veranderde standen en het logboek.
// onderdelen: [{ sleutel, titel, kleur, tekst, klant, component }]
async function verwerkStanden(onderdelen, vorigeKaart, deps = {}) {
  const nu = deps.nu || Date.now();
  const nuIso = new Date(nu).toISOString();
  const zend = deps.stuurTelegram || stuurTelegram;
  const wachtrij = [];
  const klaar = [];
  for (const o of onderdelen) {
    if (o.kleur === 'uit') continue;
    const vorige = vorigeKaart[o.sleutel] || null;
    const { actie, bijwerken } = beslisOverGang({ vorige, nieuw: o.kleur, nu });
    const item = { o, vorige, actie, bijwerken, gemeld: vorige ? vorige.gemeld || '' : '' };
    if (actie !== 'geen') wachtrij.push(item);
    klaar.push(item);
  }
  // Meer dan drie meldingen in een ronde (bijvoorbeeld een gedeelde fout bij elke klant) gaan als een bericht.
  const meldingen = [];
  const groepen = { meld_rood: [], herinner_rood: [], meld_hersteld: [] };
  for (const w of wachtrij) groepen[w.actie].push(w);
  for (const [actie, lijst] of Object.entries(groepen)) {
    if (!lijst.length) continue;
    const eenBericht = lijst.length > 3;
    const berichten = eenBericht
      ? [{ items: lijst, tekst: telegramTekst({ actie, titel: `${lijst.length} onderdelen`, tekst: lijst.slice(0, 6).map((w) => w.o.titel).join(', ') + (lijst.length > 6 ? ' en meer' : '') + '. Kijk in de cockpit.' }) }]
      : lijst.map((w) => ({ items: [w], tekst: telegramTekst({ actie, titel: w.o.titel, tekst: w.o.tekst }) }));
    for (const b of berichten) {
      const gelukt = await zend(b.tekst, deps);
      for (const w of b.items) {
        meldingen.push({ sleutel: w.o.sleutel, actie, verstuurd: gelukt });
        // Alleen als het bericht echt is verstuurd telt het als gemeld. Anders proberen we het de volgende ronde opnieuw.
        if (gelukt) w.gemeld = actie === 'meld_hersteld' ? '' : nuIso;
        else if (actie === 'meld_rood') w.gemeld = '';
      }
    }
  }
  const nieuweRijen = [];
  for (const { o, vorige, bijwerken, gemeld } of klaar) {
    const gemeldVerandert = gemeld !== (vorige ? vorige.gemeld || '' : '');
    if (bijwerken || gemeldVerandert) {
      nieuweRijen.push({
        soort: 'status', sleutel: o.sleutel, klant: o.klant || '', component: o.component || '', status: o.kleur,
        tekst: String(o.tekst || '').slice(0, 500), sinds: bijwerken ? nuIso : (vorige.sinds || nuIso), gemeten_op: nuIso, gemeld
      });
    }
    if (bijwerken && (o.kleur === 'rood' || (vorige && vorige.status === 'rood'))) {
      nieuweRijen.push({
        soort: 'logboek', sleutel: o.sleutel, klant: o.klant || '', component: o.component || '', status: o.kleur,
        tekst: `${o.titel}: ${o.tekst}`.slice(0, 500), sinds: nuIso, gemeten_op: nuIso, gemeld: ''
      });
    }
  }
  if (nieuweRijen.length) await schrijfRijen(nieuweRijen, deps);
  return { meldingen, geschreven: nieuweRijen.length };
}

// Een verbetering die het systeem zelf heeft doorgevoerd (bijvoorbeeld ontbrekende livedatums ingevuld):
// een rij in het logboek en een korte Telegram. Mislukt Telegram, dan probeert de volgende ronde het opnieuw.
async function meldVerbetering({ soort, tekst, component = '' }, deps = {}) {
  const nu = deps.nu || Date.now();
  const nuIso = new Date(nu).toISOString();
  const herstel = deps.herstel || require('./systeemherstel');
  const gelukt = await (deps.stuurTelegram || stuurTelegram)(herstel.telegramVerbeterd(tekst), deps);
  await schrijfRijen([{ soort: 'verbeterd', sleutel: `verbeterd:${soort}:${nuIso}`, klant: '', component, status: 'gelukt', tekst: String(tekst).slice(0, 500), sinds: nuIso, gemeten_op: nuIso, gemeld: gelukt ? nuIso : '' }], deps);
  return gelukt;
}

// ---- Hele check ----

let laatste = { op: 0, data: null, bezig: null };

async function draaiSysteemcheck(deps = {}) {
  const nu = deps.nu || Date.now();
  const cockpit = deps.cockpit || require('./cockpit');
  const problemen = [];

  const [n8n, onderwerp, ...workflows] = await Promise.all([
    meetN8n(deps),
    meetOnderwerpcontrole(deps),
    ...BEWAAKTE_WORKFLOWS.map((w) => meetWorkflow(w, deps))
  ]);

  let cock = null;
  try { cock = await cockpit.getCockpit({ ververs: true }); } catch (err) { problemen.push(`De cockpit kon niet worden opgebouwd: ${err.message}`); }
  if (cock && Array.isArray(cock.problemen)) problemen.push(...cock.problemen);

  const portaal = cock
    ? { sleutel: 'machine:portaal', naam: 'Portaal en Notion', kleur: cock.problemen && cock.problemen.length ? 'oranje' : 'groen', tekst: cock.problemen && cock.problemen.length ? cock.problemen[0] : 'Portaal leest Notion en n8n zonder fouten' }
    : { sleutel: 'machine:portaal', naam: 'Portaal en Notion', kleur: 'rood', tekst: problemen[0] || 'De cockpit kon niet worden opgebouwd' };

  const gedeeldeSignalen = ((cock && cock.gedeeld && cock.gedeeld.signalen) || []).filter((s) => s.niveau === 'rood' || s.niveau === 'oranje');
  const fouten = {
    sleutel: 'machine:fouten', naam: 'Mislukte runs in n8n',
    kleur: gedeeldeSignalen.length ? slechtste(gedeeldeSignalen.map((s) => s.niveau)) : 'groen',
    tekst: gedeeldeSignalen.length ? gedeeldeSignalen[0].tekst : 'Geen mislukte of vastgelopen workflows'
  };

  const machineOnderdelen = [n8n, portaal, onderwerp, fouten, ...workflows];
  // Per onderdeel de slechtste uitkomst van de bewaakte workflows, om per klant mee te wegen.
  const machinePerComponent = {};
  for (const m of [onderwerp, ...workflows]) {
    const c = m.component;
    if (!c) continue;
    if (!machinePerComponent[c] || NIVEAU_GEWICHT[m.kleur] > NIVEAU_GEWICHT[machinePerComponent[c].kleur]) machinePerComponent[c] = { kleur: m.kleur, tekst: `${m.naam}: ${m.tekst}` };
  }

  const klanten = ((cock && cock.klanten) || []).filter((k) => k.kleur !== 'uit').map((k) => componentenVoorKlant({
    klant: { id: k.id, naam: k.naam },
    signalen: k.signalen || [],
    machine: machinePerComponent,
    instellingen: {}
  }));

  // Fase 3: eigen bewijs per klant voor Prestaties en AI meting. Kan het bewijs niet gelezen worden, dan wordt dat oranje, nooit groen.
  try {
    const bewijsModule = deps.klantBewijs || require('./klantBewijs');
    const { tabellen, fouten: tabelFouten } = await bewijsModule.leesBewijsTabellen(deps.n8nGet || n8nGet);
    const bewijs = bewijsModule.beoordeelKlanten({ klanten: klanten.map((k) => ({ id: k.klant, naam: k.naam })), tabellen, fouten: tabelFouten, nu });
    for (const k of klanten) {
      k.componenten = bewijsModule.pasBewijsToe(k.componenten, bewijs[k.klant], NIVEAU_GEWICHT);
      k.kleur = slechtste(k.componenten.map((c) => c.kleur));
    }
  } catch (err) {
    problemen.push(`Bewijs per klant kon niet worden gemeten: ${err.message}`);
  }

  const onderdelen = [
    ...machineOnderdelen.map((m) => ({ sleutel: m.sleutel, titel: m.naam, kleur: m.kleur, tekst: m.tekst, klant: '', component: 'machinekamer' })),
    ...klanten.flatMap((k) => k.componenten.map((c) => ({ sleutel: `klant:${k.klant}:${c.id}`, titel: `${k.naam}, ${c.naam}`, kleur: c.kleur, tekst: c.tekst, klant: k.klant, component: c.id })))
  ];

  let opslagFout = '';
  let meldingen = [];
  let verbeterd = [];
  try {
    const rijen = await leesRijen(deps);
    const uit = await verwerkStanden(onderdelen, huidigeStanden(rijen), deps);
    meldingen = uit.meldingen;
    // Fase 2: veilig zelf herstellen en het logboek voor het scherm. Een fout hier mag de check zelf nooit stoppen.
    try {
      const herstel = deps.herstel || require('./systeemherstel');
      const h = await herstel.draaiHerstel({
        bewaakt: BEWAAKTE_WORKFLOWS, rijen, nu,
        io: { get: deps.n8nGet || n8nGet, post: deps.n8nPost || n8nPost, schrijf: (r) => schrijfRijen(r, deps), telegram: (t) => (deps.stuurTelegram || stuurTelegram)(t, deps) }
      });
      verbeterd = herstel.logboekVoorScherm([...rijen, ...h.nieuw]);
    } catch (err) {
      problemen.push(`Zelfherstel mislukte: ${err.message}`);
    }
  } catch (err) {
    // Kan de uitkomst niet worden opgeslagen, dan weten we ook niet wat al gemeld is. Dat is zelf een reden voor aandacht.
    opslagFout = err.message;
    problemen.push(`Opslaan van de systeemcheck mislukte: ${err.message}`);
  }

  return {
    bijgewerkt: new Date(nu).toISOString(),
    machinekamer: machineOnderdelen,
    klanten,
    meldingen,
    verbeterd,
    opslagFout,
    problemen,
    rood: onderdelen.filter((o) => o.kleur === 'rood').length,
    oranje: onderdelen.filter((o) => o.kleur === 'oranje').length
  };
}

async function getSysteemcheck({ ververs = false } = {}) {
  if (!ververs && laatste.data) return laatste.data;
  if (laatste.bezig) return laatste.bezig;
  laatste.bezig = draaiSysteemcheck()
    .then((data) => { laatste = { op: Date.now(), data, bezig: null }; return data; })
    .catch((err) => { laatste.bezig = null; throw err; });
  return laatste.bezig;
}

// Voor de externe bewaker: hoe oud is de laatste check, en is die gelukt?
function gezondheid(nu = Date.now()) {
  if (!laatste.data) return { ok: false, reden: 'De systeemcheck heeft nog niet gedraaid', leeftijdMinuten: null };
  const minuten = Math.round((nu - laatste.op) / 60000);
  return { ok: minuten <= 150 && !laatste.data.opslagFout, leeftijdMinuten: minuten, rood: laatste.data.rood, oranje: laatste.data.oranje, opslagFout: laatste.data.opslagFout || '' };
}

function start() {
  const rond = () => getSysteemcheck({ ververs: true }).catch((err) => console.error('[systeemcheck] ronde mislukt:', err.message));
  setTimeout(rond, 2 * 60 * 1000).unref();
  setInterval(rond, UUR).unref();
}

module.exports = {
  BEWAAKTE_WORKFLOWS,
  beoordeelRun,
  slechtste,
  componentVanSignaal,
  componentenVoorKlant,
  beslisOverGang,
  telegramTekst,
  huidigeStanden,
  verwerkStanden,
  meetWorkflow,
  meetN8n,
  meetOnderwerpcontrole,
  meldVerbetering,
  draaiSysteemcheck,
  getSysteemcheck,
  gezondheid,
  start
};
