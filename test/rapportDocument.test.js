const test = require('node:test');
const assert = require('node:assert');
const { rapportHtml, bestandsnaam } = require('../src/services/rapportDocument');
const model = require('../public/google-ads-agent.js');
const service = require('../src/services/googleAdsAgent');

const maat = (kosten, omzet, conv, winstBedrag) => ({ kosten, omzet, conv, klikken: 1000, roas: Math.round(omzet / kosten * 100) / 100, cpc: 0.5, ctr: 2, cvr: 2.1, orderwaarde: 100, winst: winstBedrag });
const rapport = {
  klant: 'J. van Doorn', week_tot: '2026-12-13', gemaakt: '2026-12-15T07:50:00.000Z',
  cijfers: {
    omslagpunt_roas: 3.46, marge_pct: 35,
    periode: { laatste_vier_weken: { van: '2026-11-16', tot: '2026-12-13' } },
    weken: [{ van: '2026-11-17', tot: '2026-11-23' }],
    account: { weken: [maat(533, 845, 10, -289)], vier: maat(2041, 6201, 90, -247), vorige_vier: maat(2000, 4000, 60, -700) },
    campagnes: [{ naam: 'V&B <test>', genoeg_data: true, vier: maat(500, 2400, 40, 312), vorige_vier: maat(500, 2000, 30, 100) }, { naam: 'Klein', genoeg_data: false, vier: maat(50, 100, 3, -20), vorige_vier: maat(50, 100, 3, -20) }],
    wijzigingen: [{ datum: '2026-12-08', campagne: 'HENDI', soort: 'budget', door: 'dylan', dagen_na: 5, te_vroeg: true, andere_wijzigingen_binnen_7_dagen: 0, voor_14_dagen: { kosten_per_dag: 5, roas: 1.7 }, na_dagen: { kosten_per_dag: 14, roas: 2 } }],
    signalen: [{ waar: 'account', maat: 'cpc', laatste_week: 0.46, gemiddelde_3_weken_ervoor: 0.6, verschil_pct: -23 }],
    merken: { verlies: [{ merk: 'Rest | onis libbey', kosten: 337, omzet: 569, roas: 1.69, winst: -172 }], winst: [] }
  },
  tekst: { titel: 'J. van Doorn week 50', conclusie: 'Het account maakt over vier weken verlies.', bevindingen: [{ kop: 'CPC daalt', tekst: 'Meer klikken.' }], effect_wijzigingen: [{ wijziging: '8 dec HENDI', effect: 'Te vroeg.', zekerheid: 'Laag' }], ideeen: [], doe_nu: [{ opdracht: 'Sluit Onis Libbey uit.', let_op: 'Meet op 28 december.' }], niet_aanraken: [{ wat: 'V&B', waarom: 'ROAS 4,83' }], vragen: [] },
  controle: { getallen_niet_in_cijfers: ['999'] }
};

test('rapport wordt een volledig document met de belangrijkste delen', () => {
  const html = rapportHtml(rapport, { downloadUrl: '/x' });
  assert.match(html, /^<!DOCTYPE html>/);
  for (const w of ['J. van Doorn week 50', 'Het account maakt over vier weken verlies', 'Per campagne', 'Doe nu', 'Niet aanraken', 'Effect van wijzigingen', 'Verloop per week']) assert.ok(html.includes(w), w);
  assert.ok(html.includes('verlies €247'));
  assert.ok(html.includes('winst €312'));
  assert.ok(html.includes('te weinig data'));
  assert.ok(html.includes('te vroeg (5 van 14 dagen)'));
  assert.ok(html.includes('Controleer deze getallen'));
});

test('tekst wordt geescaped', () => {
  const html = rapportHtml(rapport);
  assert.ok(html.includes('V&amp;B &lt;test&gt;'));
  assert.ok(!html.includes('<test>'));
});

test('download heeft geen knoppen en een nette bestandsnaam', () => {
  assert.ok(!rapportHtml(rapport, { download: true }).includes('class="acties"'));
  assert.ok(rapportHtml(rapport, { downloadUrl: '/x' }).includes('window.print()'));
  assert.strictEqual(bestandsnaam(rapport), 'google_ads_rapport_j_van_doorn_20261213.html');
});

test('een leeg rapport geeft geen fout', () => {
  assert.ok(rapportHtml({}).includes('<html'));
});

test('rapportenVoor filtert op klant en zet de nieuwste week bovenaan', () => {
  const l = [{ klant: 'A', weekTot: '2026-12-06' }, { klant: 'A', weekTot: '2026-12-13' }, { klant: 'B', weekTot: '2026-12-13' }];
  assert.deepStrictEqual(model.rapportenVoor(l, 'A').map((r) => r.weekTot), ['2026-12-13', '2026-12-06']);
  assert.strictEqual(model.rapportenVoor(l, '').length, 3);
});

test('lijstrij bevat een korte samenvatting en niet de hele inhoud', () => {
  const r = service.rapportRij({ sleutel: 's', klant: 'k', week_tot: 'w', gemaakt: 'g', titel: 't', inhoud: JSON.stringify(rapport) });
  assert.deepStrictEqual(Object.keys(r).sort(), ['gemaakt', 'klant', 'kort', 'sleutel', 'titel', 'weekTot']);
  assert.strictEqual(r.kort.conclusie, 'Het account maakt over vier weken verlies.');
  assert.strictEqual(r.kort.account.winst, -247);
  assert.strictEqual(r.kort.campagnes.length, 2);
  assert.strictEqual(r.kort.campagnes[1].genoegData, false);
  assert.strictEqual(r.kort.doeNu[0].opdracht, 'Sluit Onis Libbey uit.');
  assert.strictEqual(r.kort.letOp, 1);
});

test('een kapotte inhoud geeft geen fout in de lijst', () => {
  assert.strictEqual(service.rapportRij({ sleutel: 's', inhoud: 'geen json' }).kort, null);
});
