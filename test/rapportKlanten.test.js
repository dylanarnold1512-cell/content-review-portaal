const test = require('node:test');
const assert = require('node:assert/strict');
const klanten = require('../src/services/rapportKlanten');
const { ORGANISATIES } = require('../src/config/rapportStart');
const bulk = require('../src/services/rapportBulk');

function nepN8n({ rijen, formulieren, tabelFout }) {
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/data-tables/')) {
      if (tabelFout) return { ok: false, status: 500, text: async () => 'stuk' };
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: rijen }) };
    }
    const m = /\/workflows\/([^/?]+)/.exec(u);
    if (m) {
      const opties = (formulieren || {})[m[1]];
      const org = ORGANISATIES.find((o) => o.workflowId === m[1]);
      const nodes = opties ? [{ type: 'n8n-nodes-base.formTrigger', parameters: { formFields: { values: [{ fieldLabel: org.klantLabel, fieldOptions: { values: opties.map((o) => ({ option: o })) } }] } } }] : [];
      return { ok: true, status: 200, text: async () => JSON.stringify({ nodes }) };
    }
    return { ok: true, status: 200, text: async () => '{}' };
  };
}

test.beforeEach(() => { process.env.N8N_API_KEY = 'x'; bulk.resetVoorTest(); });

test('klantenlijst komt uit de tabel, op volgorde en zonder inactieve klanten', async () => {
  nepN8n({ rijen: [
    { organisatie: 'digital-impact', klant: 'UNIT45', volgorde: 2, actief: true },
    { organisatie: 'digital-impact', klant: 'SPAWW', volgorde: 1, actief: true },
    { organisatie: 'digital-impact', klant: 'Bonnewits', volgorde: 3, actief: false }
  ] });
  const r = await klanten.klantenPerOrganisatie();
  assert.equal(r.bron, 'tabel');
  assert.deepEqual(r.klanten['digital-impact'], ['SPAWW', 'UNIT45']);
  // organisatie zonder rijen valt terug op de config
  assert.deepEqual(r.klanten.advertisr, ORGANISATIES.find((o) => o.id === 'advertisr').klanten);
});

test('lege of onbereikbare tabel valt terug op de config', async () => {
  nepN8n({ rijen: [] });
  assert.equal((await klanten.klantenPerOrganisatie()).bron, 'config');
  nepN8n({ tabelFout: true });
  const r = await klanten.klantenPerOrganisatie();
  assert.equal(r.bron, 'config');
  assert.deepEqual(r.klanten.excel, ORGANISATIES.find((o) => o.id === 'excel').klanten);
});

test('controle meldt verschillen tussen klantenlijst en n8n formulier', async () => {
  const di = ORGANISATIES.find((o) => o.id === 'digital-impact');
  nepN8n({ rijen: [], formulieren: { [di.workflowId]: ['SPAWW', 'Nieuwe klant'] } });
  const meldingen = await klanten.controle({ 'digital-impact': ['SPAWW', 'UNIT45'] });
  const tekst = meldingen.join('\n');
  assert.match(tekst, /Digital Impact: UNIT45 staat in de klantenlijst maar niet in het n8n formulier/);
  assert.match(tekst, /Digital Impact: Nieuwe klant staat in het n8n formulier maar niet in de klantenlijst/);
});

test('bulk start accepteert een klant uit de tabel die niet in de config staat en weigert andere', async () => {
  const gestart = [];
  const { klaar } = bulk.startBulk({ organisatieId: 'digital-impact', maand: 11, jaar: 2026, rijen: [{ klant: 'Nieuwe klant' }], toegestaneKlanten: ['SPAWW', 'Nieuwe klant'] }, { pauze: 0, slaap: async () => {}, wakker: async () => true, start: async (a) => { gestart.push([a.klant, a.toegestaneKlanten]); } });
  await klaar;
  assert.deepEqual(gestart[0], ['Nieuwe klant', ['Nieuwe klant']]);
  assert.throws(() => bulk.startBulk({ organisatieId: 'digital-impact', maand: 11, jaar: 2026, rijen: [{ klant: 'Onbekend' }], toegestaneKlanten: ['SPAWW'] }), /Onbekende klant/);
});
