const test = require('node:test');
const assert = require('node:assert');
const { bouwTekst, sectieSiteActies } = require('../src/services/pakket');

const google = {
  campagnes: [{ campagne: 'C', status: 'ENABLED', kosten: 100, klikken: 50, vertoningen: 1000, conversies: 0 }],
  zoektermen: [{ campagne: 'C', advertentiegroep: 'G', zoekterm: 'term a', zoekwoord: 'a', kosten: 20, klikken: 5, conversies: 0 }]
};

test('zonder gemeten conversies wordt niets toegerekend', () => {
  const meldingen = [];
  const t = bouwTekst({ klant: 'Data Talents', jaar: 2026, maand: 11, verdieping: { google }, rapportData: { googleAds: { conversies: 2 } }, meldingen });
  assert.match(t, /niet bekend bij welke campagne/);
  assert.doesNotMatch(t, /term a \(2 conversies/);
  assert.doesNotMatch(t, /Campagne zonder conversie/);
  assert.strictEqual(meldingen.length, 1);
});

test('GA4 acties per advertentiekanaal, alleen bij Talents en zonder zoekresultaten', () => {
  const nu = { channelEvents: [{ channel: 'Paid Social', eventName: 'submit_form', keyEvents: 11 }, { channel: 'Paid Search', eventName: 'view_search_results', keyEvents: 6 }], conversiedoelen: [{ eventName: 'submit_form', label: 'Formulier verzonden' }] };
  const t = sectieSiteActies('Data Talents', 2026, 11, nu, null).join('\n');
  assert.match(t, /Formulier verzonden: 11/);
  assert.doesNotMatch(t, /view_search_results/);
  assert.strictEqual(sectieSiteActies('K-tainer', 2026, 11, nu, null), null);
});

test('Talents krijgt de eigen opdracht en het eigen voorbeeld', () => {
  const { conceptSysteem } = require('../src/services/pakket');
  const basis = { jaar: 2026, maand: 11, verdieping: {} };
  assert.match(bouwTekst({ ...basis, klant: 'HR Talents' }), /HOUSE OF TALENTS/);
  assert.doesNotMatch(bouwTekst({ ...basis, klant: 'K-tainer' }), /HOUSE OF TALENTS/);
  assert.match(conceptSysteem('HR Talents'), /Verzonnen voorbeeld/);
  assert.doesNotMatch(conceptSysteem('K-tainer'), /Verzonnen voorbeeld/);
});
