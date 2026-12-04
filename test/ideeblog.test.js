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
