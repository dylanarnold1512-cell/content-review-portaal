const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const bron = fs.readFileSync(path.join(__dirname, '../src/services/notion.js'), 'utf8');
const langeTekst = new Function(`${bron.match(/function langeTekst[\s\S]*?\n}\n/)[0]}; return langeTekst;`)();

test('lange feedback bij afwijzen blijft volledig bewaard', () => {
  const feedback = 'Punt van de klant. '.repeat(500);
  const stukken = langeTekst(feedback);
  assert.ok(stukken.every((s) => s.text.content.length <= 2000));
  assert.strictEqual(stukken.map((s) => s.text.content).join(''), feedback);
});

test('te lange feedback geeft een melding in plaats van stil afkappen', () => {
  assert.throws(() => langeTekst('x'.repeat(190001)), /te lang/);
});
