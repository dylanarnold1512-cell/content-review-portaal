const test = require('node:test');
const assert = require('node:assert');
const b = require('../src/services/blogTekst');

const config = { statusValues: { review: 'Ter review', approved: 'Goedgekeurd' } };

test('magTekstAanpassen: alleen eigen ideeblog met WordPress concept en nog niet live', () => {
  assert.strictEqual(b.magTekstAanpassen({ vanKlant: true, wordpressPostId: '1', status: 'Ter review' }, config), true);
  assert.strictEqual(b.magTekstAanpassen({ vanKlant: true, wordpressPostId: '1', status: 'Goedgekeurd' }, config), true);
  assert.strictEqual(b.magTekstAanpassen({ vanKlant: true, wordpressPostId: '1', status: 'Gepubliceerd' }, config), false);
  assert.strictEqual(b.magTekstAanpassen({ vanKlant: false, wordpressPostId: '1', status: 'Ter review' }, config), false);
  assert.strictEqual(b.magTekstAanpassen({ vanKlant: true, wordpressPostId: '', status: 'Ter review' }, config), false);
  assert.strictEqual(b.magTekstAanpassen(null, config), false);
});

test('htmlNaarBlokken: koppen, lijsten, links en vet blijven behouden', () => {
  const blokken = b.htmlNaarBlokken('<h2>Kop</h2><p>Tekst met <a href="https://x.nl/a">link</a> en <strong>vet</strong>.</p><ul><li>een</li><li>twee</li></ul><h4>Klein</h4>');
  assert.deepStrictEqual(blokken.map((x) => x.type), ['heading_2', 'paragraph', 'bulleted_list_item', 'bulleted_list_item', 'paragraph']);
  const rt = blokken[1].paragraph.rich_text;
  assert.ok(rt.some((r) => r.text.link && r.text.link.url === 'https://x.nl/a'));
  assert.ok(rt.some((r) => r.annotations && r.annotations.bold && r.text.content === 'vet'));
  assert.strictEqual(blokken[4].paragraph.rich_text[0].annotations.bold, true);
});

test('richText: lange tekst wordt gesplitst onder de Notion limiet', () => {
  const rt = b.richText('a'.repeat(4000));
  assert.ok(rt.length >= 3);
  assert.ok(rt.every((r) => r.text.content.length <= 1900));
});

test('opslaan: geeft de foutmelding van n8n door', async () => {
  process.env.N8N_PORTAAL_GEHEIM = 'x';
  const fetchFn = async () => ({ ok: false, status: 400, json: async () => ({ ok: false, fout: 'De tekst is te kort voor een blog.' }) });
  await assert.rejects(() => b.opslaan('Hostel Roots', '1', 'Een titel hier', '<p>x</p>', fetchFn), /te kort/);
});

test('ophalen: stuurt het geheim mee en geeft titel en html terug', async () => {
  process.env.N8N_PORTAAL_GEHEIM = 'geheim1';
  let kop;
  const fetchFn = async (url, o) => { kop = o.headers['x-portaal-geheim']; return { ok: true, status: 200, json: async () => ({ ok: true, titel: 'T', html: '<p>h</p>' }) }; };
  const uit = await b.ophalen('Hostel Roots', '5', fetchFn);
  assert.strictEqual(kop, 'geheim1');
  assert.strictEqual(uit.titel, 'T');
});

test('foto en fotoZet: sturen de juiste actie naar n8n', async () => {
  process.env.N8N_PORTAAL_GEHEIM = 'g';
  const acties = [];
  const fetchFn = async (url, o) => { acties.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ ok: true, url: 'https://x.nl/f.jpg', alt: 'a' }) }; };
  const f = await b.foto('Hostel Roots', '7', fetchFn);
  assert.strictEqual(f.url, 'https://x.nl/f.jpg');
  await b.fotoZet('Hostel Roots', '7', { dataBase64: 'QUJD', mime: 'image/jpeg', bestandsnaam: 'a.jpg', alt: 'a' }, fetchFn);
  assert.deepStrictEqual(acties.map((x) => x.actie), ['foto', 'fotoZet']);
  assert.strictEqual(acties[1].mime, 'image/jpeg');
});
