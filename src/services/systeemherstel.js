// Systeemherstel (1-12-2026, fase 2): het systeem herstelt zelf wat veilig kan en meldt het daarna.
//
// Regels uit het ontwerp:
//   1. Alleen veilige, terugdraaibare dingen. Nu: een mislukte run van een bewaakte workflow een keer opnieuw starten.
//   2. Nooit publiceren, content herschrijven, credentials aanraken of klanten mailen.
//   3. Eerst herstarten en pas melden als de volgende run echt is geslaagd. Dan staat er "hersteld" en nooit "ik heb het geprobeerd".
//   4. Maximaal een herstart per mislukte run en maximaal een per workflow per 6 uur, zodat er nooit een lus ontstaat.
//   5. Elke herstel staat in het logboek (n8n tabel systeemcontrole, soort 'verbeterd') en krijgt een korte Telegram.
//
// De beslissingen zijn pure functies en worden getest in test/systeemherstel.test.js.

const UUR = 60 * 60 * 1000;
const MIN_TUSSEN_HERSTARTS_UUR = 6;
const MAX_LEEFTIJD_FOUT_UUR = 24;

// Alleen workflows waarvan een herstart geen dubbele gevolgen heeft. AI meting kost geld per aanroep en blijft er buiten.
// Kannibalisatie (OFaqM2j9kr7LsjL1) en Linkbeheer (c3ijN25FN8Dm2X8M) staan hier bewust niet in (2-12-2026):
// ze passen live klantpagina's aan. n8n start een herstart bij de mislukte node met de oude gegevens van die run,
// dus een link kan dan dubbel of zonder de nieuwste controles worden geplaatst. Hun wekelijkse run is de herstart,
// en een mislukte run blijft rood zodat Dylan het ziet.
const HERSTARTBAAR = new Set([
  'jRS3dJpkQCDkJbuE', // Basecamp publicatie sync
  'fSzlxcOugBitYc8P', // PPExport publicatie sync
  'vSTJQb8L9tjUGMfu', // Prestatie orchestrator
  'WnrIvt3dEWeT0gCf'  // Kwaliteitscheck
]);

function tijd(iso) {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? t : null;
}

// Beslist of een mislukte run opnieuw gestart mag worden.
// fout: { id, startedAt } laatste mislukte run. laatsteSucces: iso of null.
// eerdereHerstarts: rijen soort 'verbeterd' voor deze workflow, met sleutel herstel:<workflowId>:<executionId> en gemeten_op.
function beslisHerstart({ workflowId, fout, laatsteSucces, eerdereHerstarts = [], nu = Date.now() }) {
  if (!HERSTARTBAAR.has(workflowId)) return { doen: false, reden: 'Deze workflow wordt nooit automatisch herstart' };
  if (!fout || !fout.id) return { doen: false, reden: 'Geen mislukte run' };
  const foutTijd = tijd(fout.startedAt);
  if (foutTijd === null) return { doen: false, reden: 'Starttijd van de fout onbekend' };
  const succesTijd = tijd(laatsteSucces);
  if (succesTijd !== null && succesTijd >= foutTijd) return { doen: false, reden: 'Er is sinds de fout al een run geslaagd' };
  if (nu - foutTijd > MAX_LEEFTIJD_FOUT_UUR * UUR) return { doen: false, reden: 'De fout is te oud om blind opnieuw te starten' };
  const sleutel = `herstel:${workflowId}:${fout.id}`;
  if (eerdereHerstarts.some((r) => r.sleutel === sleutel)) return { doen: false, reden: 'Deze run is al een keer opnieuw gestart' };
  const laatsteStart = Math.max(0, ...eerdereHerstarts.map((r) => tijd(r.gemeten_op) || 0));
  if (nu - laatsteStart < MIN_TUSSEN_HERSTARTS_UUR * UUR) return { doen: false, reden: 'Deze workflow is net al herstart' };
  return { doen: true, sleutel };
}

// Bekijkt herstarts die nog wachten op uitkomst. Gelukt als er na de herstart een geslaagde run is.
// open: rijen soort 'verbeterd' met status 'bezig'. succesPerWorkflow: { workflowId: iso }.
function beoordeelHerstarts({ open = [], succesPerWorkflow = {}, nu = Date.now() }) {
  return open.map((r) => {
    const workflowId = String(r.sleutel || '').split(':')[1];
    const start = tijd(r.gemeten_op);
    const succes = tijd(succesPerWorkflow[workflowId]);
    if (start !== null && succes !== null && succes >= start) return { rij: r, uitkomst: 'gelukt' };
    if (start !== null && nu - start > 3 * UUR) return { rij: r, uitkomst: 'mislukt' };
    return { rij: r, uitkomst: 'wacht' };
  });
}

function telegramHersteld(naam) {
  return `Verbeterd door het systeem: ${naam} was mislukt, is opnieuw gestart en daarna geslaagd.`;
}

// Voert een herstelronde uit. bewaakt: [{ id, naam }]. io: { get, post, schrijf, telegram } (door systeemcheck aangereikt).
// Geeft de nieuwe logboekrijen terug en de lijst met wat er gebeurde. Een fout in een stap stopt de rest nooit.
async function draaiHerstel({ bewaakt, rijen, io, nu = Date.now() }) {
  const nuIso = new Date(nu).toISOString();
  const verbeterd = rijen.filter((r) => r.soort === 'verbeterd');
  // Laatste rij per sleutel is de huidige stand van die herstart.
  const perSleutel = {};
  for (const r of verbeterd) {
    if (!perSleutel[r.sleutel] || String(r.gemeten_op) >= String(perSleutel[r.sleutel].gemeten_op)) perSleutel[r.sleutel] = r;
  }
  const nieuw = [];
  const gedaan = [];
  const succesPerWorkflow = {};
  const succesVan = async (id) => {
    if (id in succesPerWorkflow) return succesPerWorkflow[id];
    try {
      const ok = await io.get(`/executions?workflowId=${encodeURIComponent(id)}&status=success&limit=1`);
      succesPerWorkflow[id] = ((ok.data || [])[0] || {}).startedAt || null;
    } catch (err) { succesPerWorkflow[id] = null; }
    return succesPerWorkflow[id];
  };

  // Stap 1: uitkomst van eerdere herstarts. Alleen bij echt succes een Telegram.
  const open = Object.values(perSleutel).filter((r) => r.status === 'bezig');
  for (const r of open) await succesVan(String(r.sleutel).split(':')[1]);
  for (const { rij, uitkomst } of beoordeelHerstarts({ open, succesPerWorkflow, nu })) {
    if (uitkomst === 'wacht') continue;
    const naam = (bewaakt.find((w) => w.id === String(rij.sleutel).split(':')[1]) || {}).naam || rij.klant || 'Een workflow';
    let gemeld = '';
    if (uitkomst === 'gelukt') gemeld = (await io.telegram(telegramHersteld(naam))) ? nuIso : '';
    nieuw.push({ soort: 'verbeterd', sleutel: rij.sleutel, klant: naam, component: rij.component || '', status: uitkomst, tekst: uitkomst === 'gelukt' ? `${naam}: mislukte run opnieuw gestart en daarna geslaagd` : `${naam}: opnieuw gestart maar nog niet geslaagd, blijft rood`, sinds: rij.sinds || nuIso, gemeten_op: nuIso, gemeld });
    gedaan.push({ naam, uitkomst });
  }
  // Een gelukt-rij waarvan de Telegram mislukte wordt de volgende ronde opnieuw geprobeerd.
  for (const r of Object.values(perSleutel)) {
    if (r.status !== 'gelukt' || r.gemeld) continue;
    const tekst = String(r.sleutel).startsWith('herstel:') ? telegramHersteld(r.klant || 'Een workflow') : telegramVerbeterd(r.tekst);
    const gelukt = await io.telegram(tekst);
    if (gelukt) nieuw.push({ ...r, gemeld: nuIso, gemeten_op: nuIso });
  }

  // Stap 2: nieuwe herstarts voor workflows met een mislukte run.
  for (const w of bewaakt) {
    if (!HERSTARTBAAR.has(w.id)) continue;
    try {
      const fouten = await io.get(`/executions?workflowId=${encodeURIComponent(w.id)}&status=error&limit=1`);
      const fout = (fouten.data || [])[0];
      if (!fout) continue;
      const eerdere = verbeterd.filter((r) => String(r.sleutel).split(':')[1] === w.id);
      const besluit = beslisHerstart({ workflowId: w.id, fout: { id: String(fout.id), startedAt: fout.startedAt }, laatsteSucces: await succesVan(w.id), eerdereHerstarts: eerdere, nu });
      if (!besluit.doen) continue;
      await io.post(`/executions/${encodeURIComponent(fout.id)}/retry`, { loadWorkflow: false });
      nieuw.push({ soort: 'verbeterd', sleutel: besluit.sleutel, klant: w.naam, component: w.component || '', status: 'bezig', tekst: `${w.naam}: mislukte run opnieuw gestart`, sinds: nuIso, gemeten_op: nuIso, gemeld: '' });
      gedaan.push({ naam: w.naam, uitkomst: 'herstart' });
    } catch (err) {
      console.error(`[systeemherstel] ${w.naam}:`, err.message);
    }
  }
  if (nieuw.length) await io.schrijf(nieuw);
  return { nieuw, gedaan };
}

// Laatste herstellogboek voor het scherm, nieuwste eerst, een regel per herstel.
function logboekVoorScherm(rijen, max = 15) {
  const perSleutel = {};
  for (const r of rijen.filter((x) => x.soort === 'verbeterd')) {
    if (!perSleutel[r.sleutel] || String(r.gemeten_op) >= String(perSleutel[r.sleutel].gemeten_op)) perSleutel[r.sleutel] = r;
  }
  return Object.values(perSleutel)
    .sort((a, b) => String(b.gemeten_op).localeCompare(String(a.gemeten_op)))
    .slice(0, max)
    .map((r) => ({ op: r.gemeten_op, status: r.status, tekst: r.tekst, klant: r.klant }));
}

function telegramVerbeterd(tekst) {
  return `Verbeterd door het systeem: ${tekst}`;
}

module.exports = {
  telegramVerbeterd,
  draaiHerstel,
  logboekVoorScherm,
  HERSTARTBAAR,
  MIN_TUSSEN_HERSTARTS_UUR,
  beslisHerstart,
  beoordeelHerstarts,
  telegramHersteld
};
