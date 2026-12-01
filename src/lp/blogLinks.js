// Blogs van de klant als linkbestemming op Pagr. pagina's (01-12-2026), alleen voor klanten met Blogr. en Pagr. samen.
// Vaste regels, hier op een plek: blogs staan alleen in de lijst met links onderaan (linksItems), nooit als link midden
// in de tekst, hooguit twee per pagina en de linktekst is de titel van de blog. Zo kan een algemeen woord nooit naar een
// specifiek artikel wijzen.
const { forEachTextLeaf, INLINE_LINK_RE } = require('./slotEngine');
const { stripHtml } = require('./utils');

const MAX_BLOGLINKS = 2;
const MAX_KANDIDATEN = 8;
const ALGEMEEN = new Set(['voor', 'naar', 'over', 'jouw', 'onze', 'deze', 'door', 'zonder', 'laten', 'welke', 'wanneer', 'waarom']);

const woorden = (tekst) => String(tekst || '').toLowerCase().split(/[^a-z0-9à-ÿ]+/).filter((w) => w.length >= 4 && !ALGEMEEN.has(w));
const ontsmet = (t) => stripHtml(String(t || ''), 300).replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&').trim();

// Alle gepubliceerde blogs van de klantsite. Met een blogcategorie in het profiel alleen die categorie (andere berichten
// zijn dan bijvoorbeeld projecten). Gooit bij een fout, de aanroeper meldt dat en schrijft zonder bloglinks verder.
async function haalBlogs(profile, { fetchFn = globalThis.fetch } = {}) {
  const url = String(((profile && profile.bedrijf) || {}).url || '').replace(/\/+$/, '');
  if (!url) return [];
  const haal = async (pad) => {
    const res = await fetchFn(`${url}/wp-json/wp/v2/${pad}`, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; LP-Fabriek-bloglinks/1.0)' }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`WordPress gaf ${res.status} bij het ophalen van de blogs`);
    return res.json();
  };
  const slug = ((profile && profile.wordpress) || {}).blogCategorie;
  let filter = '';
  if (slug) {
    const categorie = await haal(`categories?slug=${encodeURIComponent(slug)}&_fields=id`);
    if (!Array.isArray(categorie) || !categorie[0]) return [];
    filter = `&categories=${categorie[0].id}`;
  }
  const posts = await haal(`posts?per_page=100&status=publish&_fields=id,link,title,excerpt${filter}`);
  return (Array.isArray(posts) ? posts : [])
    .map((p) => ({ label: ontsmet((p.title || {}).rendered), url: p.link || '', omschrijving: stripHtml((p.excerpt || {}).rendered || '', 200) }))
    .filter((p) => p.label && p.url);
}

// De blogs die qua onderwerp bij de pagina kunnen passen. De plaatsnaam telt niet mee, die staat overal. De AI kiest
// uit deze lijst, een blog zonder overlap komt er niet in.
function kiesBlogKandidaten(blogs, { onderwerp = '', plaats = '' } = {}) {
  const plaatsWoorden = new Set(woorden(plaats));
  const stammen = [...new Set(woorden(onderwerp).filter((w) => !plaatsWoorden.has(w)).map((w) => w.slice(0, 6)))];
  return (blogs || [])
    .map((b, i) => ({ b, i, score: stammen.filter((s) => b.label.toLowerCase().includes(s)).length }))
    .filter((x) => x.score > 0)
    .sort((a, c) => c.score - a.score || a.i - c.i)
    .slice(0, MAX_KANDIDATEN)
    .map((x) => ({ ...x.b, blog: true, zusterpagina: false }));
}

// Dwingt de regels af nadat de AI klaar is. Past slotData aan.
function begrensBlogLinks(slotData, linkKandidaten) {
  const blogs = new Map((linkKandidaten || []).filter((k) => k.blog).map((k) => [k.url, k.label]));
  if (!blogs.size || !slotData) return slotData;
  forEachTextLeaf(slotData, (pad, waarde, zet) => {
    if (pad.startsWith('linksItems.')) return;
    if (blogs.has(waarde)) { zet(''); return; }
    const nieuw = waarde.replace(INLINE_LINK_RE, (alles, tekst, href) => (blogs.has(href) ? tekst : alles));
    if (nieuw !== waarde) zet(nieuw);
  });
  if (Array.isArray(slotData.linksItems)) {
    const gezien = new Set();
    slotData.linksItems = slotData.linksItems.filter((item) => {
      if (!item || !blogs.has(item.href)) return true;
      if (gezien.has(item.href) || gezien.size >= MAX_BLOGLINKS) return false;
      gezien.add(item.href);
      item.label = blogs.get(item.href);
      item.zusterpagina = false;
      return true;
    });
  }
  return slotData;
}

const REGEL_VOOR_AI = `Bestemmingen met "blog": true zijn artikelen van deze klant. Zet ze uitsluitend in de slot "linksItems", nooit als link in
de lopende tekst. Kies er hooguit ${MAX_BLOGLINKS}, alleen als het artikel echt dieper ingaat op het onderwerp van deze pagina, en
gebruik de titel van het artikel als label. Past er geen, kies er dan geen.`;

module.exports = { MAX_BLOGLINKS, haalBlogs, kiesBlogKandidaten, begrensBlogLinks, REGEL_VOOR_AI };
