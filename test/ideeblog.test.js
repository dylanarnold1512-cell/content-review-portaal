const test = require('node:test');
const assert = require('node:assert');
const ideeblog = require('../src/services/ideeblog');

const FEITEN = 'De kerstbomenverkoop start morgen en loopt tot en met zondag 13 december. Op zaterdag 12 december is er een kerstborrel tussen de bomen met een vuurtje, een hapje en een drankje.';
const NU = new Date('2026-12-04T10:00:00Z');

function deps(items, rij) {
  return {
    lijstBlogs: async () => items,
    zoekRij: async () => rij
  };
}

test('instellingen komen uit de Clients rij, anders de standaard', () => {
  assert.deepStrictEqual(
    ideeblog.instellingenUitRij({ ideeen_per_week: '3', blog_min_afstand_dagen: 5 }),
    { ideeenPerWeek: 3, maxOpenIdeeblogs: 1, maxBlogsPerWeek: 2, minAfstandDagen: 5, minFeitenWoorden: 20 }
  );
  assert.strictEqual(ideeblog.instellingenUitRij(null).ideeenPerWeek, 1);
});

test('controle gebruikt blogs en instellingen van de klant', async () => {
  const items = [{ id: 'a', titel: 'Vorige', status: 'Gepubliceerd', vanKlant: true, gemaaktOp: '2026-12-02T09:00:00Z', publicatiedatum: '2026-12-02', mainKeyword: 'iets anders' }];
  const idee = { titel: 'Kerstbomenverkoop bij Roots', hoofdkeyword: 'kerstbomen kopen tilburg', feiten: FEITEN, gewenstDatum: '2026-12-12' };
  const standaard = await ideeblog.controle('c', 'Roots', idee, deps(items, {}), NU);
  assert.ok(standaard.blokkades.some((b) => b.code === 'tegoed_op'));
  const ruimer = await ideeblog.controle('c', 'Roots', idee, deps(items, { ideeen_per_week: 2 }), NU);
  assert.strictEqual(ruimer.ok, true);
});

test('een fout bij het lezen van de Clients rij valt terug op de standaard', async () => {
  const d = { lijstBlogs: async () => [], zoekRij: async () => { throw new Error('geen rij'); } };
  const res = await ideeblog.dagen('c', 'Roots', d, NU);
  assert.strictEqual(res.dagen.length, 75);
  assert.strictEqual(res.instellingen.ideeenPerWeek, 1);
});

const MAAK_NU = new Date('2026-12-04T12:00:00Z');
const MAAK_FEITEN = 'De kerstbomenverkoop start zaterdag 5 december en loopt door tot zondag 13 december zolang de voorraad strekt. Op zaterdag 12 december is er een kerstborrel met vuurtje, hapje en drankje.';

function maakDeps(extra) {
  const log = {};
  const d = Object.assign({
    lijstBlogs: async () => [],
    zoekRij: async () => null,
    maakPagina: async (id, data) => { log.pagina = data; return { id: 'p1' }; },
    bewaarFeiten: async (rij) => { log.feiten = rij; },
    stuurMelding: async (chat, tekst) => { log.melding = { chat, tekst }; }
  }, extra);
  return { d, log };
}

test('maak: maakt pagina, bewaart feiten en stuurt melding', async () => {
  const { d, log } = maakDeps();
  const uit = await ideeblog.maak('roots', 'Hostel Roots', { titel: 'Kerstbomen kopen bij Hostel Roots', feiten: MAAK_FEITEN, gewenstDatum: '2026-12-09' }, d, MAAK_NU);
  assert.strictEqual(uit.ok, true);
  assert.strictEqual(log.pagina.slug, 'kerstbomen-kopen-bij-hostel-roots');
  assert.strictEqual(log.feiten.page_id, 'p1');
  assert.strictEqual(log.melding.chat, '-5035430754');
  assert.ok(log.melding.tekst.includes('Hostel Roots'));
});

test('maak: te weinig feiten maakt niets aan', async () => {
  let gemaakt = false;
  const { d } = maakDeps({ maakPagina: async () => { gemaakt = true; return { id: 'x' }; } });
  const uit = await ideeblog.maak('roots', 'Hostel Roots', { titel: 'Test', feiten: 'te kort', gewenstDatum: '2026-12-09' }, d, MAAK_NU);
  assert.strictEqual(uit.ok, false);
  assert.strictEqual(gemaakt, false);
});

test('controle: vandaag kiezen kan niet zonder IDEEBLOG_DIRECT', async () => {
  const { d } = maakDeps();
  const uit = await ideeblog.controle('roots', 'Hostel Roots', { titel: 'Kerstbomen', feiten: MAAK_FEITEN, gewenstDatum: '2026-12-04' }, d, MAAK_NU);
  assert.strictEqual(uit.ok, false);
  assert.ok(uit.blokkades.some((b) => b.code === 'datum_verleden'));
});

test('maak: bij vandaag start de generatie pas na pagina en feiten, en een fout daarin breekt niets', async () => {
  const oud = process.env.IDEEBLOG_DIRECT;
  process.env.IDEEBLOG_DIRECT = 'ja';
  try {
    const volgorde = [];
    const { d } = maakDeps({
      maakPagina: async () => { volgorde.push('pagina'); return { id: 'p1' }; },
      bewaarFeiten: async () => { volgorde.push('feiten'); },
      startGeneratie: async () => { volgorde.push('start'); }
    });
    const idee = { titel: 'Kerstbomen kopen bij Hostel Roots', feiten: MAAK_FEITEN, gewenstDatum: '2026-12-04' };
    const uit = await ideeblog.maak('roots', 'Hostel Roots', idee, d, MAAK_NU);
    assert.strictEqual(uit.ok, true);
    assert.strictEqual(uit.direct, true);
    assert.deepStrictEqual(volgorde, ['pagina', 'feiten', 'start']);
    const stuk = maakDeps({ startGeneratie: async () => { throw new Error('n8n bereikbaar niet'); } }).d;
    const uit2 = await ideeblog.maak('roots', 'Hostel Roots', idee, stuk, MAAK_NU);
    assert.strictEqual(uit2.ok, true);
    assert.strictEqual(uit2.direct, false);
  } finally {
    if (oud === undefined) delete process.env.IDEEBLOG_DIRECT; else process.env.IDEEBLOG_DIRECT = oud;
  }
});

test('maak: een andere dag dan vandaag start de generatie niet', async () => {
  let gestart = false;
  const { d } = maakDeps({ startGeneratie: async () => { gestart = true; } });
  const uit = await ideeblog.maak('roots', 'Hostel Roots', { titel: 'Kerstbomen kopen bij Hostel Roots', feiten: MAAK_FEITEN, gewenstDatum: '2026-12-09' }, d, MAAK_NU);
  assert.strictEqual(uit.ok, true);
  assert.strictEqual(gestart, false);
  assert.strictEqual(uit.direct, false);
});

// Mijn ideeën: lijst, wijzigen en intrekken
const LANG = 'De kerstvakantie loopt van 18 december tot en met 3 januari. Een gezinskamer voor vier personen kost ongeveer 45 euro per persoon per nacht en heeft een eigen badkamer.';

function mijnDeps(status, extra) {
  const log = { meldingen: [] };
  const d = Object.assign({
    statusGepland: 'Gepland',
    lijstBlogs: async () => [
      { id: 'a', titel: 'Eigen idee', status, vanKlant: true, publicatiedatum: '2026-12-10', opmerkingenKlant: LANG },
      { id: 'b', titel: 'Onze blog', status: 'Gepland', vanKlant: false, publicatiedatum: '2026-12-11', opmerkingenKlant: '' }
    ],
    zoekRij: async () => null,
    leesIdeeblog: async () => ({ item: { id: 'a', titel: 'Eigen idee' }, gepland: status === 'Gepland' }),
    pasPagina: async (id, pageId, data) => { log.pagina = { pageId, data }; },
    werkFeitenBij: async (rij) => { log.feiten = rij; },
    archiveerPagina: async (id, pageId) => { log.archief = pageId; },
    verwijderFeiten: async (pageId) => { log.verwijderd = pageId; },
    stuurMelding: async (chat, tekst) => { log.meldingen.push(tekst); }
  }, extra);
  return { d, log };
}

test('lijst toont alleen eigen ideeën en feiten alleen bij wijzigbare', async () => {
  const gepland = await ideeblog.lijst('c', mijnDeps('Gepland').d);
  assert.strictEqual(gepland.length, 1);
  assert.strictEqual(gepland[0].kanWijzigen, true);
  assert.ok(gepland[0].feiten.includes('45 euro'));
  const klaar = await ideeblog.lijst('c', mijnDeps('Ter review').d);
  assert.strictEqual(klaar[0].kanWijzigen, false);
  assert.strictEqual(klaar[0].feiten, '');
});

test('wijzigen werkt Notion en de n8n tabel bij en meldt het', async () => {
  const { d, log } = mijnDeps('Gepland');
  const res = await ideeblog.wijzig('c', 'Roots', 'a', { titel: 'Nieuw onderwerp', feiten: LANG }, d);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(log.pagina.pageId, 'a');
  assert.strictEqual(log.pagina.data.slug, 'nieuw-onderwerp');
  assert.strictEqual(log.feiten.page_id, 'a');
  assert.strictEqual(log.meldingen.length, 1);
});

test('wijzigen en intrekken mag niet meer als de blog al in de maak is', async () => {
  const { d, log } = mijnDeps('In generatie');
  const w = await ideeblog.wijzig('c', 'Roots', 'a', { titel: 'Nieuw', feiten: LANG }, d);
  assert.strictEqual(w.ok, false);
  const t = await ideeblog.trekIn('c', 'Roots', 'a', d);
  assert.strictEqual(t.ok, false);
  assert.strictEqual(log.pagina, undefined);
  assert.strictEqual(log.archief, undefined);
});

test('wijzigen met te weinig feiten wordt geweigerd', async () => {
  const { d, log } = mijnDeps('Gepland');
  const res = await ideeblog.wijzig('c', 'Roots', 'a', { titel: 'Nieuw', feiten: 'kort' }, d);
  assert.strictEqual(res.ok, false);
  assert.strictEqual(log.pagina, undefined);
});

test('intrekken archiveert de pagina en verwijdert de feiten, ook als de tabel faalt', async () => {
  const { d, log } = mijnDeps('Gepland', { verwijderFeiten: async () => { throw new Error('tabel weg'); } });
  const res = await ideeblog.trekIn('c', 'Roots', 'a', d);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(log.archief, 'a');
});
