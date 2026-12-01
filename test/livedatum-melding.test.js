const test = require('node:test');
const assert = require('node:assert');
const sc = require('../src/services/systeemcheck');
const ld = require('../src/lp/liveDatum');

test('meldVerbetering: een Telegram en een logboekrij, gemeld gezet', async () => {
  const berichten = []; let rijen = [];
  const prev = process.env.N8N_API_KEY; process.env.N8N_API_KEY = 'test';
  try {
    const gelukt = await sc.meldVerbetering({ soort: 'livedatum', tekst: 'Van 3 live pagina\'s is de ontbrekende livedatum ingevuld' }, {
      nu: Date.parse('2026-12-01T12:00:00Z'),
      stuurTelegram: async (t) => { berichten.push(t); return true; },
      fetch: async (url, opt) => { rijen = JSON.parse(opt.body).data; return { ok: true }; }
    });
    assert.strictEqual(gelukt, true);
    assert.match(berichten[0], /^Verbeterd door het systeem: Van 3 live pagina/);
    assert.strictEqual(rijen[0].soort, 'verbeterd');
    assert.strictEqual(rijen[0].status, 'gelukt');
    assert.ok(rijen[0].gemeld);
  } finally { if (prev === undefined) delete process.env.N8N_API_KEY; else process.env.N8N_API_KEY = prev; }
});

test('vulEnMeld: alleen melden als er echt iets is ingevuld', async () => {
  const meldingen = [];
  const leeg = await ld.vulEnMeld({ clients: {}, meldVerbetering: async (m) => meldingen.push(m) });
  assert.strictEqual(leeg, 0);
  assert.strictEqual(meldingen.length, 0);
  const klant = { profile: {} };
  const deps = {
    clients: { a: klant },
    notion: { listPages: async () => [{ id: 'p1', wpPaginaId: 5 }, { id: 'p2', wpPaginaId: 6 }], setLiveDatum: async () => {} },
    wordpress: { haalLiveDatums: async () => ({ 5: '2026-11-01', 6: '2026-11-02' }) },
    meldVerbetering: async (m) => meldingen.push(m)
  };
  assert.strictEqual(await ld.vulEnMeld(deps), 2);
  assert.strictEqual(meldingen.length, 1);
  assert.match(meldingen[0].tekst, /2 live pagina/);
});
