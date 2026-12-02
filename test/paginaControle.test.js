const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../src/services/paginaControle');

const URL1 = 'https://voorbeeld.nl/blog/terras-laten-reinigen/';
const goed = `<!doctype html><html lang="nl"><head><title>Terras laten reinigen: wanneer is het tijd</title>
<meta name="description" content="Ontdek wanneer groene aanslag, mos en gladheid reden zijn voor reiniging en waarom controle nodig is.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://voorbeeld.nl/blog/terras-laten-reinigen/">
<meta property="og:url" content="https://voorbeeld.nl/blog/terras-laten-reinigen/"><meta property="og:title" content="Terras">
</head><body><h1>Terras laten reinigen</h1><img src="a.jpg" alt="terras"></body></html>`;

const pagina = (html, extra = {}) => ({ url: URL1, status: 200, eindUrl: URL1, html, headers: {}, ...extra });
const teksten = (r) => r.map((x) => x.tekst);

test('een complete pagina heeft geen problemen', () => {
  assert.deepEqual(p.beoordeelPagina(pagina(goed)), []);
});

test('ontbrekende canonical en og:url (zoals bij Schuijt) zijn oranje', () => {
  const html = goed.replace(/<link rel="canonical"[^>]*>/, '').replace(/<meta property="og:url"[^>]*>/, '');
  const r = p.beoordeelPagina(pagina(html));
  assert.ok(teksten(r).includes('er staat geen canonical'));
  assert.ok(teksten(r).some((t) => t.includes('og:url ontbreekt')));
  assert.ok(r.every((x) => x.niveau === 'oranje'));
});

test('canonical met andere volgorde van attributen en zonder slash telt als zelfde pagina', () => {
  const html = goed.replace(/<link rel="canonical"[^>]*>/, '<link href="https://www.voorbeeld.nl/blog/terras-laten-reinigen" rel="canonical" />');
  assert.deepEqual(p.beoordeelPagina(pagina(html)), []);
});

test('canonical naar een andere pagina is oranje', () => {
  const html = goed.replace('blog/terras-laten-reinigen/">\n<meta property="og:url"', 'blog/oprit-bestraten/">\n<meta property="og:url"');
  const r = p.beoordeelPagina(pagina(html));
  assert.ok(teksten(r).some((t) => t.startsWith('de canonical wijst naar een ander adres')));
});

test('noindex in de pagina of in de header is rood', () => {
  const a = p.beoordeelPagina(pagina(goed.replace('<title>', '<meta name="robots" content="noindex,follow"><title>')));
  assert.ok(a.some((x) => x.niveau === 'rood' && /noindex/.test(x.tekst)));
  const b = p.beoordeelPagina(pagina(goed, { headers: { 'x-robots-tag': 'noindex' } }));
  assert.ok(b.some((x) => x.niveau === 'rood'));
});

test('geen title is rood, geen meta omschrijving oranje', () => {
  const r = p.beoordeelPagina(pagina(goed.replace(/<title>.*<\/title>/, '').replace(/<meta name="description"[^>]*>/, '')));
  assert.ok(r.some((x) => x.niveau === 'rood' && x.tekst === 'er staat geen title'));
  assert.ok(r.some((x) => x.niveau === 'oranje' && x.tekst === 'er staat geen meta omschrijving'));
});

test('te lange en te korte meta omschrijving', () => {
  const lang = p.beoordeelPagina(pagina(goed.replace(/content="Ontdek[^"]*"/, `content="${'a'.repeat(200)}"`)));
  assert.ok(lang.some((x) => /200 tekens/.test(x.tekst)));
  const kort = p.beoordeelPagina(pagina(goed.replace(/content="Ontdek[^"]*"/, 'content="Te kort"')));
  assert.ok(kort.some((x) => /maar 7 tekens/.test(x.tekst)));
});

test('h1, taal, viewport en alt teksten', () => {
  const html = goed.replace('<html lang="nl">', '<html>').replace(/<meta name="viewport"[^>]*>/, '').replace('<h1>Terras laten reinigen</h1>', '<h1>a</h1><h1>b</h1>')
    .replace('</body>', '<img src="1.jpg"><img src="2.jpg" alt=""><img src="3.jpg"></body>').replace('alt="terras"', '');
  const t = teksten(p.beoordeelPagina(pagina(html)));
  assert.ok(t.some((x) => /2 h1 koppen/.test(x)));
  assert.ok(t.some((x) => /lang/.test(x)));
  assert.ok(t.some((x) => /viewport/.test(x)));
  assert.ok(t.some((x) => /geen van de 4 afbeeldingen/.test(x)));
  // Een pagina waar de meeste maar niet alle afbeeldingen een alt missen (zoals Basecamp) geeft geen melding.
  const meeste = p.beoordeelPagina(pagina(goed.replace('</body>', '<img src="1.jpg"><img src="2.jpg"><img src="3.jpg"></body>')));
  assert.ok(!teksten(meeste).some((x) => /alt tekst/.test(x)));
});

test('status 404 is rood, niet op te halen is oranje en nooit groen', () => {
  assert.equal(p.beoordeelPagina(pagina('', { status: 404 }))[0].niveau, 'rood');
  const r = p.beoordeelPagina(pagina('', { status: 0 }));
  assert.equal(r[0].niveau, 'oranje');
  assert.ok(r.length > 0);
});

test('een adres zonder https is rood', () => {
  const r = p.beoordeelPagina({ url: 'http://voorbeeld.nl/x/', status: 200, eindUrl: 'http://voorbeeld.nl/x/', html: goed, headers: {} });
  assert.ok(r.some((x) => x.niveau === 'rood' && /https/.test(x.tekst)));
});

test('robots.txt die alles blokkeert is rood, sitemap uit robots wordt gevonden', () => {
  const blok = p.beoordeelSite({ robots: { status: 200, tekst: 'User-agent: *\nDisallow: /\n' }, sitemap: { status: 200 }, host: 'a.nl' });
  assert.equal(blok.problemen[0].niveau, 'rood');
  const ok = p.beoordeelSite({ robots: { status: 200, tekst: 'User-agent: *\nDisallow: /wp-admin/\nSitemap: https://a.nl/sm.xml' }, sitemap: { status: 200 }, host: 'a.nl' });
  assert.deepEqual(ok.problemen, []);
  assert.equal(ok.sitemapAdres, 'https://a.nl/sm.xml');
});

test('geen sitemap is oranje, geen robots.txt (404) is geen probleem', () => {
  const r = p.beoordeelSite({ robots: { status: 404, tekst: '' }, sitemap: { status: 404 }, host: 'a.nl' });
  assert.equal(r.problemen.length, 1);
  assert.equal(r.problemen[0].niveau, 'oranje');
});

test('maakSignalen voegt dezelfde problemen van meerdere blogs samen', () => {
  const pr = [{ niveau: 'oranje', tekst: 'er staat geen canonical' }];
  const s = p.maakSignalen({ resultaten: [{ titel: 'A', url: 'u1', problemen: pr }, { titel: 'B', url: 'u2', problemen: pr }] });
  assert.equal(s.length, 1);
  assert.match(s[0].tekst, /er staat geen canonical \(2 van 2 blogs\)/);
  assert.equal(s[0].niveau, 'oranje');
  assert.deepEqual(p.maakSignalen({ resultaten: [{ titel: 'A', url: 'u', problemen: [] }] }), []);
});

test('signalenVoorKlant haalt blogs, robots en sitemap op met een nepfetch', async () => {
  const aangeroepen = [];
  const fetch = async (url) => {
    aangeroepen.push(url);
    const tekst = url.endsWith('robots.txt') ? 'User-agent: *\nDisallow:\n' : url.endsWith('sitemap.xml') ? '<urlset/>' : goed.replace(/<link rel="canonical"[^>]*>/, '');
    return { status: 200, url, text: async () => tekst, headers: { get: () => null } };
  };
  const s = await p.signalenVoorKlant([{ url: URL1, titel: 'Terras' }], { fetch });
  assert.equal(s.length, 1);
  assert.match(s[0].tekst, /geen canonical/);
  assert.ok(aangeroepen.includes('https://voorbeeld.nl/robots.txt'));
  assert.ok(aangeroepen.includes('https://voorbeeld.nl/sitemap.xml'));
});

test('signalenVoorKlant zonder live blogs geeft niets terug en netwerkfout wordt oranje', async () => {
  assert.deepEqual(await p.signalenVoorKlant([]), []);
  const fetch = async () => { throw new Error('boem'); };
  const s = await p.signalenVoorKlant([{ url: URL1, titel: 'T' }], { fetch });
  assert.ok(s.length >= 1);
  assert.ok(s.every((x) => x.niveau === 'oranje'));
});
