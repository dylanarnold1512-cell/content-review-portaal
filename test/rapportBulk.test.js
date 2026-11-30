const test = require('node:test');
const assert = require('node:assert/strict');
const bulk = require('../src/services/rapportBulk');

const geenPauze = { pauze: 0, slaap: async () => {} };

test.beforeEach(() => bulk.resetVoorTest());

test('maakt Render eerst wakker en start daarna alle klanten op volgorde met hun eigen velden', async () => {
  const volgorde = [];
  const { klaar } = bulk.startBulk({ organisatieId: 'digital-impact', maand: 11, jaar: 2026, rijen: [{ klant: 'SPAWW', velden: { 'Bing Ads - Klikken': '10' } }, { klant: 'UNIT45', velden: {} }] }, {
    ...geenPauze,
    wakker: async () => { volgorde.push('wakker'); return true; },
    start: async (a) => { volgorde.push(`${a.klant}:${JSON.stringify(a.velden)}:${a.maand}-${a.jaar}`); }
  });
  await klaar;
  assert.deepEqual(volgorde, ['wakker', 'SPAWW:{"Bing Ads - Klikken":"10"}:11-2026', 'UNIT45:{}:11-2026']);
});

test('een fout bij een klant stopt de rest niet en komt in de uitkomst', async () => {
  const { job, klaar } = bulk.startBulk({ organisatieId: 'digital-impact', maand: 11, jaar: 2026, rijen: [{ klant: 'SPAWW' }, { klant: 'UNIT45' }] }, {
    ...geenPauze, wakker: async () => true,
    start: async (a) => { if (a.klant === 'SPAWW') throw new Error('Het veld staat niet meer in het n8n formulier.'); }
  });
  assert.equal(job.status, 'bezig');
  await klaar;
  const j = bulk.getJob(job.id);
  assert.equal(j.status, 'klaar met fouten');
  assert.equal(j.items[0].status, 'fout');
  assert.match(j.items[0].fout, /formulier/);
  assert.equal(j.items[1].status, 'gestart');
});

test('start niets als Render niet wakker wordt', async () => {
  let gestart = 0;
  const { job, klaar } = bulk.startBulk({ organisatieId: 'advertisr', maand: 11, jaar: 2026, rijen: [{ klant: 'Roots' }] }, { ...geenPauze, wakker: async () => false, start: async () => { gestart++; } });
  await klaar;
  const j = bulk.getJob(job.id);
  assert.equal(j.status, 'fout');
  assert.equal(gestart, 0);
  assert.equal(j.items[0].status, 'wacht');
  assert.match(j.fout, /Render/);
});

test('Excel rapportages hebben Render niet nodig', async () => {
  let wakkerGeroepen = false;
  const { klaar } = bulk.startBulk({ organisatieId: 'excel', maand: 11, jaar: 2026, rijen: [{ klant: 'Ciao Italia' }] }, { ...geenPauze, wakker: async () => { wakkerGeroepen = true; return true; }, start: async () => {} });
  await klaar;
  assert.equal(wakkerGeroepen, false);
});

test('tweede start tijdens een lopende start wordt geweigerd, daarna kan het weer', async () => {
  let laat;
  const wacht = new Promise((r) => { laat = r; });
  const { klaar } = bulk.startBulk({ organisatieId: 'excel', maand: 11, jaar: 2026, rijen: [{ klant: 'Ciao Italia' }] }, { ...geenPauze, start: () => wacht });
  assert.throws(() => bulk.startBulk({ organisatieId: 'excel', maand: 11, jaar: 2026, rijen: [{ klant: 'Maxims' }] }, geenPauze), /loopt al/);
  laat();
  await klaar;
  const tweede = bulk.startBulk({ organisatieId: 'excel', maand: 11, jaar: 2026, rijen: [{ klant: 'Maxims' }] }, { ...geenPauze, start: async () => {} });
  await tweede.klaar;
});

test('weigert onbekende klant, dubbele klant, lege lijst en onjuiste maand', () => {
  assert.throws(() => bulk.startBulk({ organisatieId: 'nep', maand: 11, jaar: 2026, rijen: [{ klant: 'x' }] }), /organisatie/);
  assert.throws(() => bulk.startBulk({ organisatieId: 'digital-impact', maand: 11, jaar: 2026, rijen: [{ klant: 'Roots' }] }), /Onbekende klant/);
  assert.throws(() => bulk.startBulk({ organisatieId: 'digital-impact', maand: 11, jaar: 2026, rijen: [{ klant: 'SPAWW' }, { klant: 'SPAWW' }] }), /dubbel/);
  assert.throws(() => bulk.startBulk({ organisatieId: 'digital-impact', maand: 11, jaar: 2026, rijen: [] }), /minstens een klant/);
  assert.throws(() => bulk.startBulk({ organisatieId: 'digital-impact', maand: 13, jaar: 2026, rijen: [{ klant: 'SPAWW' }] }), /maand/);
});

test('maakRenderWakker probeert opnieuw tot de service antwoordt', async () => {
  let n = 0;
  global.fetch = async () => { n++; if (n < 3) throw new Error('slaapt'); return { ok: true }; };
  assert.equal(await bulk.maakRenderWakker({ wacht: 0, slaap: async () => {} }), true);
  assert.equal(n, 3);
  global.fetch = async () => ({ ok: false, status: 503 });
  assert.equal(await bulk.maakRenderWakker({ pogingen: 2, wacht: 0, slaap: async () => {} }), false);
});
