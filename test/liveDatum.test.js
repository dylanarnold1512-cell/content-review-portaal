const test = require('node:test');
const assert = require('node:assert/strict');
const { vulAlle } = require('../src/lp/liveDatum');

test('vult alleen lege livedatums met de datum uit WordPress', async () => {
  const gezet = [];
  const notion = {
    listPages: async () => [
      { id: 'a', wpPaginaId: 1, liveDatum: '' },
      { id: 'b', wpPaginaId: 2, liveDatum: '2026-10-01' },
      { id: 'c', wpPaginaId: 3, liveDatum: '' },
      { id: 'd', wpPaginaId: null, liveDatum: '' }
    ],
    setLiveDatum: async (id, datum) => gezet.push([id, datum])
  };
  const wordpress = { haalLiveDatums: async ({ ids }) => { assert.deepEqual(ids, [1, 3]); return { 1: '2026-10-23' }; } };
  const n = await vulAlle({ notion, wordpress, clients: { klant: { profile: {} } } });
  assert.equal(n, 1);
  assert.deepEqual(gezet, [['a', '2026-10-23']]);
});

test('een fout bij een klant stopt de andere niet', async () => {
  const notion = { listPages: async ({ klant }) => [{ id: klant, wpPaginaId: 1, liveDatum: '' }], setLiveDatum: async () => {} };
  const wordpress = { haalLiveDatums: async ({ profile }) => { if (profile.stuk) throw new Error('weg'); return { 1: '2026-11-11' }; } };
  const n = await vulAlle({ notion, wordpress, clients: { a: { profile: { stuk: true } }, b: { profile: {} } } });
  assert.equal(n, 1);
});
