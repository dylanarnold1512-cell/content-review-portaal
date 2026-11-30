const test = require('node:test');
const assert = require('node:assert/strict');
const { stelVoor, voorstel } = require('../src/services/actiepuntVoorstel');

const w = (onderdeel, actie, moment, velden = '', campagne = 'Zoeken') => ({ onderdeel, actie, moment, velden, campagne });

test('zoekwoordpunt met passende wijzigingen krijgt voorstel opgepakt met feiten', () => {
  const r = stelVoor([{ tekst: 'Zoektermen verder opschonen en uitsluiten' }], {
    wijzigingen: [w('CAMPAIGN_CRITERION', 'CREATE', '2026-11-03 10:00:00'), w('AD_GROUP_CRITERION', 'UPDATE', '2026-11-27 09:00:00'), w('CAMPAIGN_BUDGET', 'UPDATE', '2026-11-10 09:00:00')],
    beschikbaar: true, maand: 11
  });
  assert.equal(r[0].status, 'opgepakt');
  assert.equal(r[0].voorstel, true);
  assert.equal(r[0].toelichting, '2 wijzigingen op zoekwoorden en uitsluitingen in het account (3 tot 27 november).');
});

test('geen passende wijzigingen: geen status, wel een hint, nooit automatisch niet opgepakt', () => {
  const r = stelVoor([{ tekst: 'Budget verhogen' }], { wijzigingen: [w('AD_GROUP_AD', 'UPDATE', '2026-11-03 10:00:00')], beschikbaar: true, maand: 11 });
  assert.equal(r[0].status, '');
  assert.equal(r[0].voorstel, false);
  assert.match(r[0].hint, /Geen wijzigingen gevonden op budget/);
});

test('LinkedIn, Meta en Bing blijven nog te bevestigen', () => {
  const r = stelVoor([{ tekst: 'Nieuwe LinkedIn advertenties testen' }, { tekst: 'Meta doelgroep verbreden' }, { tekst: 'Bing budget verhogen' }], { wijzigingen: [w('AD_GROUP_AD', 'CREATE', '2026-11-03 10:00:00')], beschikbaar: true, maand: 11 });
  r.forEach((x) => { assert.equal(x.status, ''); assert.match(x.hint, /Nog te bevestigen/); });
  assert.match(r[0].hint, /LinkedIn Ads/);
  assert.match(r[1].hint, /Meta Ads/);
  assert.match(r[2].hint, /Bing Ads/);
});

test('punt met Google en ander kanaal wordt wel naar Google gekeken', () => {
  const r = stelVoor([{ tekst: 'Google Ads zoekwoorden uitbreiden en LinkedIn testen' }], { wijzigingen: [w('AD_GROUP_CRITERION', 'CREATE', '2026-11-05 10:00:00')], beschikbaar: true, maand: 11 });
  assert.equal(r[0].status, 'opgepakt');
});

test('wijzigingen niet meer beschikbaar of punt zonder categorie geeft alleen een hint', () => {
  const a = stelVoor([{ tekst: 'Zoektermen opschonen' }], { wijzigingen: [], beschikbaar: false, maand: 11 });
  assert.match(a[0].hint, /30 dagen/);
  const b = stelVoor([{ tekst: 'Overleg met de klant plannen' }], { wijzigingen: [w('CAMPAIGN', 'UPDATE', '2026-11-05 10:00:00')], beschikbaar: true, maand: 11 });
  assert.equal(b[0].status, '');
  assert.match(b[0].hint, /niet aan wijzigingen/);
});

test('campagnepunt telt alleen nieuwe, verwijderde of gepauzeerde campagnes, biedstrategie alleen op bodvelden', () => {
  const rijen = [w('CAMPAIGN', 'UPDATE', '2026-11-05 10:00:00', 'name'), w('CAMPAIGN', 'UPDATE', '2026-11-06 10:00:00', 'status'), w('CAMPAIGN', 'UPDATE', '2026-11-07 10:00:00', 'bidding_strategy_type')];
  const c = stelVoor([{ tekst: 'Nieuwe campagne live zetten' }], { wijzigingen: rijen, beschikbaar: true, maand: 11 });
  assert.match(c[0].toelichting, /^1 wijzigingen op campagnes/);
  const b = stelVoor([{ tekst: 'Biedstrategie aanpassen naar max conversies' }], { wijzigingen: rijen, beschikbaar: true, maand: 11 });
  assert.match(b[0].toelichting, /^1 wijzigingen op biedstrategie/);
});

test('voorstel haalt de data van de gekozen maand op en vangt een fout af', async () => {
  let gevraagd;
  const ok = await voorstel({ klant: 'SPAWW', jaar: 2026, maand: 11, punten: [{ tekst: 'Zoektermen uitsluiten' }] }, { haalVerdieping: async (a) => { gevraagd = a; return { google: { wijzigingenBeschikbaar: true, wijzigingen: [w('CAMPAIGN_CRITERION', 'CREATE', '2026-11-04 08:00:00')], wijzigingenOpgeslagen: [w('AD_GROUP_CRITERION', 'CREATE', '2026-11-02 08:00:00')] } }; } });
  assert.deepEqual(gevraagd, { klant: 'SPAWW', jaar: 2026, maand: 11 });
  assert.equal(ok.punten[0].status, 'opgepakt');
  assert.match(ok.punten[0].toelichting, /^2 wijzigingen/);
  const fout = await voorstel({ klant: 'SPAWW', jaar: 2026, maand: 11, punten: [{ tekst: 'Zoektermen uitsluiten' }] }, { haalVerdieping: async () => { throw new Error('stuk'); } });
  assert.equal(fout.punten[0].status, '');
  assert.match(fout.punten[0].hint, /mislukte \(stuk\)/);
  assert.deepEqual((await voorstel({ klant: 'x', jaar: 2026, maand: 11, punten: [] })).punten, []);
});
