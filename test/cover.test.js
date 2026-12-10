const test = require('node:test');
const assert = require('node:assert');
const { maakPng, maakSvg, SYMBOLEN } = require('../src/services/cover');

test('elke combinatie van type en symbool geeft een PNG van 1600x900', () => {
  for (const type of ['donker', 'licht']) {
    for (const symbool of SYMBOLEN) {
      const png = maakPng({ type, symbool, seed: 'test' });
      assert.strictEqual(png.readUInt32BE(16), 1600);
      assert.strictEqual(png.readUInt32BE(20), 900);
    }
  }
});

test('onbekend symbool valt terug op adres en de cover bevat geen tekst', () => {
  const svg = maakSvg({ type: 'donker', symbool: 'bestaatniet' });
  assert.ok(!/<text/i.test(svg));
  assert.ok(maakPng({ type: 'licht', symbool: 'bestaatniet' }).length > 1000);
});
