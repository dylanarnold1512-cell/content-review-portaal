const test = require('node:test');
const assert = require('node:assert');
const { controleerIdee, tegoed, dagenOverzicht } = require('../src/services/ideeRegels');

const FEITEN = 'De kerstbomenverkoop start morgen en loopt tot en met zondag 13 december. Op zaterdag 12 december is er een kerstborrel tussen de bomen met een vuurtje, een hapje en een drankje.';
const NU = '2026-12-04T10:00:00Z'; // vrijdag

function idee(extra) {
  return Object.assign({ titel: 'Kerstbomenverkoop bij Roots', hoofdkeyword: 'kerstbomen kopen tilburg', feiten: FEITEN, gewenstDatum: '2026-12-12' }, extra || {});
}

function codes(res) {
  return res.blokkades.map((b) => b.code);
}

test('een goed idee op een vrije dag mag door', () => {
  const res = controleerIdee({ nu: NU, idee: idee(), items: [] });
  assert.strictEqual(res.ok, true);
  assert.deepStrictEqual(res.blokkades, []);
});

test('zonder feiten geen blog', () => {
  const res = controleerIdee({ nu: NU, idee: idee({ feiten: 'Kerstbomen verkopen.' }), items: [] });
  assert.ok(codes(res).includes('te_weinig_feiten'));
  assert.strictEqual(res.ok, false);
});

test('onderwerp en datum zijn verplicht', () => {
  const res = controleerIdee({ nu: NU, idee: idee({ titel: ' ', gewenstDatum: '' }), items: [] });
  assert.ok(codes(res).includes('onderwerp_leeg'));
  assert.ok(codes(res).includes('datum_ontbreekt'));
});

test('een datum in het verleden kan niet', () => {
  const res = controleerIdee({ nu: NU, idee: idee({ gewenstDatum: '2026-12-01' }), items: [] });
  assert.ok(codes(res).includes('datum_verleden'));
});

test('tegoed: een ideeblog per week, volgende week weer ruimte', () => {
  const items = [{ id: 'a', titel: 'Oud idee', status: 'Gepubliceerd', vanKlant: true, gemaaktOp: '2026-12-01T09:00:00Z', publicatiedatum: '2026-11-20', mainKeyword: 'iets anders' }];
  const dezeWeek = controleerIdee({ nu: NU, idee: idee(), items });
  assert.ok(codes(dezeWeek).includes('tegoed_op'));
  const volgendeWeek = controleerIdee({ nu: '2026-12-07T08:00:00Z', idee: idee({ gewenstDatum: '2026-12-14' }), items });
  assert.ok(!codes(volgendeWeek).includes('tegoed_op'));
});

test('een mislukt ideeblog (Fout) telt niet mee voor het tegoed', () => {
  const items = [{ id: 'a', titel: 'Mislukt', status: 'Fout', vanKlant: true, gemaaktOp: '2026-12-02T09:00:00Z', publicatiedatum: '' , mainKeyword: 'x'}];
  assert.ok(!codes(controleerIdee({ nu: NU, idee: idee(), items })).includes('tegoed_op'));
});

test('maximaal een ideeblog tegelijk open', () => {
  const items = [{ id: 'a', titel: 'Wacht op review', status: 'Ter review', vanKlant: true, gemaaktOp: '2026-11-20T09:00:00Z', publicatiedatum: '2026-11-24', mainKeyword: 'iets' }];
  const res = controleerIdee({ nu: NU, idee: idee(), items });
  assert.ok(codes(res).includes('nog_open'));
});

test('zelfde dag en te dichtbij geven een voorstel voor de eerstvolgende vrije dag', () => {
  const items = [{ id: 'b', titel: 'Geplande blog', status: 'Gepland', vanKlant: false, gemaaktOp: '2026-11-01T09:00:00Z', publicatiedatum: '2026-12-12', mainKeyword: 'wat te doen' }];
  const zelfde = controleerIdee({ nu: NU, idee: idee(), items });
  assert.ok(codes(zelfde).includes('zelfde_dag'));
  assert.strictEqual(zelfde.voorstelDatum, '2026-12-15');
  const dichtbij = controleerIdee({ nu: NU, idee: idee({ gewenstDatum: '2026-12-13' }), items });
  assert.ok(codes(dichtbij).includes('te_dichtbij'));
  const ver = controleerIdee({ nu: NU, idee: idee({ gewenstDatum: '2026-12-15' }), items });
  assert.ok(!codes(ver).includes('te_dichtbij'));
});

test('weekplafond: een volle week is geblokkeerd', () => {
  const items = [
    { id: 'b', titel: 'Een', status: 'Gepland', publicatiedatum: '2026-12-08', mainKeyword: 'een' },
    { id: 'c', titel: 'Twee', status: 'Gepland', publicatiedatum: '2026-12-11', mainKeyword: 'twee' }
  ];
  // 8 en 11 december staan in dezelfde week als 9 en 10, maar 9 en 10 liggen te dichtbij: kies een dag met genoeg afstand
  const res = controleerIdee({ nu: NU, idee: idee({ gewenstDatum: '2026-12-14' }), items });
  assert.ok(!codes(res).includes('week_vol'));
  const volleWeek = controleerIdee({ nu: NU, idee: idee({ gewenstDatum: '2026-12-13' }), items, instellingen: { minAfstandDagen: 0 } });
  assert.ok(codes(volleWeek).includes('week_vol'));
});

test('afgewezen blogs en kale ideeen bezetten geen dag', () => {
  const items = [
    { id: 'b', titel: 'Afgewezen', status: 'Afgewezen', publicatiedatum: '2026-12-12', mainKeyword: 'a' },
    { id: 'c', titel: 'Kaal idee', status: 'Idee', publicatiedatum: '2026-12-12', mainKeyword: 'b' }
  ];
  assert.strictEqual(controleerIdee({ nu: NU, idee: idee(), items }).ok, true);
});

test('kannibalisatie: zelfde hoofdzoekwoord blokkeert, sterke overlap waarschuwt', () => {
  const zelfde = controleerIdee({
    nu: NU,
    idee: idee(),
    items: [{ id: 'z', titel: 'Kerstbomen kopen in Tilburg', status: 'Gepubliceerd', publicatiedatum: '2026-10-01', mainKeyword: 'tilburg kerstbomen kopen' }]
  });
  assert.ok(codes(zelfde).includes('zelfde_onderwerp'));
  const deels = controleerIdee({
    nu: NU,
    idee: idee(),
    items: [{ id: 'd', titel: 'Kerstbomen kopen Tilburg nieuwe teams', status: 'Gepland', publicatiedatum: '2026-12-30', mainKeyword: 'kerstbomen kopen tilburg centrum' }]
  });
  assert.strictEqual(deels.ok, true);
  assert.strictEqual(deels.waarschuwingen[0].code, 'lijkt_op_bestaand');
});

test('instellingen per klant: ruimer tegoed en andere afstand', () => {
  const items = [
    { id: 'a', titel: 'Een', status: 'Gepubliceerd', vanKlant: true, gemaaktOp: '2026-12-01T09:00:00Z', publicatiedatum: '2026-11-20', mainKeyword: 'aa' },
    { id: 'b', titel: 'Twee', status: 'Gepland', publicatiedatum: '2026-12-10', mainKeyword: 'bb' }
  ];
  const res = controleerIdee({ nu: NU, idee: idee(), items, instellingen: { ideeenPerWeek: 2, minAfstandDagen: 1 } });
  assert.ok(!codes(res).includes('tegoed_op'));
  assert.ok(!codes(res).includes('te_dichtbij'));
});

test('dagenOverzicht markeert bezette dagen voor de agenda', () => {
  const dagen = dagenOverzicht({
    nu: NU,
    aantalDagen: 14,
    items: [{ id: 'b', titel: 'Geplande blog', status: 'Gepland', publicatiedatum: '2026-12-08', mainKeyword: 'a' }]
  });
  assert.strictEqual(dagen.length, 14);
  const per = Object.fromEntries(dagen.map((d) => [d.datum, d]));
  assert.strictEqual(per['2026-12-08'].reden, 'zelfde_dag');
  assert.strictEqual(per['2026-12-10'].reden, 'te_dichtbij');
  assert.strictEqual(per['2026-12-12'].vrij, true);
});

test('tegoed: vrij, op of eerst een open blog beoordelen', () => {
  const vrij = tegoed({ nu: NU, items: [], instellingen: { ideeenPerWeek: 1 } });
  assert.strictEqual(vrij.magNu, true);
  assert.strictEqual(vrij.over, 1);
  const gebruikt = tegoed({ nu: NU, items: [{ id: 'a', titel: 'Een', status: 'Gepubliceerd', vanKlant: true, gemaaktOp: '2026-12-02T09:00:00Z' }], instellingen: { ideeenPerWeek: 1 } });
  assert.strictEqual(gebruikt.magNu, false);
  assert.strictEqual(gebruikt.reden, 'tegoed_op');
  assert.strictEqual(gebruikt.volgendeWeek, '2026-12-07');
  const open = tegoed({ nu: NU, items: [{ id: 'b', titel: 'Open blog', status: 'Ter review', vanKlant: true, gemaaktOp: '2026-11-20T09:00:00Z' }], instellingen: { ideeenPerWeek: 1 } });
  assert.strictEqual(open.reden, 'nog_open');
  assert.strictEqual(open.openTitel, 'Open blog');
  const fout = tegoed({ nu: NU, items: [{ id: 'c', titel: 'Fout', status: 'Fout', vanKlant: true, gemaaktOp: '2026-12-02T09:00:00Z' }], instellingen: { ideeenPerWeek: 1 } });
  assert.strictEqual(fout.magNu, true);
});
