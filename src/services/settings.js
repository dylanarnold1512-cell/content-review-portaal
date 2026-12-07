// Live schakelaars per klant (reviewEnabled / performanceEnabled), opgeslagen
// in een eigen Notion-database "Portaal Instellingen" (los van de klanten hun
// eigen werkruimtes — dit is Advertisr's eigen interne database). Zo kan Dylan
// dit via het adminpaneel (of rechtstreeks in Notion) aanpassen zonder dat er
// een nieuwe deploy nodig is.
//
// clients.js blijft de fallback: als deze database niet bereikbaar is (token
// mist, Notion plat) valt het portaal terug op de waarden die daar hardcoded
// staan, zodat een storing in deze laag nooit het hele portaal platlegt.

const { Client } = require('@notionhq/client');

const SETTINGS_DATABASE_ID = process.env.NOTION_SETTINGS_DATABASE_ID || 'ab1545ee0ed04c4ba361450554a8dace';
const CACHE_TTL_MS = 30 * 1000;

const PROPERTY_BY_FIELD = {
  reviewEnabled: 'Review ingeschakeld',
  performanceEnabled: 'Prestaties ingeschakeld',
  ideaEnrichmentEnabled: 'Ideeën-verrijking ingeschakeld',
  merkprofiel: 'Merkprofiel ingeschakeld',
  merkprofielNaarKennisdocument: 'Merkprofiel naar Kennisdocument',
  aiZichtbaarheid: 'AI zichtbaarheid ingeschakeld',
  paginameting: 'Paginameting',
  internAutomatisering: 'Automatisering intern',
  feedbackOnthouden: 'Feedback onthouden'
};

// Producten per klant (Pagr. stap 4). Leeg of onbekend telt als Blogr., zodat bestaande klanten niets merken.
const PRODUCT_WAARDEN = ['Blogr.', 'Pagr.', 'Beide', 'Geen van beide'];
function normaliseerProducten(waarde) {
  const w = String(waarde || '').trim();
  return PRODUCT_WAARDEN.includes(w) ? w : 'Blogr.';
}
function productVlaggen(producten) {
  const p = normaliseerProducten(producten);
  return { blogr: p === 'Blogr.' || p === 'Beide', pagr: p === 'Pagr.' || p === 'Beide' };
}

const KLANTSTATUS_WAARDEN = ['actief', 'gepauzeerd', 'beëindigd'];

// Leeg of onbekend telt als actief, zodat een klant nooit per ongeluk
// afgesloten wordt door een ontbrekende of foute waarde in Notion.
function normaliseerKlantstatus(waarde) {
  const w = String(waarde || '').trim().toLowerCase();
  return KLANTSTATUS_WAARDEN.includes(w) ? w : 'actief';
}

function klantstatusMelding(status) {
  if (status === 'gepauzeerd') return 'Dit portaal is tijdelijk gepauzeerd. Neem contact op met Advertisr als je vragen hebt.';
  if (status === 'beëindigd') return 'Dit portaal is niet meer beschikbaar. Neem contact op met Advertisr als je vragen hebt.';
  return '';
}

let notion = null;
function getNotionClient() {
  if (notion) return notion;
  const token = process.env.NOTION_TOKEN_ADMIN;
  if (!token) {
    throw new Error(
      'NOTION_TOKEN_ADMIN is niet gezet — het adminpaneel kan niet bij de "Portaal Instellingen"-database. Zie README.'
    );
  }
  notion = new Client({ auth: token });
  return notion;
}

let cache = null; // { byClientId: Map<string, {pageId, naam, reviewEnabled, performanceEnabled}>, fetchedAt }

async function fetchAllFromNotion() {
  const client = getNotionClient();
  const byClientId = new Map();
  let cursor;
  do {
    const res = await client.databases.query({
      database_id: SETTINGS_DATABASE_ID,
      start_cursor: cursor,
      page_size: 100
    });
    for (const page of res.results) {
      const props = page.properties;
      const clientId = (props['Client ID']?.rich_text || []).map((t) => t.plain_text).join('').trim();
      if (!clientId) continue;
      byClientId.set(clientId, {
        pageId: page.id,
        naam: (props['Klant']?.title || []).map((t) => t.plain_text).join('') || clientId,
        reviewEnabled: Boolean(props['Review ingeschakeld']?.checkbox),
        performanceEnabled: Boolean(props['Prestaties ingeschakeld']?.checkbox),
        ideaEnrichmentEnabled: Boolean(props['Ideeën-verrijking ingeschakeld']?.checkbox),
        merkprofiel: Boolean(props['Merkprofiel ingeschakeld']?.checkbox),
        merkprofielNaarKennisdocument: Boolean(props['Merkprofiel naar Kennisdocument']?.checkbox),
        aiZichtbaarheid: Boolean(props['AI zichtbaarheid ingeschakeld']?.checkbox),
        klantstatus: normaliseerKlantstatus(props['Klantstatus']?.select?.name),
        producten: normaliseerProducten(props['Producten']?.select?.name),
        paginasPerMaand: typeof props["Pagina's per maand"]?.number === 'number' ? props["Pagina's per maand"].number : null,
        paginameting: Boolean(props['Paginameting']?.checkbox),
        internAutomatisering: Boolean(props['Automatisering intern']?.checkbox),
        feedbackOnthouden: Boolean(props['Feedback onthouden']?.checkbox),
        searchConsoleSite: (props['Search Console site']?.rich_text || []).map((t) => t.plain_text).join('').trim(),
        laatsteLogin: props['Laatste login']?.date?.start || '',
        productenIngesteld: PRODUCT_WAARDEN.includes(props['Producten']?.select?.name),
        klantstatusIngesteld: KLANTSTATUS_WAARDEN.includes(props['Klantstatus']?.select?.name)
      });
    }
    cursor = res.has_more ? res.next_cursor : undefined;
  } while (cursor);
  return byClientId;
}

async function getSettingsMap({ forceRefresh = false } = {}) {
  const isStale = !cache || Date.now() - cache.fetchedAt > CACHE_TTL_MS;
  if (forceRefresh || isStale) {
    try {
      const byClientId = await fetchAllFromNotion();
      cache = { byClientId, fetchedAt: Date.now() };
    } catch (err) {
      if (!cache) throw err;
      console.error('Kon "Portaal Instellingen" niet verversen, val terug op de laatst bekende waarden:', err.message);
    }
  }
  return cache ? cache.byClientId : new Map();
}

// Voor de publieke portaal-routes: geeft altijd een bruikbaar antwoord terug,
// valt stil terug op de waarden uit clients.js als Notion niet bereikbaar is.
async function getClientSettings(clientId, fallback = {}) {
  try {
    const map = await getSettingsMap();
    const settings = map.get(clientId);
    if (settings) {
      return {
        reviewEnabled: settings.reviewEnabled,
        performanceEnabled: settings.performanceEnabled,
        ideaEnrichmentEnabled: settings.ideaEnrichmentEnabled,
        merkprofiel: settings.merkprofiel,
        merkprofielNaarKennisdocument: settings.merkprofielNaarKennisdocument,
        aiZichtbaarheid: settings.aiZichtbaarheid,
        klantstatus: settings.klantstatus,
        paginasPerMaand: settings.paginasPerMaand,
        paginameting: settings.paginameting,
        internAutomatisering: settings.internAutomatisering,
        feedbackOnthouden: settings.feedbackOnthouden,
        searchConsoleSite: settings.searchConsoleSite,
        producten: settings.productenIngesteld ? settings.producten : normaliseerProducten(fallback.producten),
        ...productVlaggen(settings.productenIngesteld ? settings.producten : fallback.producten)
      };
    }
  } catch (err) {
    console.error(`Kon portaalinstellingen niet ophalen voor "${clientId}", val terug op clients.js:`, err.message);
  }
  return {
    reviewEnabled: Boolean(fallback.reviewEnabled),
    performanceEnabled: Boolean(fallback.performanceEnabled),
    ideaEnrichmentEnabled: Boolean(fallback.ideaEnrichmentEnabled),
    merkprofiel: Boolean(fallback.merkprofiel),
    merkprofielNaarKennisdocument: Boolean(fallback.merkprofielNaarKennisdocument),
    aiZichtbaarheid: Boolean(fallback.aiZichtbaarheid),
    klantstatus: normaliseerKlantstatus(fallback.klantstatus),
    paginasPerMaand: typeof fallback.paginasPerMaand === 'number' ? fallback.paginasPerMaand : null,
    paginameting: Boolean(fallback.paginameting),
    internAutomatisering: Boolean(fallback.internAutomatisering),
    feedbackOnthouden: Boolean(fallback.feedbackOnthouden),
    searchConsoleSite: '',
    producten: normaliseerProducten(fallback.producten),
    ...productVlaggen(fallback.producten)
  };
}

// Voor het adminpaneel: overzicht van alle klanten uit clients.js met hun
// huidige stand, inclusief een vlag of een klant nog geen rij in Notion heeft.
async function listAllSettings(clientsConfig) {
  const map = await getSettingsMap({ forceRefresh: true });
  return clientsConfig.map((c) => {
    const settings = map.get(c.id);
    return {
      id: c.id,
      naam: c.naam,
      heeftPrestaties: Boolean(c.performanceLogDatabaseId || c.performanceV2),
      reviewEnabled: settings ? settings.reviewEnabled : Boolean(c.reviewEnabled),
      performanceEnabled: settings ? settings.performanceEnabled : Boolean(c.performanceEnabled),
      ideaEnrichmentEnabled: settings ? settings.ideaEnrichmentEnabled : Boolean(c.ideaEnrichmentEnabled),
      heeftMerkprofiel: true,
      merkprofiel: settings ? settings.merkprofiel : Boolean(c.merkprofiel),
      merkprofielNaarKennisdocument: settings ? settings.merkprofielNaarKennisdocument : Boolean(c.merkprofielNaarKennisdocument),
      aiZichtbaarheid: settings ? settings.aiZichtbaarheid : Boolean(c.aiZichtbaarheid),
      klantstatus: settings ? settings.klantstatus : normaliseerKlantstatus(c.klantstatus),
      paginasPerMaand: settings ? settings.paginasPerMaand : null,
      paginameting: settings ? settings.paginameting : false,
      internAutomatisering: settings ? settings.internAutomatisering : false,
      feedbackOnthouden: settings ? settings.feedbackOnthouden : Boolean(c.feedbackOnthouden),
      searchConsoleSite: settings ? settings.searchConsoleSite : '',
      laatsteLogin: settings ? settings.laatsteLogin : '',
      producten: settings && settings.productenIngesteld ? settings.producten : normaliseerProducten(c.producten),
      // Leeg in Notion telt voor het portaal als actief, maar de n8n sync ziet dan geen status.
      klantstatusIngesteld: settings ? settings.klantstatusIngesteld : false,
      inNotion: Boolean(settings)
    };
  });
}

async function updateClientSetting(clientId, field, value) {
  const isStatus = field === 'klantstatus';
  const isProducten = field === 'producten';
  const isSite = field === 'searchConsoleSite';
  const propertyName = isStatus ? 'Klantstatus' : isProducten ? 'Producten' : field === 'paginasPerMaand' ? "Pagina's per maand" : isSite ? 'Search Console site' : PROPERTY_BY_FIELD[field];
  if (!propertyName) throw new Error(`Onbekend instellingveld: ${field}`);
  if (isStatus && !KLANTSTATUS_WAARDEN.includes(value)) throw new Error(`Onbekende klantstatus: ${value}`);
  if (isProducten && !PRODUCT_WAARDEN.includes(value)) throw new Error(`Onbekend product: ${value}`);
  const isAantal = field === 'paginasPerMaand';
  if (isAantal) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error('Pagina\'s per maand moet een geheel getal van 0 tot 100 zijn.');
  }
  if (isSite && String(value || '').length > 300) throw new Error('De Search Console site is te lang.');
  const waarde = isAantal ? { number: Number(value) }
    : isSite ? { rich_text: String(value || '').trim() ? [{ text: { content: String(value).trim() } }] : [] }
    : (isStatus || isProducten) ? { select: { name: value } } : { checkbox: Boolean(value) };

  const client = getNotionClient();
  const map = await getSettingsMap();
  const existing = map.get(clientId);

  if (existing) {
    await client.pages.update({
      page_id: existing.pageId,
      properties: { [propertyName]: waarde }
    });
  } else {
    // Nog geen rij voor deze klant in Notion — maak 'm aan op basis van clients.js.
    const { getClient } = require('../config/clients');
    const config = getClient(clientId);
    await client.pages.create({
      parent: { database_id: SETTINGS_DATABASE_ID },
      properties: {
        Klant: { title: [{ text: { content: config.naam } }] },
        'Client ID': { rich_text: [{ text: { content: clientId } }] },
        [propertyName]: waarde
      }
    });
  }

  // Meteen verversen zodat de wijziging direct terugkomt, ook in andere tabbladen.
  await getSettingsMap({ forceRefresh: true });
}

// Zet bij het aanmaken van een nieuwe klant meteen de instellingenrij: product, pagina's per maand, paginameting en
// Search Console site. Werkt ook voor een klant die nog niet in clients.js staat (de n8n verwerking maakt die later aan).
// Een bestaande rij wordt alleen aangevuld met wat is meegegeven, zodat nooit iets onbedoeld uitgaat.
async function zetNieuweKlant(clientId, naam, velden = {}) {
  const id = String(clientId || '').trim();
  if (!id) throw new Error('Geen Client ID, dus geen instellingen aangemaakt.');
  const producten = normaliseerProducten(velden.producten);
  const props = { Producten: { select: { name: producten } }, Klantstatus: { select: { name: 'actief' } } };
  const aantal = Number(velden.paginasPerMaand);
  if (velden.paginasPerMaand !== undefined && velden.paginasPerMaand !== '' && Number.isInteger(aantal) && aantal >= 0 && aantal <= 100) {
    props["Pagina's per maand"] = { number: aantal };
  }
  if (velden.paginameting !== undefined) props['Paginameting'] = { checkbox: Boolean(velden.paginameting) };
  const site = String(velden.searchConsoleSite || '').trim().slice(0, 300);
  if (site) props['Search Console site'] = { rich_text: [{ text: { content: site } }] };
  const flags = { reviewEnabled: 'Review ingeschakeld', performanceEnabled: 'Prestaties ingeschakeld', ideaEnrichmentEnabled: 'Ideeën-verrijking ingeschakeld' };
  for (const [veld, prop] of Object.entries(flags)) {
    if (velden[veld] !== undefined) props[prop] = { checkbox: Boolean(velden[veld]) };
  }
  const client = getNotionClient();
  const map = await getSettingsMap({ forceRefresh: true });
  const bestaand = map.get(id);
  if (bestaand) {
    await client.pages.update({ page_id: bestaand.pageId, properties: props });
  } else {
    await client.pages.create({
      parent: { database_id: SETTINGS_DATABASE_ID },
      properties: { Klant: { title: [{ text: { content: String(naam || id).slice(0, 200) } }] }, 'Client ID': { rich_text: [{ text: { content: id } }] }, ...props }
    });
  }
  await getSettingsMap({ forceRefresh: true });
  return { aangemaakt: !bestaand };
}

// Laatste login van de klant (voor de cockpit). Hooguit 1 keer per dag per klant naar Notion, en een fout
// hierin mag het inloggen nooit tegenhouden.
const loginGeschreven = new Map();
async function registreerLogin(clientId, nu = new Date()) {
  const dag = nu.toISOString().slice(0, 10);
  if (loginGeschreven.get(clientId) === dag) return false;
  const map = await getSettingsMap();
  const rij = map.get(clientId);
  if (!rij) return false;
  if (rij.laatsteLogin && String(rij.laatsteLogin).slice(0, 10) === dag) { loginGeschreven.set(clientId, dag); return false; }
  await getNotionClient().pages.update({ page_id: rij.pageId, properties: { 'Laatste login': { date: { start: dag } } } });
  loginGeschreven.set(clientId, dag);
  rij.laatsteLogin = dag;
  return true;
}

module.exports = {
  registreerLogin,
  getSettingsMap,
  zetNieuweKlant,
  getClientSettings,
  listAllSettings,
  updateClientSetting,
  normaliseerKlantstatus,
  klantstatusMelding,
  normaliseerProducten,
  productVlaggen,
  PRODUCT_WAARDEN,
  KLANTSTATUS_WAARDEN
};
