const test = require('node:test');
const assert = require('node:assert');
const model = require('../public/google-ads-agent.js');
const service = require('../src/services/googleAdsAgent');

const punten = [
  { sleutel: 'a', klant: 'J. van Doorn', status: 'open', prioriteit: 'Hoog', soort: 'Producten', waar: 'Hendi', voorstel: 'x', waarom: 'y' },
  { sleutel: 'b', klant: 'J. van Doorn', status: 'open', prioriteit: 'Laag', soort: 'Feed', waar: 'Feed', voorstel: 'x', waarom: 'y' },
  { sleutel: 'c', klant: 'Andere', status: 'gedaan', prioriteit: 'Middel', soort: 'Budget', waar: 'Brand', voorstel: 'x', waarom: 'y' }
];

test('filter op klant en status', () => {
  assert.strictEqual(model.filterPunten(punten, { klant: 'J. van Doorn', status: 'open' }).length, 2);
  assert.strictEqual(model.filterPunten(punten, { status: 'gedaan' }).length, 1);
  assert.strictEqual(model.filterPunten(punten, { zoek: 'hendi' }).length, 1);
});

test('tegels tellen per klant', () => {
  const t = model.telTegels(punten, 'J. van Doorn');
  assert.deepStrictEqual(t, { open: 2, hoog: 1, middel: 0, laag: 1, gedaan: 0 });
});

test('sorteer zet open en hoog bovenaan', () => {
  const s = service.sorteer(punten.map(service.normaliseer));
  assert.strictEqual(s[0].sleutel, 'a');
  assert.strictEqual(s[2].sleutel, 'c');
});

test('afwijzen zonder reden wordt geweigerd', async () => {
  process.env.N8N_API_KEY = 'test';
  await assert.rejects(() => service.zetStatus('a', { status: 'afgewezen', afwijsreden: '' }), /reden/);
  await assert.rejects(() => service.zetStatus('a', { status: 'onzin' }), /status/);
});

test('notities per klant, lege teksten vallen weg', () => {
  const n = [
    { klant: 'J. van Doorn', soort: 'observaties', tekst: '1. iets', bijgewerkt: '2026-12-04' },
    { klant: 'J. van Doorn', soort: 'vragen', tekst: '  ', bijgewerkt: '2026-12-04' },
    { klant: 'Andere', soort: 'vragen', tekst: '1. vraag', bijgewerkt: '2026-12-04' }
  ];
  assert.strictEqual(model.notitiesVoor(n, 'J. van Doorn').length, 1);
  assert.strictEqual(model.notitiesVoor(n, '').length, 2);
});
