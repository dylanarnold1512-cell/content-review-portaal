const test = require('node:test');
const assert = require('node:assert/strict');
const { bouwBestaand, controleerOnderwerpen } = require('../src/lp/onderwerpControle');

test('bouwBestaand neemt pagina\'s en blogs mee met soort en hoofdkeyword', () => {
  const l = bouwBestaand({
    paginas: [{ titel: 'Aannemer Haarlem', invoer: { dienstFocus: 'aannemer', plaatsnaam: 'Haarlem' } }],
    blogs: [{ label: 'Wat kost een dakkapel', url: 'https://x.nl/blog/dak' }]
  });
  assert.deepEqual(l.map((x) => x.soort), ['pagina', 'blog']);
  assert.equal(l[0].hoofdkeyword, 'aannemer Haarlem');
  assert.equal(l[1].url, 'https://x.nl/blog/dak');
});

test('controleerOnderwerpen geeft null bij een fout, zodat het plan niet blokkeert', async () => {
  const kapot = async () => { throw new Error('netwerk'); };
  assert.equal(await controleerOnderwerpen({ kandidaten: [{ titel: 'a', hoofdkeyword: 'a' }], bestaand: [], fetchFn: kapot }), null);
  const fout = async () => ({ ok: false });
  assert.equal(await controleerOnderwerpen({ kandidaten: [{ titel: 'a', hoofdkeyword: 'a' }], bestaand: [], fetchFn: fout }), null);
});

test('controleerOnderwerpen stuurt kandidaten en bestaand mee en geeft de resultaten terug', async () => {
  let body;
  const fetchFn = async (url, opt) => { body = JSON.parse(opt.body); return { ok: true, json: async () => ({ ok: true, resultaten: [{ index: 0, uitkomst: 'afvallen' }] }) }; };
  const r = await controleerOnderwerpen({ klantNaam: 'Hirs', kandidaten: [{ titel: 'a', hoofdkeyword: 'a' }], bestaand: [{ soort: 'blog', titel: 'b' }], fetchFn });
  assert.equal(body.client_name, 'Hirs');
  assert.equal(body.bestaand.length, 1);
  assert.equal(r[0].uitkomst, 'afvallen');
});
