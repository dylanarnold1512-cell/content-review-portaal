const express = require('express');
const { clients, getClient } = require('../config/clients');
const merkprofielService = require('../services/merkprofiel');
const intakeAnalyse = require('../services/intakeAnalyse');
const intakeAdvies = require('../services/intakeAdvies');
const settingsService = require('../services/settings');
const workflowGegevens = require('../services/workflowGegevens');
const notionService = require('../services/notion');
const intakeService = require('../services/intake');
const onboardingService = require('../services/onboarding');
const backlogService = require('../services/backlog');
const googleAdsAgent = require('../services/googleAdsAgent');
const rapportDocument = require('../services/rapportDocument');
const lpKlantgegevens = require('../lp/klantgegevens');
const aiZichtbaarheidService = require('../services/aiZichtbaarheid');
const cockpitService = require('../services/cockpit');
const systeemcheck = require('../services/systeemcheck');
const rapportStart = require('../services/rapportStart');
const rapportBulk = require('../services/rapportBulk');
const rapportKlanten = require('../services/rapportKlanten');
const actiepuntVoorstel = require('../services/actiepuntVoorstel');
const pakket = require('../services/pakket');
const mailPakket = require('../services/mailPakket');
const aiFaq = require('../services/aiFaq');
const ideeMelding = require('../services/ideeMelding');
const { checkAdminPassword, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const { password } = req.body || {};
  try {
    if (!checkAdminPassword(password)) {
      return res.status(401).json({ error: 'Onjuist wachtwoord.' });
    }
    req.session.isAdmin = true;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/logout', (req, res) => {
  if (req.session) req.session.isAdmin = false;
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({ isAdmin: Boolean(req.session && req.session.isAdmin) });
});

// Cockpit: per klant een kleur en de signalen die afwijken. ?ververs=1 haalt alles opnieuw op (anders 10 minuten cache).
router.get('/cockpit', requireAdmin, async (req, res) => {
  try {
    res.json(await cockpitService.getCockpit({ ververs: Boolean(req.query.ververs) }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Wekelijkse samenvatting voor Telegram (workflow "BA - Systeem - Cockpit Weekoverzicht" in n8n).
// Geen admin sessie: n8n stuurt een API sleutel van de eigen n8n mee (header X-N8N-API-KEY). Die is geldig als hij gelijk is
// aan N8N_API_KEY van het portaal, of als n8n zelf de sleutel accepteert. Zo hoeven de twee sleutels niet gelijk te zijn.
const geldigeSleutels = new Map(); // sha256 van de sleutel -> geldig tot
async function n8nSleutelGeldig(sleutel) {
  const crypto = require('crypto');
  if (!sleutel || sleutel.length < 20) return false;
  const eigen = String(process.env.N8N_API_KEY || '');
  if (eigen && sleutel.length === eigen.length && crypto.timingSafeEqual(Buffer.from(sleutel), Buffer.from(eigen))) return true;
  const vingerafdruk = crypto.createHash('sha256').update(sleutel).digest('hex');
  if ((geldigeSleutels.get(vingerafdruk) || 0) > Date.now()) return true;
  const basis = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
  try {
    const res = await fetch(`${basis}/api/v1/workflows?limit=1`, { headers: { 'X-N8N-API-KEY': sleutel }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return false;
    geldigeSleutels.set(vingerafdruk, Date.now() + 60 * 60 * 1000);
    return true;
  } catch (err) {
    return false;
  }
}

router.get('/cockpit/samenvatting', async (req, res) => {
  if (!(await n8nSleutelGeldig(String(req.get('x-n8n-api-key') || '')))) return res.status(401).json({ error: 'Geen toegang.' });
  try {
    const data = await cockpitService.getCockpit({ ververs: true });
    const basis = process.env.PORTAAL_URL || 'https://portaal.advertisr.nl';
    res.json({ tekst: cockpitService.samenvattingTekst(data, basis), aandacht: data.klanten.filter((k) => k.kleur === 'rood' || k.kleur === 'oranje').length });
  } catch (err) {
    res.status(500).json({ error: err.message, tekst: `Cockpit weekoverzicht kon niet worden gemaakt: ${err.message}` });
  }
});

// Systeemcheck: motorweergave met rood, oranje en groen per onderdeel. ?ververs=1 draait de controles opnieuw.
router.get('/systeemcheck', requireAdmin, async (req, res) => {
  try {
    res.json(await systeemcheck.getSysteemcheck({ ververs: Boolean(req.query.ververs) }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Voor de externe bewaker in n8n: draait de systeemcheck zelf nog? Geeft 503 als dat niet zo is, zodat n8n kan melden.
router.get('/systeemcheck/gezond', async (req, res) => {
  if (!(await n8nSleutelGeldig(String(req.get('x-n8n-api-key') || '')))) return res.status(401).json({ error: 'Geen toegang.' });
  const g = systeemcheck.gezondheid();
  res.status(g.ok ? 200 : 503).json(g);
});

// Oordeel over een blog uit de wekelijkse steekproef (goed of niet goed met opmerking).
router.post('/cockpit/steekproef', requireAdmin, async (req, res) => {
  try {
    res.json(await cockpitService.bewaarSteekproef(req.body || {}));
  } catch (err) {
    res.status(/moet|ontbreekt|Zet er/.test(err.message) ? 400 : 500).json({ error: err.message });
  }
});

// Bekijk als klant: zet de klant in dezelfde sessie, zodat het klantportaal opent zonder klantwachtwoord.
// De admin sessie blijft staan. Werkt ook voor een gepauzeerde klant.
router.post('/bekijk-als/:clientId', requireAdmin, (req, res) => {
  try {
    const config = getClient(req.params.clientId);
    if (!config) return res.status(404).json({ error: 'Onbekende klant.' });
    req.session.clientId = config.id;
    res.json({ ok: true, url: '/' + encodeURIComponent(config.id) });
  } catch (err) {
    res.status(404).json({ error: 'Onbekende klant.' });
  }
});

router.get('/settings', requireAdmin, async (req, res) => {
  try {
    const overzicht = await settingsService.listAllSettings(clients);
    // Een beëindigde klant is overal weg uit de admin. Terugzetten kan via Portaal Instellingen in Notion.
    res.json({ clients: overzicht.filter((c) => c.klantstatus !== 'beëindigd') });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/settings/:clientId', requireAdmin, async (req, res) => {
  try {
    const { field, value } = req.body || {};
    if (field === 'klantstatus') {
      if (!settingsService.KLANTSTATUS_WAARDEN.includes(value)) {
        return res.status(400).json({ error: `Onbekende klantstatus: ${value}` });
      }
      await settingsService.updateClientSetting(req.params.clientId, field, value);
      return res.json({ ok: true, melding: '' });
    }
    if (field === 'searchConsoleSite') {
      await settingsService.updateClientSetting(req.params.clientId, field, String(value || ''));
      return res.json({ ok: true, melding: '' });
    }
    if (field === 'paginasPerMaand') {
      await settingsService.updateClientSetting(req.params.clientId, field, value);
      return res.json({ ok: true, melding: '' });
    }
    if (field === 'producten') {
      if (!settingsService.PRODUCT_WAARDEN.includes(value)) {
        return res.status(400).json({ error: `Onbekend product: ${value}` });
      }
      await settingsService.updateClientSetting(req.params.clientId, field, value);
      // Staat de klant in onboarding en komt Pagr. erbij, dan komen de Pagr. stappen er vanzelf bij.
      let melding = '';
      if (value === 'Pagr.' || value === 'Beide') {
        try {
          const o = await onboardingService.voorKlant(req.params.clientId);
          if (o.rijen.length) {
            const r = await onboardingService.start({ klant: o.klant, clientId: req.params.clientId, producten: value });
            if (r.aangemaakt) melding = `De ${r.aangemaakt} Pagr. stappen zijn aan de onboarding toegevoegd.`;
          }
        } catch (err) { melding = `Het product is gezet, maar de Pagr. stappen konden niet worden toegevoegd: ${err.message}`; }
      }
      return res.json({ ok: true, melding });
    }
    if (!['reviewEnabled', 'performanceEnabled', 'ideaEnrichmentEnabled', 'merkprofiel', 'merkprofielNaarKennisdocument', 'aiZichtbaarheid', 'paginameting', 'internAutomatisering', 'feedbackOnthouden'].includes(field)) {
      return res.status(400).json({ error: `Onbekend instellingveld: ${field}` });
    }
    let melding = '';
    // Aanzetten van "Naar blogs" schrijft meteen het Kennisdocument opnieuw uit
    // het profiel (met een back-up van het oude). Mislukt dat, dan blijft de
    // schakelaar uit.
    if (field === 'merkprofielNaarKennisdocument' && value) {
      const config = getClient(req.params.clientId);
      const result = await merkprofielService.syncKennisdocument(config.naam);
      melding = result.backup
        ? 'Het Kennisdocument is vervangen door het merkprofiel. Het oude Kennisdocument is bewaard.'
        : 'Het Kennisdocument is bijgewerkt vanuit het merkprofiel.';
    }
    await settingsService.updateClientSetting(req.params.clientId, field, Boolean(value));
    res.json({ ok: true, melding });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Gegevens uit de Clients tabel in n8n (reviewmail, contactnaam, WordPress, enzovoort).
router.get('/klantgegevens/:clientId', requireAdmin, async (req, res) => {
  try {
    const config = getClient(req.params.clientId);
    if (!config) return res.status(404).json({ error: 'Onbekende klant.' });
    const map = await settingsService.getSettingsMap();
    const inst = map.get(req.params.clientId);
    const data = await workflowGegevens.leesGegevens({
      clientId: req.params.clientId,
      naam: config.naam,
      portaalStatus: inst ? inst.klantstatus : '',
      portaalStatusIngesteld: inst ? inst.klantstatusIngesteld : false
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/klantgegevens/:clientId', requireAdmin, async (req, res) => {
  try {
    const config = getClient(req.params.clientId);
    if (!config) return res.status(404).json({ error: 'Onbekende klant.' });
    const { field, value } = req.body || {};
    await workflowGegevens.bewaarVeld({ clientId: req.params.clientId, naam: config.naam, veld: field, waarde: value });
    res.json({ ok: true });
  } catch (err) {
    const fout = /moet|mag |geen geldig|te lang|kan niet via|beginnen met/.test(err.message);
    res.status(fout ? 400 : 500).json({ error: err.message });
  }
});

// Ideeën die de idee-verrijkingsworkflow al heeft aangevuld en die klaarstaan
// voor Dylans goedkeuring — los per klant, alleen relevant voor klanten met
// ideaEnrichmentEnabled aan.
router.get('/:clientId/idea-proposals', requireAdmin, async (req, res) => {
  try {
    const proposals = await notionService.listIdeaProposals(req.params.clientId);
    res.json({ proposals });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:clientId/idea-proposals/:pageId/approve', requireAdmin, async (req, res) => {
  try {
    const { item, veranderd } = await notionService.decideIdeaProposal(req.params.clientId, req.params.pageId, 'approve');
    // Alleen bij een echte goedkeuring van een idee van de klant zelf gaat er een melding naar de klant. Niet bij
    // onze eigen onderwerpen, afwijzen of dubbel klikken. We wachten niet op de mail: lukt die niet, dan blijft het
    // goedkeuren gewoon gelden.
    if (veranderd && item.vanKlant) ideeMelding.stuurIdeeIngepland(getClient(req.params.clientId), req.params.clientId, item).catch(() => {});
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status === 400 ? 400 : 500).json({ error: err.message });
  }
});

router.post('/:clientId/idea-proposals/:pageId/reject', requireAdmin, async (req, res) => {
  try {
    await notionService.decideIdeaProposal(req.params.clientId, req.params.pageId, 'reject');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// FAQ aanpassingen uit AI vragen (workflow "BA - AI FAQ Voorstel"). Geen goedkeuring, alleen meldingen.
// n8n vraagt welke pagina's Pagr. pagina's zijn (die krijgen hun FAQ via Pagr., niet rechtstreeks in WordPress).
router.post('/faq/pagr-paginas', async (req, res) => {
  if (!(await n8nSleutelGeldig(String(req.get('x-n8n-api-key') || '')))) return res.status(401).json({ error: 'Geen toegang.' });
  try {
    const lpRoutes = require('./lp');
    res.json(await lpRoutes.pagrFaqs({ klant: (req.body || {}).klant, urls: (req.body || {}).urls }));
  } catch (err) {
    res.status(500).json({ error: err.message, pagr: [], faq: {} });
  }
});

// Maandrapport: vaste snapshot van AI zichtbaarheid, opbrengst, waarde, merk, uitgevoerd werk en effecten voor een
// kalendermaand. Aangeroepen door de n8n workflow "BA - Shared - Maandrapport" op de 4e. Geen admin sessie, wel de n8n sleutel.
router.post('/rapporten/snapshot', async (req, res) => {
  if (!(await n8nSleutelGeldig(String(req.get('x-n8n-api-key') || '')))) return res.status(401).json({ error: 'Geen toegang.' });
  try {
    const { klant, maand } = req.body || {};
    const config = clients.find((c) => String(c.naam).trim().toLowerCase() === String(klant || '').trim().toLowerCase());
    if (!config) return res.status(404).json({ error: `Onbekende klant: ${klant}` });
    const settings = await settingsService.getClientSettings(config.id, config);
    // Pagr.: alleen voor klanten die Pagr. hebben en waarvoor de Paginameting aan staat. Lukt het ophalen niet, dan blijft het hoofdstuk weg.
    let paginaLijst = null;
    if (settings.pagr && settings.paginameting) {
      try {
        const lpNotion = require('../lp/notion');
        const lpMeting = require('../lp/meting');
        const { maakKlantLijst } = require('../lp/klantPaginas');
        const lpPaginas = await lpNotion.listPages({ klant: config.id });
        const google = await lpMeting.haalGoogle(config.id);
        const leeg = lpMeting.leegMeting();
        const website = await lpMeting.haalWebsite(config.naam).catch(() => leeg.website);
        paginaLijst = lpMeting.verrijkMetMeting(maakKlantLijst(lpPaginas), google, leeg.ai, website);
      } catch (e) { paginaLijst = null; }
    }
    const snapshot = await require('../services/rapportSnapshot').bouwSnapshot(config.naam, maand, { aiAan: Boolean(settings.aiZichtbaarheid), paginaLijst });
    res.json(snapshot);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Paid Ads: rapportages starten (de drie n8n datacollectie formulieren) en de laatste starts met hun status.
router.get('/rapport-start/config', requireAdmin, (req, res) => {
  res.json({ organisaties: rapportStart.configVoorScherm() });
});
router.get('/rapport-start/recent', requireAdmin, async (req, res) => {
  try {
    res.json({ starts: await rapportStart.recent(15) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
router.post('/rapport-start', requireAdmin, async (req, res) => {
  try {
    res.json(await rapportStart.start(req.body || {}));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Paid Ads: alle klanten van een organisatie in een keer starten (Render eerst wakker, daarna een voor een).
// Paid Ads: voorstel voor de status van de next steps van vorige maand, op basis van de wijzigingen in Google Ads.
router.post('/rapport-punten-voorstel', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    res.json(await actiepuntVoorstel.voorstel({ klant: b.klant, jaar: b.jaar, maand: b.maand, punten: b.punten }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
router.get('/rapport-bulk/config', requireAdmin, async (req, res) => {
  try {
    const { klanten, bron } = await rapportKlanten.klantenPerOrganisatie();
    const organisaties = rapportStart.configVoorScherm().map((o) => ({ ...o, klanten: klanten[o.id] || o.klanten }));
    res.json({ organisaties, bron, meldingen: await rapportKlanten.controle(klanten) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
router.post('/rapport-bulk', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const { klanten } = await rapportKlanten.klantenPerOrganisatie();
    const { job } = rapportBulk.startBulk({ organisatieId: b.organisatieId, maand: b.maand, jaar: b.jaar, rijen: b.rijen, toegestaneKlanten: klanten[b.organisatieId] });
    res.json({ job });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
router.get('/rapport-bulk/actief', requireAdmin, (req, res) => {
  res.json({ job: rapportBulk.actieveJob() });
});
router.get('/rapport-bulk/:id', requireAdmin, (req, res) => {
  const job = rapportBulk.getJob(String(req.params.id));
  if (!job) return res.status(404).json({ error: 'Deze start is niet meer bekend. Kijk in Laatste starts van het gewone scherm.' });
  res.json({ job });
});

// Paid Ads: learningspakket per klant en maand (data, context en actiepunten van vorige maand in een tekst voor ChatGPT).
router.post('/rapport-pakket', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    res.json(await pakket.maakPakket({ klant: b.klant, jaar: b.jaar, maand: b.maand, context: b.context, actiepunten: b.actiepunten, opties: b.opties, rapportTekst: b.rapportTekst, rapportCijfers: b.rapportCijfers, verloopCijfers: b.verloopCijfers }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Paid Ads: mailpakket voor de Excel rapportage klanten (cijfers uit het Sheet, data per kanaal en voorbeeldmails).
router.post('/rapport-mailpakket', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    res.json(await mailPakket.maakMailPakket({ klant: b.klant, jaar: b.jaar, maand: b.maand, context: b.context, mailWens: b.mailWens, opties: b.opties }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
router.get('/rapport-mail-voorbeelden', requireAdmin, async (req, res) => {
  try {
    res.json({ voorbeelden: await mailPakket.voorbeelden(String(req.query.klant || ''), 10) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
router.post('/rapport-mail-voorbeeld', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    res.json(await mailPakket.bewaarVoorbeeld({ klant: b.klant, jaar: b.jaar, maand: b.maand, tekst: b.tekst }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Leest een geupload Word rapport (of pdf) en geeft de tekst en de gevonden next steps terug.
router.post('/rapport-lees', requireAdmin, async (req, res) => {
  try {
    const { filename, contentType, dataBase64 } = req.body || {};
    if (!filename || !dataBase64) return res.status(400).json({ error: 'Bestandsnaam en bestandsdata zijn verplicht.' });
    const buffer = Buffer.from(dataBase64, 'base64');
    const tekst = await require('../services/documentTekst').extraheerTekst({ filename, contentType, buffer });
    let cijfers = {};
    const maand = Number(req.body.maand);
    if (maand >= 1 && maand <= 12 && /\.docx$/i.test(filename)) { try { cijfers = await pakket.leesRapportCijfers(buffer, maand); } catch (err) { cijfers = {}; } }
    // Het rapport toont ook de twee maanden ervoor. Die gebruikt het pakket in het verloop per kanaal.
    const verloopCijfers = {};
    if (maand >= 1 && maand <= 12 && /\.docx$/i.test(filename)) {
      for (const terug of [1, 2]) {
        const m = ((maand - 1 - terug + 12) % 12) + 1;
        try { verloopCijfers[m] = await pakket.leesRapportCijfers(buffer, m); } catch (err) { /* dan telt de maanddata */ }
      }
    }
    let nextSteps = [];
    if (/\.docx$/i.test(filename)) { try { nextSteps = await pakket.haalNextStepsDocx(buffer); } catch (err) { nextSteps = []; } }
    if (!nextSteps.length) nextSteps = pakket.haalNextSteps(tekst);
    res.json({ tekst, nextSteps, cijfers, verloopCijfers });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/faq', requireAdmin, async (req, res) => {
  try {
    res.json(await aiFaq.lijstVoorstellen());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// n8n laat hier de Pagr. aanpassingen toepassen (status goedgekeurd), direct na het maken ervan.
router.post('/faq/pagr-toepassen', async (req, res) => {
  if (!(await n8nSleutelGeldig(String(req.get('x-n8n-api-key') || '')))) return res.status(401).json({ error: 'Geen toegang.' });
  try {
    const lpRoutes = require('./lp');
    res.json(await aiFaq.pasPagrToe({ voegToe: lpRoutes.voegFaqToe }));
  } catch (err) {
    res.status(500).json({ error: err.message, toegepast: [], mislukt: [] });
  }
});

// Intern overzicht van de AI meting: merken en bronnen die de AI noemt en wat de meting kostte.
router.get('/ai-zichtbaarheid/:clientId', requireAdmin, async (req, res) => {
  try {
    const config = getClient(req.params.clientId);
    res.json({ klantNaam: config.naam, ...(await aiZichtbaarheidService.getAiIntern(config.naam)) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Intake nieuwe klant — opslag in de "Klant Intake"-database, basis voor de
// opzet (Notion-schema, n8n-workflows, portal-entry) die daarna gebouwd wordt.
router.get('/profiel/status', requireAdmin, async (req, res) => {
  try {
    const klant = String(req.query.klant || '').trim();
    if (!klant) return res.status(400).json({ error: 'Geef een klantnaam op.' });
    const stand = await merkprofielService.getProfielStatus(klant);
    // Stap 4 van de onboarding volgt het merkprofiel. Lukt dat niet, dan blijft het merkprofiel gewoon werken.
    await onboardingService.synchroniseMerkprofiel(klant, stand.status).catch(() => {});
    res.json(stand);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/profiel/start', requireAdmin, async (req, res) => {
  try {
    const { klant, website, force } = req.body || {};
    await merkprofielService.startProfiel(klant, website, { force: Boolean(force) });
    await onboardingService.synchroniseMerkprofiel(klant, 'bezig').catch(() => {});
    res.json({ ok: true });
  } catch (err) {
    res.status(err.code === 'BEVESTIGING_NODIG' ? 409 : 400).json({ error: err.message, code: err.code || '' });
  }
});

router.get('/intake', requireAdmin, async (req, res) => {
  try {
    const intakes = await intakeService.listIntakes();
    res.json({ intakes });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Vult het intakeformulier voor: haalt de homepage op en stelt naam, Client ID,
// omschrijving en WordPress voor (src/services/intakeAnalyse.js).
router.post('/intake/analyseer', requireAdmin, async (req, res) => {
  try {
    const result = await intakeAnalyse.analyseerWebsite((req.body || {}).website);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'De website kon niet worden geanalyseerd.' });
  }
});

// AI advies bij de intake: leest de website, zoekt zelf op internet en geeft voorstellen die je kunt overnemen.
router.post('/intake/advies', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const advies = await intakeAdvies.adviesVoorIntake({
      klant: b.klant, website: b.website, producten: b.producten, omschrijving: b.omschrijving, extra: b.extra,
      aiFn: intakeAdvies.callOpenAiOnderzoek
    });
    res.json({ advies });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/intake', requireAdmin, async (req, res) => {
  try {
    const { klant } = req.body || {};
    if (!klant || !klant.trim()) {
      return res.status(400).json({ error: 'Klantnaam is verplicht.' });
    }
    const result = await intakeService.createIntake(req.body || {});
    // De onboarding wordt vanaf nu bijgehouden: stap 1 (websitescan en nieuwe klant) is klaar. Lukt dat niet, dan blijft de intake gewoon staan.
    let onboardingMelding = '';
    try {
      const clientId = String((req.body || {}).clientId || (req.body || {}).portaalSlug || '').trim();
      const producten = settingsService.normaliseerProducten((req.body || {}).producten);
      if (clientId) await onboardingService.start({ klant: klant.trim(), clientId, klaar: [1], producten });
    } catch (err) {
      onboardingMelding = `De intake is opgeslagen, maar de onboardingstappen konden niet worden aangemaakt: ${err.message}`;
    }
    // Gaat het om Pagr., dan staat de klant ook meteen in de LP Klantgegevens (Notion), zodat je daar alleen nog hoeft aan te vullen.
    let klantgegevensMelding = '';
    try {
      const b = req.body || {};
      const producten = settingsService.normaliseerProducten(b.producten);
      const clientId = String(b.clientId || b.portaalSlug || '').trim();
      if ((producten === 'Pagr.' || producten === 'Beide') && clientId) {
        const adres = { straat: String(b.lpStraat || ''), postcode: String(b.lpPostcode || ''), plaats: String(b.lpPlaats || ''), land: 'NL' };
        const werkgebied = String(b.lpWerkgebied || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
        await lpKlantgegevens.bewaar(clientId, { nieuw: true, feiten: [], profiel: { naam: klant.trim(), bedrijf: { naam: klant.trim(), url: String(b.website || ''), telefoon: String(b.lpTelefoon || ''), email: String(b.lpEmail || ''), adres, werkgebied }, toonNotitie: String(b.toneOfVoice || '') } });
        klantgegevensMelding = 'De klant staat ook in Pagr. Klantgegevens. Vul daar nog feiten en huisstijl aan.';
      }
    } catch (err) {
      if (!/bestaat al/i.test(err.message)) klantgegevensMelding = `De klant kon niet in Pagr. Klantgegevens worden gezet: ${err.message}`;
    }
    // Voor Pagr. en Beide zet de intake meteen het product en de pagina-instellingen in Portaal Instellingen, zodat het portaal van de klant direct klopt.
    let instellingenMelding = '';
    try {
      const b = req.body || {};
      const producten = settingsService.normaliseerProducten(b.producten);
      const clientId = String(b.clientId || b.portaalSlug || '').trim();
      if ((producten === 'Pagr.' || producten === 'Beide') && clientId) {
        const velden = { producten, paginasPerMaand: b.paginasPerMaand, paginameting: Boolean(b.paginameting), searchConsoleSite: b.searchConsoleSite };
        if (producten === 'Beide') Object.assign(velden, { reviewEnabled: b.reviewEnabled !== false, performanceEnabled: Boolean(b.performanceEnabled), ideaEnrichmentEnabled: Boolean(b.ideaEnrichmentEnabled) });
        await settingsService.zetNieuweKlant(clientId, klant.trim(), velden);
      }
    } catch (err) {
      instellingenMelding = `De instellingen (product en pagina's per maand) konden niet worden gezet: ${err.message}`;
    }
    res.json({ ok: true, id: result.id, onboardingMelding, klantgegevensMelding, instellingenMelding });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/intake/:pageId/status', requireAdmin, async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!['Nieuw', 'In behandeling', 'Afgerond', 'Fout'].includes(status)) {
      return res.status(400).json({ error: `Onbekende status: ${status}` });
    }
    await intakeService.updateIntakeStatus(req.params.pageId, status);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/onboarding', requireAdmin, async (req, res) => {
  try {
    res.json({ klanten: await onboardingService.overzicht() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/onboarding/:clientId', requireAdmin, async (req, res) => {
  try {
    res.json(await onboardingService.voorKlant(req.params.clientId));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/onboarding', requireAdmin, async (req, res) => {
  try {
    const { klant, clientId, klaar, producten } = req.body || {};
    const result = await onboardingService.start({ klant, clientId, klaar: Array.isArray(klaar) ? klaar : [], producten: settingsService.normaliseerProducten(producten) });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/onboarding/stap/:pageId', requireAdmin, async (req, res) => {
  try {
    const { status, uitkomst } = req.body || {};
    await onboardingService.zetStap(req.params.pageId, { status, uitkomst });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Backlog van Blogr. en Pagr. (Notion database "Backlog").
router.get('/backlog', requireAdmin, async (req, res) => {
  try {
    res.json({ punten: await backlogService.lijst(), statussen: backlogService.STATUSSEN, prioriteiten: backlogService.PRIORITEITEN });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/backlog/:pageId', requireAdmin, async (req, res) => {
  try {
    const { status, prioriteit } = req.body || {};
    await backlogService.zet(req.params.pageId, { status, prioriteit });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Google Ads agent: actiepunten uit het register in n8n (Data Table agent_actiepunten).
router.get('/google-ads-agent', requireAdmin, async (req, res) => {
  try {
    const punten = await googleAdsAgent.lijst();
    // De notities zijn een extra: ontbreken ze, dan blijven de punten gewoon zichtbaar.
    let notities = { observaties: [], vragen: [], antwoorden: [] };
    try { notities = await googleAdsAgent.notities(); } catch (_) { /* negeren */ }
    res.json({ punten, notities, statussen: googleAdsAgent.STATUSSEN });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/google-ads-agent/antwoord', requireAdmin, async (req, res) => {
  try {
    await googleAdsAgent.beantwoord(req.body || {});
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/google-ads-agent/status', requireAdmin, async (req, res) => {
  try {
    const { sleutel, status, afwijsreden } = req.body || {};
    await googleAdsAgent.zetStatus(sleutel, { status, afwijsreden, door: 'portaal' });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Wekelijkse rapporten van de agent: lijst, en een net document om te openen of te downloaden.
router.get('/google-ads-agent/rapporten', requireAdmin, async (req, res) => {
  try {
    res.json({ rapporten: await googleAdsAgent.rapporten() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/google-ads-agent/rapporten/document', requireAdmin, async (req, res) => {
  try {
    const sleutel = String(req.query.sleutel || '');
    const data = await googleAdsAgent.rapport(sleutel);
    if (!data) return res.status(404).type('text/plain').send('Dit rapport bestaat niet (meer).');
    const download = req.query.download === '1';
    const html = rapportDocument.rapportHtml(data, {
      download,
      downloadUrl: `/api/admin/google-ads-agent/rapporten/document?download=1&sleutel=${encodeURIComponent(sleutel)}`
    });
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'no-store');
    if (download) res.set('Content-Disposition', `attachment; filename="${rapportDocument.bestandsnaam(data)}"`);
    res.send(html);
  } catch (err) {
    res.status(500).type('text/plain').send(err.message);
  }
});

module.exports = router;
