const test = require('node:test');
const assert = require('node:assert');
const g = require('../src/services/feedbackGeheugen');

const DOC = 'Intro\n\nExtra schrijfregels (door jou goedgekeurd via de leerlus)\nRegel een.\nRegel twee.\n';
const D = '2026-12-07T12:00:00Z';

test('maakRegel zet datum, blogtitel en feedback letterlijk op een regel', () => {
  const r = g.maakRegel({ titel: 'Wat te doen "in" Tilburg', feedback: 'Sluit  persoonlijker\naf.', datum: D });
  assert.strictEqual(r, '7 december 2026, blog "Wat te doen in Tilburg": Sluit persoonlijker af.');
  assert.strictEqual(g.maakRegel({ titel: '', feedback: 'Kort.', datum: D }), '7 december 2026, een eerdere blog: Kort.');
  assert.strictEqual(g.maakRegel({ titel: 'x', feedback: '   ', datum: D }), '');
});

test('maakRegel kort een lange feedback in met drie puntjes', () => {
  const r = g.maakRegel({ titel: 't', feedback: 'a'.repeat(900), datum: D });
  assert.ok(r.endsWith('...'));
  assert.ok(r.length < 700);
});

test('voegPuntToe zet het blok onderaan en laat de rest van de tekst ongemoeid', () => {
  const punt = g.maakRegel({ titel: 'Blog 1', feedback: 'Meer toon.', datum: D });
  const nieuw = g.voegPuntToe(DOC, punt);
  assert.ok(nieuw.startsWith(DOC.trimEnd()));
  assert.ok(nieuw.includes(g.KOP));
  assert.ok(nieuw.includes(g.UITLEG));
  assert.deepStrictEqual(g.haalPunten(nieuw), [punt]);
});

test('nieuwste feedback staat bovenaan en er blijven er hooguit vijf', () => {
  let tekst = DOC;
  for (let i = 1; i <= 7; i += 1) {
    tekst = g.voegPuntToe(tekst, g.maakRegel({ titel: `Blog ${i}`, feedback: `Punt ${i}.`, datum: D }));
  }
  const punten = g.haalPunten(tekst);
  assert.strictEqual(punten.length, 5);
  assert.ok(punten[0].includes('Punt 7.'));
  assert.ok(punten[4].includes('Punt 3.'));
  assert.ok(!tekst.includes('Punt 2.'));
  assert.strictEqual(tekst.split(g.KOP).length, 2);
});

test('dezelfde feedback twee keer geeft geen dubbel punt, ook niet op een andere dag', () => {
  const een = g.voegPuntToe(DOC, g.maakRegel({ titel: 'Blog 1', feedback: 'Zelfde punt.', datum: D }));
  const twee = g.voegPuntToe(een, g.maakRegel({ titel: 'Blog 1', feedback: 'Zelfde punt.', datum: '2026-12-09T12:00:00Z' }));
  assert.strictEqual(twee, een);
});

test('tekst die later onder het blok wordt gezet blijft buiten het blok', () => {
  const met = g.voegPuntToe(DOC, g.maakRegel({ titel: 'Blog 1', feedback: 'Punt een.', datum: D }));
  const daarna = met + '\nNieuwe regel van de leerlus.\n';
  assert.deepStrictEqual(g.haalPunten(daarna).length, 1);
  const nog = g.voegPuntToe(daarna, g.maakRegel({ titel: 'Blog 2', feedback: 'Punt twee.', datum: D }));
  assert.ok(nog.includes('Nieuwe regel van de leerlus.'));
  assert.strictEqual(g.haalPunten(nog).length, 2);
});

test('zetBlok zet de bestaande punten terug in een nieuw opgebouwd document', () => {
  const punten = g.haalPunten(g.voegPuntToe(DOC, g.maakRegel({ titel: 'Blog 1', feedback: 'Bewaar mij.', datum: D })));
  const opnieuw = g.zetBlok('Nieuw document\n\nExtra regel.\n', punten);
  assert.ok(opnieuw.startsWith('Nieuw document'));
  assert.deepStrictEqual(g.haalPunten(opnieuw), punten);
  assert.strictEqual(g.zetBlok(opnieuw, []).includes(g.KOP), false);
});

test('onthoudFeedback maakt geen kennisdocument aan als er nog geen is', async () => {
  const kd = require('../src/services/kennisdocument');
  const origGet = kd.getKennisdocument;
  const origSave = kd.saveKennisdocument;
  let opgeslagen = null;
  kd.getKennisdocument = async () => ({ tekst: '', bron: '' });
  kd.saveKennisdocument = async (...a) => { opgeslagen = a; };
  try {
    const r = await g.onthoudFeedback('Klant', { titel: 't', feedback: 'f', datum: D });
    assert.strictEqual(r.opgeslagen, false);
    assert.strictEqual(opgeslagen, null);
  } finally { kd.getKennisdocument = origGet; kd.saveKennisdocument = origSave; }
});

test('onthoudFeedback bewaart het punt met de bestaande bron', async () => {
  const kd = require('../src/services/kennisdocument');
  const origGet = kd.getKennisdocument;
  const origSave = kd.saveKennisdocument;
  let opgeslagen = null;
  kd.getKennisdocument = async () => ({ tekst: DOC, bron: 'Merkprofiel (bevestigd door klant)' });
  kd.saveKennisdocument = async (...a) => { opgeslagen = a; };
  try {
    const r = await g.onthoudFeedback('Klant', { titel: 'Blog 1', feedback: 'Meer toon.', datum: D });
    assert.strictEqual(r.opgeslagen, true);
    assert.strictEqual(opgeslagen[0], 'Klant');
    assert.ok(opgeslagen[1].startsWith(DOC.trimEnd()));
    assert.strictEqual(opgeslagen[2], 'Merkprofiel (bevestigd door klant)');
  } finally { kd.getKennisdocument = origGet; kd.saveKennisdocument = origSave; }
});
