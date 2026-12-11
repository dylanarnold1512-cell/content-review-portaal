const test = require('node:test');
const assert = require('node:assert/strict');
const { uploadBijBlog } = require('../src/services/blogFotoUpload');

const foto = { dataBase64: 'A'.repeat(500), mime: 'image/webp', bestandsnaam: 'doloris.webp', breedte: 1600, hoogte: 900 };

test('foto gaat eerst naar de beeldbank en dan met de alt tekst van de beeldbank naar de blog', async () => {
  const gestuurd = [];
  const gezet = [];
  const uit = await uploadBijBlog('Hostel Roots', '15500', 'Doloris met je kind', foto, {
    stuurAfbeelding: async (k, inv) => { gestuurd.push(inv); return { status: 'geplaatst', alt: 'Moeder en kind bij Doloris', bestandsnaam: 'doloris-kind.webp' }; },
    fotoZet: async (k, id, inv) => { gezet.push({ k, id, inv }); return { url: 'https://x.nl/d.webp', alt: inv.alt }; }
  });
  assert.equal(uit.ok, true);
  assert.equal(uit.inBeeldbank, true);
  assert.equal(uit.url, 'https://x.nl/d.webp');
  assert.equal(gestuurd[0].hint, 'Foto bij de blog: Doloris met je kind');
  assert.equal(gezet[0].id, '15500');
  assert.equal(gezet[0].inv.alt, 'Moeder en kind bij Doloris');
  assert.equal(gezet[0].inv.bestandsnaam, 'doloris-kind.webp');
});

test('bij onzeker kiest het systeem de voorgestelde map', async () => {
  const mappen = [];
  await uploadBijBlog('Hostel Roots', '1', 'T', foto, {
    stuurAfbeelding: async (k, inv) => { mappen.push(inv.mapNaam || ''); return mappen.length === 1 ? { status: 'onzeker', voorstelMap: 'Activiteiten' } : { status: 'geplaatst', alt: 'a' }; },
    fotoZet: async () => ({ url: 'u' })
  });
  assert.deepEqual(mappen, ['', 'Activiteiten']);
});

test('valt de beeldbank uit, dan krijgt de blog de foto toch met de titel als alt tekst', async () => {
  let alt = '';
  const uit = await uploadBijBlog('Hostel Roots', '1', 'Kerst bij Roots', foto, {
    stuurAfbeelding: async () => { throw new Error('n8n down'); },
    fotoZet: async (k, id, inv) => { alt = inv.alt; return { url: 'u' }; }
  });
  assert.equal(uit.ok, true);
  assert.equal(uit.inBeeldbank, false);
  assert.equal(alt, 'Kerst bij Roots');
});

test('een verkeerd type of lege foto wordt geweigerd zonder iets te versturen', async () => {
  let geroepen = false;
  const deps = { stuurAfbeelding: async () => { geroepen = true; }, fotoZet: async () => { geroepen = true; } };
  const a = await uploadBijBlog('X', '1', 'T', { ...foto, mime: 'image/gif' }, deps);
  const b = await uploadBijBlog('X', '1', 'T', { ...foto, dataBase64: 'AA' }, deps);
  assert.equal(a.ok, false);
  assert.equal(b.status, 400);
  assert.equal(geroepen, false);
});
