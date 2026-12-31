const { vindOverlap } = require('./dubbelingen');
const { Client } = require('@notionhq/client');
const { getClient } = require('../config/clients');

// Eén Notion SDK-client per klant, want elke werkruimte heeft zijn eigen token.
const clientCache = new Map();

function getNotionClient(clientId) {
  if (clientCache.has(clientId)) return clientCache.get(clientId);
  const config = getClient(clientId);
  const token = process.env[config.notionTokenEnv];
  if (!token) {
    throw new Error(
      `Geen Notion-token gevonden voor klant "${clientId}". Zet ${config.notionTokenEnv} in de environment variables.`
    );
  }
  const notion = new Client({ auth: token });
  clientCache.set(clientId, notion);
  return notion;
}

function plainText(richTextArray) {
  if (!Array.isArray(richTextArray)) return '';
  return richTextArray.map((t) => t.plain_text).join('');
}

function readProperty(page, propName) {
  const prop = page.properties?.[propName];
  if (!prop) return '';
  switch (prop.type) {
    case 'title':
      return plainText(prop.title);
    case 'rich_text':
      return plainText(prop.rich_text);
    case 'select':
      return prop.select?.name || '';
    case 'date':
      return prop.date?.start || '';
    case 'url':
      return prop.url || '';
    case 'number':
      return typeof prop.number === 'number' ? prop.number : null;
    case 'checkbox':
      return Boolean(prop.checkbox);
    default:
      return '';
  }
}

// Aankruisvakje in Notion dat zegt dat de klant het idee zelf heeft aangedragen. Alleen dan krijgt de klant bij
// goedkeuren een mail. Onze eigen onderwerpen (topic generators) hebben dit vakje niet aan.
const KLANTIDEE_VELD = 'Idee van klant';

function summarizePage(page, fields) {
  return {
    id: page.id,
    titel: readProperty(page, fields.title),
    status: readProperty(page, fields.status),
    categorie: readProperty(page, fields.category),
    cta: readProperty(page, fields.cta),
    seoTitle: readProperty(page, fields.seoTitle),
    seoDescription: readProperty(page, fields.seoDescription),
    publicatiedatum: readProperty(page, fields.publishDate),
    opmerkingenKlant: readProperty(page, fields.customerNotes),
    wordpressPostId: readProperty(page, fields.wordpressPostId),
    liveUrl: fields.liveUrl ? readProperty(page, fields.liveUrl) : '',
    mainKeyword: fields.mainKeyword ? readProperty(page, fields.mainKeyword) : '',
    slug: fields.slug ? readProperty(page, fields.slug) : '',
    secundaireKeywords: fields.secondaryKeywords ? readProperty(page, fields.secondaryKeywords) : '',
    zoekintentie: fields.searchIntent ? readProperty(page, fields.searchIntent) : '',
    cluster: fields.cluster ? readProperty(page, fields.cluster) : '',
    clicks30d: fields.clicks30d ? readProperty(page, fields.clicks30d) : null,
    impressions30d: fields.impressions30d ? readProperty(page, fields.impressions30d) : null,
    avgPosition30d: fields.avgPosition30d ? readProperty(page, fields.avgPosition30d) : null,
    pageviews30d: fields.pageviews30d ? readProperty(page, fields.pageviews30d) : null,
    strategieOnderbouwing: fields.strategyRationale ? readProperty(page, fields.strategyRationale) : '',
    topKeywords30d: fields.topKeywords30d ? readProperty(page, fields.topKeywords30d) : '',
    intentie: fields.intent ? readProperty(page, fields.intent) : '',
    bestaandeUrl: fields.existingUrl ? readProperty(page, fields.existingUrl) : '',
    laatstGewijzigd: page.last_edited_time,
    // Bewijs van de idee-verrijking (kolommen staan niet bij elke klant, dan blijft het leeg).
    zoekvolume: readProperty(page, fields.searchVolume || 'Zoekvolume'),
    keywordBron: readProperty(page, fields.keywordSource || 'Keyword bron'),
    controle: readProperty(page, fields.check || 'Controle'),
    verrijktOp: readProperty(page, fields.enrichedOn || 'Verrijkt op'),
    gemaaktOp: page.created_time || '',
    vanKlant: readProperty(page, fields.clientIdea || KLANTIDEE_VELD) === true
  };
}

// Simpele block-naar-HTML renderer voor de meest voorkomende bloktypes die in
// de bloginhoud voorkomen (paragraaf, tussenkopjes, lijsten). Genoeg om de
// content leesbaar te tonen in het portaal; geen volledige Notion-renderer.
function blockToHtml(block) {
  const text = (key) => plainText(block[key]?.rich_text || []);
  switch (block.type) {
    case 'paragraph':
      return `<p>${text('paragraph')}</p>`;
    case 'heading_1':
      return `<h2>${text('heading_1')}</h2>`;
    case 'heading_2':
      return `<h3>${text('heading_2')}</h3>`;
    case 'heading_3':
      return `<h4>${text('heading_3')}</h4>`;
    case 'bulleted_list_item':
      return `<li>${text('bulleted_list_item')}</li>`;
    case 'numbered_list_item':
      return `<li>${text('numbered_list_item')}</li>`;
    case 'quote':
      return `<blockquote>${text('quote')}</blockquote>`;
    default:
      return '';
  }
}

async function getPageContentHtml(notion, pageId) {
  const blocks = [];
  let cursor;
  do {
    const res = await notion.blocks.children.list({ block_id: pageId, start_cursor: cursor });
    blocks.push(...res.results);
    cursor = res.has_more ? res.next_cursor : undefined;
  } while (cursor);

  // Simpele groepering van opeenvolgende list-items in <ul>, zodat de HTML geldig is.
  let html = '';
  let inList = false;
  for (const block of blocks) {
    const isListItem = block.type === 'bulleted_list_item' || block.type === 'numbered_list_item';
    if (isListItem && !inList) {
      html += '<ul>';
      inList = true;
    }
    if (!isListItem && inList) {
      html += '</ul>';
      inList = false;
    }
    html += blockToHtml(block);
  }
  if (inList) html += '</ul>';
  return html;
}

// Alle rijen die bij een vraag horen, met paginering. Notion geeft er per keer hooguit 100. Max 1000 om een
// eindeloze lus te voorkomen.
async function vraagAlles(notion, vraag) {
  const pages = [];
  let cursor;
  for (let i = 0; i < 10; i++) {
    const res = await notion.databases.query({ ...vraag, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    pages.push(...res.results);
    if (!res.has_more) break;
    cursor = res.next_cursor;
  }
  return pages;
}

async function listItems(clientId, statusFilter) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  const filter = statusFilter
    ? { property: config.fields.status, select: { equals: statusFilter } }
    : undefined;
  const pages = await vraagAlles(notion, { database_id: config.databaseId, ...(filter ? { filter } : {}) });
  return pages.map((page) => summarizePage(page, config.fields));
}

// Alle pagina's van de contentplanning (voor de cockpit).
async function listAllPages(clientId) {
  return listItems(clientId);
}

async function getItemDetail(clientId, pageId) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  const page = await notion.pages.retrieve({ page_id: pageId });
  const contentHtml = await getPageContentHtml(notion, pageId);
  return { ...summarizePage(page, config.fields), contentHtml };
}

async function approveItem(clientId, pageId) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  await notion.pages.update({
    page_id: pageId,
    properties: {
      [config.fields.status]: { select: { name: config.statusValues.approved } }
    }
  });
}

// Voor het vrijgeven van een mislukte blog (src/services/blogVrijgeven.js).
async function zetStatusEnOpmerkingen(clientId, pageId, status, opmerkingen) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  const properties = { [config.fields.status]: { select: { name: status } } };
  if (config.fields.customerNotes) properties[config.fields.customerNotes] = { rich_text: langeTekst(opmerkingen) };
  await notion.pages.update({ page_id: pageId, properties });
}

// Notion staat per tekststuk maximaal 2000 tekens toe en maximaal 100 stukken per veld. Lange feedback gaat daarom
// in meerdere stukken, zodat er niets wegvalt. Bij het lezen plakt plainText de stukken weer aan elkaar.
function langeTekst(tekst, grootte = 1900) {
  const t = String(tekst || '');
  if (t.length > grootte * 100) throw new Error('Je opmerking is te lang. Verstuur hem korter.');
  const stukken = [];
  for (let i = 0; i < t.length; i += grootte) stukken.push({ text: { content: t.slice(i, i + grootte) } });
  return stukken;
}

async function rejectItem(clientId, pageId, feedback) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  await notion.pages.update({
    page_id: pageId,
    properties: {
      [config.fields.status]: { select: { name: config.statusValues.rejected } },
      [config.fields.customerNotes]: { rich_text: langeTekst(feedback) }
    }
  });
}

// Zorgt dat het vakje "Idee van klant" bestaat en geeft de naam terug. Een nieuwe klant database hoeft het dus niet
// vooraf te hebben. Lukt het niet, dan wordt het idee gewoon zonder vakje opgeslagen (en volgt er later geen mail).
async function klantIdeeVeld(notion, config) {
  const naam = config.fields.clientIdea || KLANTIDEE_VELD;
  try {
    const db = await notion.databases.retrieve({ database_id: config.databaseId });
    const bestaand = db.properties?.[naam];
    if (bestaand) return bestaand.type === 'checkbox' ? naam : '';
    await notion.databases.update({ database_id: config.databaseId, properties: { [naam]: { checkbox: {} } } });
    return naam;
  } catch (err) {
    console.error(`Vakje "${naam}" niet beschikbaar voor ${config.naam}:`, err.message);
    return '';
  }
}

// Nieuw blogidee van de klant zelf: maakt een nieuwe pagina aan in de
// contentplanning met status "Idee", zodat het gewoon in de normale
// planningsflow terechtkomt (net als elk ander idee dat wij zelf aandragen).
async function createIdea(clientId, { titel, hoofdkeyword, toelichting }) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  const properties = {
    [config.fields.title]: { title: [{ text: { content: (titel || '').slice(0, 2000) } }] },
    [config.fields.status]: { select: { name: config.statusValues.idea } }
  };
  if (config.fields.mainKeyword && hoofdkeyword) {
    properties[config.fields.mainKeyword] = {
      rich_text: [{ text: { content: hoofdkeyword.slice(0, 2000) } }]
    };
  }
  if (config.fields.customerNotes && toelichting) {
    properties[config.fields.customerNotes] = {
      rich_text: [{ text: { content: toelichting.slice(0, 2000) } }]
    };
  }
  const vakje = await klantIdeeVeld(notion, config);
  if (vakje) properties[vakje] = { checkbox: true };
  const page = await notion.pages.create({
    parent: { database_id: config.databaseId },
    properties
  });
  return { id: page.id };
}

// Admin-kant: ideeën die klaarstaan voor Dylans ja/nee, van de klant of van een topic generator. Dit zijn precies
// alle rijen met status "Idee", dus dezelfde die de klant in zijn portaal ziet. Een idee zonder slug is nog niet
// aangevuld: het staat wel in de lijst, maar goedkeuren kan pas als de slug er is. Bij klanten zonder idee verrijking
// in n8n (ideasWithoutEnrichment) vul je die zelf in Notion in.
async function listIdeaProposals(clientId) {
  const config = getClient(clientId);
  if (!config.databaseId) return [];
  const notion = getNotionClient(clientId);
  const pages = await vraagAlles(notion, {
    database_id: config.databaseId,
    filter: { property: config.fields.status, select: { equals: config.statusValues.idea } }
  });
  const ideeen = pages.map((page) => ({
    ...summarizePage(page, config.fields),
    zelfAanvullen: Boolean(config.ideasWithoutEnrichment)
  }));
  if (!ideeen.length) return ideeen;

  // Dubbelingencontrole: vergelijk met alle andere rijen (gepland, gepubliceerd, andere ideeën).
  // Faalt de extra query, dan tonen we de ideeën gewoon zonder waarschuwing.
  try {
    const anderen = (await listAllPages(clientId)).filter((item) => item.status !== config.statusValues.rejected);
    return ideeen.map((idee) => ({ ...idee, overlap: vindOverlap(idee, anderen) }));
  } catch (err) {
    return ideeen.map((idee) => ({ ...idee, overlap: [] }));
  }
}

// decision: 'approve' zet 'm op de status die de blogworkflow van deze klant oppakt (meestal Gepland, bij PPExport
// In generatie), 'reject' zet 'm op Afgewezen. Geeft het bijgewerkte item terug en of de status echt veranderde
// (dubbel klikken verandert niets). Goedkeuren kan alleen als het idee is aangevuld (slug) en een publicatiedatum na
// vandaag heeft: de blogworkflow pakt alleen de datum van die dag op en draait 's ochtends, dus anders wordt de blog
// mogelijk nooit geschreven.
async function decideIdeaProposal(clientId, pageId, decision, nu = new Date()) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  const goedgekeurd = config.ideaApprovedStatus || config.statusValues.planned;
  const statusValue = decision === 'approve' ? goedgekeurd : config.statusValues.rejected;
  if (!statusValue) throw new Error(`Geen statuswaarde geconfigureerd voor "${decision}" bij klant "${clientId}".`);
  const voor = await notion.pages.retrieve({ page_id: pageId });
  const vorigeStatus = readProperty(voor, config.fields.status);
  if (decision === 'approve' && vorigeStatus === config.statusValues.idea) {
    if (config.fields.slug && !readProperty(voor, config.fields.slug)) {
      const fout = new Error('Dit idee is nog niet aangevuld: de slug ontbreekt. Goedkeuren kan zodra de zoekwoorden en slug in Notion staan.');
      fout.status = 400;
      throw fout;
    }
    const datum = String(readProperty(voor, config.fields.publishDate) || '').slice(0, 10);
    const vandaag = nu.toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
    if (!datum || datum <= vandaag) {
      const wat = !datum ? 'nog geen publicatiedatum' : datum === vandaag ? 'vandaag als publicatiedatum' : 'een publicatiedatum in het verleden';
      const fout = new Error(`Dit idee heeft ${wat}. Zet eerst een latere datum in Notion, anders wordt de blog niet geschreven.`);
      fout.status = 400;
      throw fout;
    }
  }
  const page = await notion.pages.update({
    page_id: pageId,
    properties: {
      [config.fields.status]: { select: { name: statusValue } }
    }
  });
  return { item: summarizePage(page, config.fields), veranderd: vorigeStatus !== statusValue };
}

// Leest de dagelijkse aggregate prestatie-log (vaste kolomnamen, niet per klant
// configureerbaar zoals de contentplanning — deze database heeft altijd dezelfde
// vorm, gevuld door de dagelijkse n8n-sync).
async function getPerformanceLog(clientId, days = 90) {
  const config = getClient(clientId);
  if (!config.performanceLogDatabaseId) return [];
  const notion = getNotionClient(clientId);
  const res = await notion.databases.query({
    database_id: config.performanceLogDatabaseId,
    sorts: [{ property: 'Datum', direction: 'descending' }],
    page_size: days
  });
  return res.results
    .map((page) => {
      const p = page.properties;
      return {
        datum: p['Datum']?.date?.start || '',
        totaalClicks: p['Totaal clicks']?.number ?? 0,
        totaalVertoningen: p['Totaal vertoningen']?.number ?? 0,
        totaalPaginaweergaven: p['Totaal paginaweergaven']?.number ?? 0,
        blogsGepubliceerd: p['Blogs gepubliceerd (cumulatief)']?.number ?? 0,
        blogsPipeline: p['Blogs in pipeline']?.number ?? 0
      };
    })
    .filter((row) => row.datum)
    .reverse(); // weer oplopend van oud naar nieuw voor de grafiek
}

// Aantal ideeën dat de klant deze maand al heeft aangedragen (voor de limiet per maand). Alleen rijen met het vakje
// "Idee van klant" tellen: onderwerpen van de topic generators mogen de klant niet blokkeren. Zo'n idee telt mee als
// het deze maand is aangemaakt en nog Idee is, of als het deze maand is verrijkt.
// Ideeblog van de klant (bloggenerator): een geplande blog met de feiten van de klant. De Shared Blog Generatie
// pakt hem op de gekozen datum op, zoals elke geplande blog. De feiten staan ook in de n8n tabel ideeblog_feiten.
async function createIdeeblog(clientId, { titel, hoofdkeyword, slug, feiten, datum }) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  const rt = (t) => ({ rich_text: [{ text: { content: String(t || '').slice(0, 2000) } }] });
  const properties = {
    [config.fields.title]: { title: [{ text: { content: String(titel || '').slice(0, 2000) } }] },
    [config.fields.status]: { select: { name: config.statusValues.planned } },
    [config.fields.publishDate]: { date: { start: datum } }
  };
  if (config.fields.mainKeyword && hoofdkeyword) properties[config.fields.mainKeyword] = rt(hoofdkeyword);
  if (config.fields.slug && slug) properties[config.fields.slug] = rt(slug);
  if (config.fields.customerNotes && feiten) properties[config.fields.customerNotes] = rt(feiten);
  const vakje = await klantIdeeVeld(notion, config);
  if (vakje) properties[vakje] = { checkbox: true };
  try {
    const db = await notion.databases.retrieve({ database_id: config.databaseId });
    const dbProps = db.properties || {};
    if (dbProps['Controle']) properties['Controle'] = rt('Ideeblog van de klant, geschreven op de feiten van de klant. Geen zoekdata.');
    if (dbProps['Keyword bron']) properties['Keyword bron'] = rt('door de klant opgegeven');
  } catch (err) { /* kolommen zijn optioneel */ }
  const delen = [];
  for (let i = 0; i < String(feiten || '').length; i += 1800) delen.push(String(feiten).slice(i, i + 1800));
  const children = [
    { object: 'block', type: 'callout', callout: { icon: { emoji: '💡' }, rich_text: [{ text: { content: 'Ideeblog van de klant. De blog wordt alleen op deze feiten geschreven.' } }] } },
    ...delen.map((d) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ text: { content: d } }] } }))
  ];
  const page = await notion.pages.create({ parent: { database_id: config.databaseId }, properties, children });
  return { id: page.id };
}

// Een ideeblog dat nog op Gepland staat wijzigen of intrekken. De status wordt hier opnieuw uit Notion gelezen:
// zodra de generatie is gestart (In generatie of verder) mag de klant niets meer veranderen.
async function leesIdeeblog(clientId, pageId) {
  const config = getClient(clientId);
  const items = await listAllPages(clientId);
  const item = items.find((it) => it.id === pageId);
  if (!item) return null;
  return { item, gepland: item.status === config.statusValues.planned && item.vanKlant === true };
}

async function updateIdeeblog(clientId, pageId, { titel, slug, feiten }) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  const rt = (t) => ({ rich_text: [{ text: { content: String(t || '').slice(0, 2000) } }] });
  const properties = { [config.fields.title]: { title: [{ text: { content: String(titel || '').slice(0, 2000) } }] } };
  if (config.fields.slug && slug) properties[config.fields.slug] = rt(slug);
  if (config.fields.customerNotes) properties[config.fields.customerNotes] = rt(feiten);
  await notion.pages.update({ page_id: pageId, properties });
  // De tekst op de pagina vervangen we ook, zodat Notion dezelfde feiten laat zien als de generator gebruikt.
  const oud = await notion.blocks.children.list({ block_id: pageId, page_size: 100 });
  for (const blok of oud.results || []) await notion.blocks.delete({ block_id: blok.id });
  const delen = [];
  for (let i = 0; i < String(feiten || '').length; i += 1800) delen.push(String(feiten).slice(i, i + 1800));
  const children = [
    { object: 'block', type: 'callout', callout: { icon: { emoji: '💡' }, rich_text: [{ text: { content: 'Ideeblog van de klant. De blog wordt alleen op deze feiten geschreven.' } }] } },
    ...delen.map((d) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ text: { content: d } }] } }))
  ];
  await notion.blocks.children.append({ block_id: pageId, children });
}

// De tekst van een geschreven blog vervangen na een aanpassing van de klant. De titel gaat mee. WordPress is al bijgewerkt.
async function vervangBlogInhoud(clientId, pageId, { titel, blokken }) {
  const config = getClient(clientId);
  const notion = getNotionClient(clientId);
  await notion.pages.update({ page_id: pageId, properties: { [config.fields.title]: { title: [{ text: { content: String(titel || '').slice(0, 2000) } }] } } });
  let cursor;
  do {
    const oud = await notion.blocks.children.list({ block_id: pageId, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    for (const blok of oud.results || []) await notion.blocks.delete({ block_id: blok.id });
    cursor = oud.has_more ? oud.next_cursor : undefined;
  } while (cursor);
  for (let i = 0; i < blokken.length; i += 90) {
    await notion.blocks.children.append({ block_id: pageId, children: blokken.slice(i, i + 90) });
  }
}

async function archiveerIdeeblog(clientId, pageId) {
  const notion = getNotionClient(clientId);
  await notion.pages.update({ page_id: pageId, archived: true });
}

async function telIdeeenDezeMaand(clientId) {
  const config = getClient(clientId);
  const maand = new Date().toISOString().slice(0, 7);
  const items = await listAllPages(clientId);
  const ids = new Set();
  for (const it of items) {
    if (!it.vanKlant) continue;
    const nieuwIdee = it.status === config.statusValues.idea && String(it.gemaaktOp || '').slice(0, 7) === maand;
    const verrijkt = String(it.verrijktOp || '').slice(0, 7) === maand;
    if (nieuwIdee || verrijkt) ids.add(it.id);
  }
  return ids.size;
}

module.exports = {
  listAllPages,
  listItems,
  getItemDetail,
  approveItem,
  zetStatusEnOpmerkingen,
  rejectItem,
  createIdea,
  createIdeeblog,
  leesIdeeblog,
  updateIdeeblog,
  archiveerIdeeblog,
  vervangBlogInhoud,
  listIdeaProposals,
  decideIdeaProposal,
  getPerformanceLog,
  telIdeeenDezeMaand
};
