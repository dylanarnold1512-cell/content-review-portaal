const test = require('node:test');
const assert = require('node:assert');
const blogTekst = require('../src/services/blogTekst');

const config = { statusValues: { review: 'Ter review', approved: 'Goedgekeurd' } };

test('foto wisselen mag bij elke blog met concept die niet live is', () => {
  assert.equal(blogTekst.magFotoWijzigen({ wordpressPostId: '12', status: 'Ter review' }, config), true);
  assert.equal(blogTekst.magFotoWijzigen({ wordpressPostId: 'post-a', status: 'Goedgekeurd' }, config), true);
  assert.equal(blogTekst.magFotoWijzigen({ wordpressPostId: '12', status: 'Gepubliceerd' }, config), false);
  assert.equal(blogTekst.magFotoWijzigen({ wordpressPostId: '', status: 'Ter review' }, config), false);
});

test('alleen adressen van de stockdienst worden opgehaald', async () => {
  const nooit = () => { throw new Error('mag niet worden aangeroepen'); };
  for (const url of ['https://example.com/a.jpg', 'http://pixabay.com/get/a.jpg', 'https://pixabay.com.kwaad.nl/get/a.jpg', 'https://pixabay.com/get/../x?y=1']) {
    await assert.rejects(blogTekst.haalStock(url, nooit), { status: 400 });
  }
  const ok = async () => ({ ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => new ArrayBuffer(4) });
  assert.equal((await blogTekst.haalStock('https://pixabay.com/get/abc_1280.jpg', ok)).mime, 'image/jpeg');
});
