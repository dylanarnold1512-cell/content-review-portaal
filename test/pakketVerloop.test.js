const test = require('node:test');
const assert = require('node:assert');
const { sectieKanaalVerloop, bouwTekst } = require('../src/services/pakket');

const kanaal = (kosten, klikken, conversies) => ({ kosten, klikken, conversies });
const rij = (klant, maand, data, extra) => ({ id: maand, klant, jaar: 2026, maand, data: JSON.stringify(data), createdAt: `2026-${String(maand + 1).padStart(2, '0')}-02T08:00:00.000Z`, updatedAt: `2026-${String(maand + 1).padStart(2, '0')}-02T08:00:00.000Z`, ...(extra || {}) });
const maak = (opties) => { const r = sectieKanaalVerloop({ klant: 'X', jaar: 2026, maand: 10, huidig: { googleAds: kanaal(100, 50, 4) }, ...opties }); return r && r.join('\n'); };

test('toont maximaal zes maanden en berekent de kosten per conversie', () => {
  const rijen = [3, 4, 5, 6, 7, 8, 9].map((m) => rij('X', m, { googleAds: kanaal(1000 + m, 100 * m, 2) }));
  const t = maak({ rijen });
  assert.ok(!/april 2026/.test(t));
  assert.match(t, /mei 2026: €1\.005,00 kosten, 500 klikken, 2 conversies, €502,50 per conversie/);
  assert.match(t, /oktober 2026: €100,00 kosten, 50 klikken, 4 conversies, €25,00 per conversie/);
  assert.equal(t.split('\n').filter((r) => / 2026: /.test(r)).length, 6);
});

test('nieuwste rij wint en andere klanten tellen niet mee', () => {
  const rijen = [
    rij('X', 9, { googleAds: kanaal(1, 1, 1) }),
    rij('X', 9, { googleAds: kanaal(222, 22, 2) }, { id: 99, updatedAt: '2026-11-01T00:00:00.000Z' }),
    rij('Y', 8, { googleAds: kanaal(777, 77, 7) })
  ];
  const t = maak({ rijen });
  assert.match(t, /september 2026: €222,00 kosten/);
  assert.ok(!/777/.test(t) && !/augustus 2026/.test(t));
});

test('het rapport gaat voor bij de twee maanden ervoor, niet daarvoor', () => {
  const rijen = [7, 8, 9].map((m) => rij('X', m, { googleAds: kanaal(500, 50, 5) }));
  const t = maak({ rijen, verloopCijfers: { 7: { googleAds: { conversies: 70 } }, 8: { googleAds: { conversies: 80 } }, 9: { googleAds: { conversies: 90 } } } });
  assert.match(t, /juli 2026: €500,00 kosten, 50 klikken, 5 conversies/);
  assert.match(t, /augustus 2026: €500,00 kosten, 50 klikken, 80 conversies/);
  assert.match(t, /september 2026: €500,00 kosten, 50 klikken, 90 conversies/);
});

test('werkt over de jaargrens en zonder conversies geen kosten per conversie', () => {
  const rijen = [{ ...rij('X', 11, { googleAds: kanaal(10, 5, 0) }), jaar: 2025, createdAt: '2025-12-02T00:00:00Z' }, { ...rij('X', 12, { googleAds: kanaal(20, 6, 1) }), jaar: 2025, createdAt: '2026-01-02T00:00:00Z' }];
  const t = sectieKanaalVerloop({ rijen, klant: 'X', jaar: 2026, maand: 1, huidig: { googleAds: kanaal(30, 7, 0) } }).join('\n');
  assert.match(t, /november 2025: €10,00 kosten, 5 klikken, 0 conversies\n/);
  assert.match(t, /januari 2026: €30,00 kosten, 7 klikken, 0 conversies$/);
});

test('kanalen zonder cijfers deze maand of met maar een maand worden niet getoond', () => {
  const rijen = [rij('X', 9, { googleAds: kanaal(1, 1, 1), bingAds: kanaal(5, 5, 1), metaAds: kanaal(0, 0, 0) })];
  const t = maak({ rijen, huidig: { googleAds: kanaal(2, 2, 2), metaAds: kanaal(50, 10, 1) } });
  assert.match(t, /Google Ads/);
  assert.ok(!/Bing Ads/.test(t) && !/Meta Ads\n/.test(t));
  assert.equal(maak({ rijen: [] }), null);
  assert.equal(maak({ rijen, huidig: null }), null);
});

test('oude Meta maanden worden bij Digital Impact klanten weggelaten', () => {
  const rijen = [8, 9].map((m) => rij('SPAWW', m, { metaAds: kanaal(300, 200, 100) }));
  const t = sectieKanaalVerloop({ rijen, klant: 'SPAWW', jaar: 2026, maand: 10, huidig: { metaAds: kanaal(300, 93, 8) } }).join('\n');
  assert.ok(!/augustus 2026/.test(t));
  assert.match(t, /september 2026/);
  assert.match(t, /voor september 2026 zijn weggelaten/);
  const anders = sectieKanaalVerloop({ rijen: rijen.map((r) => ({ ...r, klant: 'X' })), klant: 'X', jaar: 2026, maand: 10, huidig: { metaAds: kanaal(300, 93, 8) } }).join('\n');
  assert.match(anders, /augustus 2026/);
});

test('waarschuwt bij cijfers van voor het einde van de maand en bij ontbrekende waarden', () => {
  const rijen = [rij('X', 9, { googleAds: { kosten: 10, klikken: 5 } }, { createdAt: '2026-09-21T08:00:00.000Z' })];
  const t = maak({ rijen });
  assert.match(t, /september 2026 \(opgehaald voor het einde van de maand\): €10,00 kosten, 5 klikken, conversies onbekend/);
  assert.match(t, /mogelijk niet compleet/);
});

test('het blok staat boven de actiepunten en bevat geen streepjes', () => {
  const rijen = [rij('X', 9, { googleAds: kanaal(10, 5, 1) })];
  const verloop = sectieKanaalVerloop({ rijen, klant: 'X', jaar: 2026, maand: 10, huidig: { googleAds: kanaal(20, 6, 1) } });
  assert.ok(!/[-–—]/.test(verloop.join('\n')));
  const t = bouwTekst({ klant: 'X', jaar: 2026, maand: 10, context: '', actiepunten: [], verdieping: {}, opties: {}, verloop });
  assert.ok(t.indexOf('VERLOOP PER KANAAL') > t.indexOf('CONTEXT VAN DYLAN'));
  assert.ok(t.indexOf('VERLOOP PER KANAAL') < t.indexOf('ACTIEPUNTEN VAN VORIGE MAAND'));
});

test('maakPakket zet het verloop in het pakket en gebruikt het rapport voor eerdere maanden', async () => {
  const { maakPakket } = require('../src/services/pakket');
  const echteFetch = global.fetch;
  const sleutels = { N8N_API_KEY: process.env.N8N_API_KEY, OPENAI_API_KEY: process.env.OPENAI_API_KEY };
  process.env.N8N_API_KEY = 'test';
  delete process.env.OPENAI_API_KEY;
  const rijen = [rij('X', 9, { googleAds: kanaal(10, 5, 1) }), rij('X', 10, { googleAds: kanaal(20, 6, 1) })];
  global.fetch = async (url) => ({ ok: true, status: 200, text: async () => JSON.stringify(String(url).includes('/data-tables/') ? { data: rijen } : {}) });
  try {
    const r = await maakPakket({ klant: 'X', jaar: 2026, maand: 10, rapportCijfers: { googleAds: { conversies: 3 } }, verloopCijfers: { 9: { googleAds: { conversies: 2 } } } });
    assert.match(r.tekst, /september 2026: €10,00 kosten, 5 klikken, 2 conversies, €5,00 per conversie/);
    assert.match(r.tekst, /oktober 2026: €20,00 kosten, 6 klikken, 3 conversies/);
    assert.equal(r.rapportAanwezig, true);
  } finally {
    global.fetch = echteFetch;
    Object.entries(sleutels).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  }
});
