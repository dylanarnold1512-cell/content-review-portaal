// Paginabron controle (2-12-2026).
//
// Aanleiding: bij Schuijt ontbrak op de hele site een canonical en og:url, en geen enkele controle zag dat.
// Een controle die alleen kijkt naar wat Google meldt, ziet een ontbrekende tag niet. Hier halen we de echte
// pagina van de nieuwste live blogs per klant op en lezen we de paginabron, zoals Google dat ook doet.
//
// Per blog: status, noindex, title, meta description, canonical (en of die naar de pagina zelf wijst), og:url,
// og:title, precies een h1, taal van de pagina, viewport en afbeeldingen zonder alt tekst.
// Per site: robots.txt (geen blokkade van alles) en een sitemap.
//
// Regels: stilte is nooit groen. Kon een pagina niet worden opgehaald, dan is dat oranje, nooit groen.
// De pure functies staan bovenaan en worden getest in test/paginaControle.test.js.

const MAX_HTML = 1500000;
const TIMEOUT_MS = 15000;
const UA = 'Mozilla/5.0 (compatible; BlogrSysteemcheck/1.0; +https://portaal.advertisr.nl)';

// ---- Pure functies ----

function attr(tag, naam) {
  const re = new RegExp(`\\b${naam}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = String(tag || '').match(re);
  if (!m) return null;
  return decodeer(m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4]);
}

function decodeer(s) {
  return String(s == null ? '' : s)
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').trim();
}

function metaWaarde(html, sleutelAttr, sleutel) {
  const tags = String(html).match(/<meta\b[^>]*>/gi) || [];
  for (const t of tags) {
    if ((attr(t, sleutelAttr) || '').toLowerCase() === sleutel.toLowerCase()) {
      const c = attr(t, 'content');
      return c === null ? '' : c;
    }
  }
  return null;
}

function canonicalWaarden(html) {
  const tags = String(html).match(/<link\b[^>]*>/gi) || [];
  const uit = [];
  for (const t of tags) {
    const rel = (attr(t, 'rel') || '').toLowerCase().split(/\s+/);
    if (rel.includes('canonical')) uit.push(attr(t, 'href') || '');
  }
  return uit;
}

// Adres vergelijkbaar maken: zonder www, zonder slash aan het eind, zonder query en hash.
function normaal(url, basis) {
  try {
    const u = new URL(url, basis);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const pad = (u.pathname || '/').replace(/\/+$/, '') || '/';
    return `${host}${decodeURIComponentVeilig(pad).toLowerCase()}`;
  } catch (e) {
    return '';
  }
}

function decodeURIComponentVeilig(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

function tekstZonderTags(s) {
  return decodeer(String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '));
}

// Beoordeelt een opgehaalde pagina. Geeft een lijst { niveau, tekst } terug, leeg als alles goed is.
// pagina: { url, status, eindUrl, html, headers }
function beoordeelPagina(pagina) {
  const p = pagina || {};
  const problemen = [];
  const voeg = (niveau, tekst) => problemen.push({ niveau, tekst });
  const url = p.url || '';

  if (!/^https:\/\//i.test(url)) voeg('rood', 'het adres begint niet met https');
  if (!p.status) { voeg('oranje', 'de pagina kon niet worden opgehaald'); return problemen; }
  if (p.status >= 400) { voeg('rood', `de pagina geeft status ${p.status}`); return problemen; }
  if (p.status >= 300) { voeg('oranje', `de pagina geeft status ${p.status} en blijft een doorverwijzing`); return problemen; }

  const html = String(p.html || '');
  if (!html.trim()) { voeg('oranje', 'de pagina is leeg'); return problemen; }
  const kop = html.slice(0, MAX_HTML);

  // Verwijst de pagina door naar een heel ander adres, dan is het Live URL in Notion niet meer het echte adres.
  if (p.eindUrl && normaal(p.eindUrl) !== normaal(url) && normaal(p.eindUrl).split('/')[0] === normaal(url).split('/')[0]) {
    voeg('oranje', `het adres stuurt door naar ${p.eindUrl}`);
  }

  const robots = (metaWaarde(kop, 'name', 'robots') || '') + ' ' + (metaWaarde(kop, 'name', 'googlebot') || '');
  const xrobots = String((p.headers && (p.headers['x-robots-tag'] || p.headers['X-Robots-Tag'])) || '');
  if (/noindex|none/i.test(robots) || /noindex|none/i.test(xrobots)) voeg('rood', 'de pagina staat op noindex, Google toont hem niet');

  const titel = (kop.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  if (!tekstZonderTags(titel)) voeg('rood', 'er staat geen title');
  else if (tekstZonderTags(titel).length > 75) voeg('oranje', `de title is ${tekstZonderTags(titel).length} tekens, Google kapt hem af`);

  const omschrijving = metaWaarde(kop, 'name', 'description');
  if (omschrijving === null || !omschrijving.trim()) voeg('oranje', 'er staat geen meta omschrijving');
  else if (omschrijving.length < 50) voeg('oranje', `de meta omschrijving is maar ${omschrijving.length} tekens`);
  else if (omschrijving.length > 170) voeg('oranje', `de meta omschrijving is ${omschrijving.length} tekens, Google kapt hem af`);

  const canon = canonicalWaarden(kop);
  if (!canon.length || !canon[0].trim()) voeg('oranje', 'er staat geen canonical');
  else {
    if (canon.length > 1 && new Set(canon.map((c) => normaal(c, url))).size > 1) voeg('rood', 'er staan meerdere verschillende canonicals');
    else if (normaal(canon[0], url) !== normaal(p.eindUrl || url)) voeg('oranje', `de canonical wijst naar een ander adres (${canon[0]})`);
  }

  const ogUrl = metaWaarde(kop, 'property', 'og:url');
  const ogTitel = metaWaarde(kop, 'property', 'og:title');
  const ontbreekt = [];
  if (!ogUrl || !ogUrl.trim()) ontbreekt.push('og:url');
  if (!ogTitel || !ogTitel.trim()) ontbreekt.push('og:title');
  if (ontbreekt.length) voeg('oranje', `${ontbreekt.join(' en ')} ontbreekt`);
  else if (ogUrl && normaal(ogUrl, url) !== normaal(p.eindUrl || url)) voeg('oranje', 'og:url wijst naar een ander adres');

  const h1 = (html.match(/<h1\b/gi) || []).length;
  if (h1 === 0) voeg('oranje', 'er staat geen h1 op de pagina');
  else if (h1 > 1) voeg('oranje', `er staan ${h1} h1 koppen op de pagina`);

  const htmlTag = (kop.match(/<html\b[^>]*>/i) || [])[0] || '';
  if (!attr(htmlTag, 'lang')) voeg('oranje', 'de taal van de pagina (lang) ontbreekt');
  if (metaWaarde(kop, 'name', 'viewport') === null) voeg('oranje', 'er staat geen viewport, de pagina is niet mobiel ingericht');

  const afbeeldingen = html.match(/<img\b[^>]*>/gi) || [];
  const zonderAlt = afbeeldingen.filter((t) => {
    const alt = attr(t, 'alt');
    return alt === null || !alt.trim();
  }).length;
  // Een lege alt is bij een decoratieve afbeelding juist goed, en thema's hebben er vaak veel. Op Basecamp (een goede pagina)
  // heeft 5 van de 6 afbeeldingen geen alt. We melden daarom pas als geen enkele van minstens drie afbeeldingen een alt heeft.
  if (afbeeldingen.length >= 3 && zonderAlt === afbeeldingen.length) voeg('oranje', `geen van de ${afbeeldingen.length} afbeeldingen heeft een alt tekst`);

  return problemen;
}

// Beoordeelt robots.txt en de sitemap van een site.
// robots: { status, tekst }, sitemap: { status }
function beoordeelSite({ robots, sitemap, host }) {
  const problemen = [];
  const voeg = (niveau, tekst) => problemen.push({ niveau, tekst });
  const r = robots || {};
  let sitemapAdres = '';
  if (!r.status) voeg('oranje', `robots.txt van ${host} kon niet worden opgehaald`);
  else if (r.status === 200) {
    const regels = String(r.tekst || '').split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim());
    let alleBots = false;
    let blokkeertAlles = false;
    for (const l of regels) {
      const m = l.match(/^([a-z-]+)\s*:\s*(.*)$/i);
      if (!m) continue;
      const k = m[1].toLowerCase();
      const v = m[2].trim();
      if (k === 'user-agent') alleBots = v === '*';
      if (k === 'disallow' && alleBots && v === '/') blokkeertAlles = true;
      if (k === 'sitemap' && !sitemapAdres) sitemapAdres = v;
    }
    if (blokkeertAlles) voeg('rood', `robots.txt van ${host} blokkeert de hele site voor Google`);
  }
  const s = sitemap || {};
  if (!s.status) voeg('oranje', `de sitemap van ${host} kon niet worden opgehaald`);
  else if (s.status >= 400) voeg('oranje', `${host} heeft geen bereikbare sitemap (status ${s.status})`);
  return { problemen, sitemapAdres };
}

function slechtsteNiveau(lijst) {
  if (lijst.some((p) => p.niveau === 'rood')) return 'rood';
  return lijst.length ? 'oranje' : 'groen';
}

// Maakt van de uitkomsten van een klant cockpit signalen: een per soort, zodat het scherm kort blijft.
// resultaten: [{ titel, url, problemen: [{niveau, tekst}] }], siteProblemen: [{niveau, tekst}]
function maakSignalen({ resultaten = [], siteProblemen = [] }) {
  const signalen = [];
  const metProbleem = resultaten.filter((r) => r.problemen.length);
  if (metProbleem.length) {
    // Dezelfde problemen op meerdere blogs (zoals een ontbrekende canonical) worden een melding, met de aantallen erbij.
    const perTekst = new Map();
    for (const r of metProbleem) {
      for (const p of r.problemen) {
        const rec = perTekst.get(p.tekst) || { niveau: p.niveau, blogs: [] };
        if (p.niveau === 'rood') rec.niveau = 'rood';
        rec.blogs.push(r);
        perTekst.set(p.tekst, rec);
      }
    }
    const lijst = [...perTekst.entries()].sort((a, b) => (b[1].niveau === 'rood') - (a[1].niveau === 'rood'));
    const niveau = lijst.some(([, v]) => v.niveau === 'rood') ? 'rood' : 'oranje';
    const eerste = lijst.slice(0, 3).map(([tekst, v]) => `${tekst}${resultaten.length > 1 ? ` (${v.blogs.length} van ${resultaten.length} blogs)` : ''}`).join('; ');
    const meer = lijst.length > 3 ? ` en ${lijst.length - 3} andere punten` : '';
    signalen.push({
      soort: 'blog', niveau,
      tekst: `Paginabron van de nieuwste live blogs: ${eerste}${meer}`,
      details: metProbleem.flatMap((r) => r.problemen.map((p) => `${r.titel || r.url}: ${p.tekst}`)).slice(0, 12)
    });
  }
  if (siteProblemen.length) {
    signalen.push({
      soort: 'blog', niveau: slechtsteNiveau(siteProblemen),
      tekst: `Paginabron van de site: ${siteProblemen.map((p) => p.tekst).join('; ')}`,
      details: siteProblemen.map((p) => p.tekst)
    });
  }
  return signalen;
}

// ---- Echte metingen ----

async function haalOp(url, deps = {}) {
  const fetchFn = deps.fetch || globalThis.fetch;
  try {
    const res = await fetchFn(url, {
      redirect: 'follow',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const tekst = (await res.text()).slice(0, MAX_HTML);
    const headers = {};
    if (res.headers && typeof res.headers.get === 'function') {
      const x = res.headers.get('x-robots-tag');
      if (x) headers['x-robots-tag'] = x;
    }
    return { url, status: res.status, eindUrl: res.url || url, html: tekst, headers };
  } catch (err) {
    return { url, status: 0, eindUrl: url, html: '', headers: {}, fout: err.message };
  }
}

// Controleert de blogs van een klant. kandidaten: [{ url, titel }], hoogstens twee per klant.
// Een site wordt een keer per host gecontroleerd.
async function signalenVoorKlant(kandidaten, deps = {}) {
  const lijst = (kandidaten || []).filter((k) => k && k.url).slice(0, deps.max || 2);
  if (!lijst.length) return [];
  const resultaten = [];
  for (const k of lijst) {
    const pagina = await haalOp(k.url, deps);
    resultaten.push({ titel: k.titel, url: k.url, problemen: beoordeelPagina(pagina) });
  }
  let siteProblemen = [];
  try {
    const eerste = new URL(lijst[0].url);
    const basis = `${eerste.protocol}//${eerste.host}`;
    const robots = await haalOp(`${basis}/robots.txt`, deps);
    const eerstBeoordeeld = beoordeelSite({ robots: { status: robots.status, tekst: robots.html }, sitemap: { status: 200 }, host: eerste.host });
    const sitemapUrl = eerstBeoordeeld.sitemapAdres || `${basis}/sitemap.xml`;
    const sitemap = await haalOp(sitemapUrl, deps);
    siteProblemen = beoordeelSite({ robots: { status: robots.status, tekst: robots.html }, sitemap: { status: sitemap.status }, host: eerste.host }).problemen;
  } catch (err) {
    siteProblemen = [{ niveau: 'oranje', tekst: `de site kon niet worden gecontroleerd: ${err.message}` }];
  }
  return maakSignalen({ resultaten, siteProblemen });
}

module.exports = {
  attr,
  metaWaarde,
  canonicalWaarden,
  normaal,
  beoordeelPagina,
  beoordeelSite,
  maakSignalen,
  haalOp,
  signalenVoorKlant
};
