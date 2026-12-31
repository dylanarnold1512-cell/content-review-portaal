const test = require('node:test');
const assert = require('node:assert');
const { geefVrij } = require('../src/services/blogVrijgeven');
const blogTekst = require('../src/services/blogTekst');

const config = { statusValues: { review: 'Ter review', approved: 'Goedgekeurd' } };
const item = { id: 'p1', titel: 'Titel', status: 'Fout', wordpressPostId: '12', opmerkingenKlant: 'QA niet gehaald: geen foto' };
const inv = (extra = {}) => ({ clientId: 'klant', item, config, reviewAan: true, ...extra });

function deps(extra = {}) {
  const log = { statussen: [], mails: [] };
  return { log, d: {
    haalFoto: async () => ({ url: 'https://x/foto.jpg' }),
    haalKlantRij: async () => ({ client_name: 'Klant', portaal_slug: 'klant', notification_email: 'test@example.com' }),
    zetStatus: async (s, o) => log.statussen.push([s, o]),
    fetchFn: async (url, opt) => { log.mails.push(JSON.parse(opt.body)); return { ok: true }; },
    ...extra
  } };
}

test('vrijgeven zet de blog op Ter review en vraagt de gewone mail aan', async () => {
  const { log, d } = deps();
  assert.deepEqual(await geefVrij(inv(), d), { ok: true, naar: 'test@example.com' });
  assert.deepEqual(log.statussen, [['Ter review', '']]);
  assert.equal(log.mails[0].type, 'nieuw');
  assert.equal(log.mails[0].pageId, 'p1');
});

test('zonder foto, zonder adres, zonder review of bij een andere status gebeurt er niets', async () => {
  for (const [i, e] of [
    [inv(), { haalFoto: async () => ({ url: '' }) }],
    [inv(), { haalKlantRij: async () => ({ notification_email: '' }) }],
    [inv({ reviewAan: false }), {}],
    [inv({ item: { ...item, status: 'Ter review' } }), {}],
    [inv({ item: { ...item, wordpressPostId: '' } }), {}]
  ]) {
    const { log, d } = deps(e);
    await assert.rejects(geefVrij(i, d));
    assert.deepEqual(log, { statussen: [], mails: [] });
  }
});

test('geweigerde mail zet de blog terug op Fout, een onzekere niet', async () => {
  const geweigerd = deps({ fetchFn: async () => ({ ok: false }) });
  await assert.rejects(geefVrij(inv(), geweigerd.d), { status: 502 });
  assert.deepEqual(geweigerd.log.statussen.at(-1), ['Fout', item.opmerkingenKlant]);
  const onzeker = deps({ fetchFn: async () => { throw new Error('time out'); } });
  await assert.rejects(geefVrij(inv(), onzeker.d), { status: 502 });
  assert.deepEqual(onzeker.log.statussen, [['Ter review', '']]);
});

test('bij status Fout kiest alleen de beheerder een foto', () => {
  assert.equal(blogTekst.magFotoWijzigen(item, config), false);
  assert.equal(blogTekst.magFotoWijzigen(item, config, true), true);
});
