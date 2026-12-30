const test = require('node:test');
const assert = require('node:assert/strict');

process.env.N8N_API_KEY = 'test';
const stories = require('../src/services/stories');
const { maakStory, regels, W, H } = require('../src/services/storyBeeld');
const { datumTekst, verdeel } = require('../public/stories');
const sharp = require('sharp');

const NU = new Date('2027-01-05T08:00:00Z'); // 09:00 in Nederland
const sleutel = 'a'.repeat(32);
function zet(kanaal = {}, story = {}) {
  const wijzigingen = [];
  const rijen = {
    Gr4X5785VfjGQfdH: [{ kanaal_id: 'k1', client_name: 'Klant', naam: 'Duitsland', website: 'x.de', actief: true, testmodus: false, zichtbaar_voor_klant: true, ...kanaal }],
    zmgWlWWCrXE1Fxcb: [{ story_id: 's1', client_name: 'Klant', kanaal_id: 'k1', datum: '2027-01-06', tekst: 'Hallo', status: 'gepland', drive_file_id: 'f1', beeld_sleutel: sleutel, ...story }],
    sAkIrfiuFopOFoxw: [{ client_name: 'Klant', drive_file_id: 'f2', alt_tekst: 'Roze boeket' }]
  };
  global.fetch = async (url, opties = {}) => {
    const u = new URL(url);
    if (opties.method === 'PATCH') { wijzigingen.push(JSON.parse(opties.body)); return new Response('{}'); }
    const id = /data-tables\/([^/]+)/.exec(u.pathname)[1];
    const f = JSON.parse(u.searchParams.get('filter')).filters.filter((x) => x.condition === 'eq');
    return new Response(JSON.stringify({ data: rijen[id].filter((r) => f.every((x) => r[x.columnName] === x.value)) }));
  };
  return wijzigingen;
}

test('de klant ziet stories pas als het kanaal voor hem zichtbaar is, de admin altijd', async () => {
  zet({ zichtbaar_voor_klant: false });
  assert.deepEqual(await stories.overzicht('Klant', false, NU), { beschikbaar: false });
  const admin = await stories.overzicht('Klant', true, NU);
  assert.equal(admin.stories.length, 1);
  assert.equal(JSON.stringify(admin).includes(sleutel), false);
  await assert.rejects(stories.wijzig('Klant', 's1', { overslaan: true }, false, NU), /niet gevonden/);
});

test('een andere klant kan een story niet zien of wijzigen', async () => {
  const w = zet();
  assert.deepEqual(await stories.overzicht('Ander', true, NU), { beschikbaar: false });
  await assert.rejects(stories.wijzig('Ander', 's1', { tekst: 'x' }, true, NU), /niet gevonden/);
  assert.equal(w.length, 0);
});

test('tekst, foto en overslaan worden bewaard en gecontroleerd', async () => {
  const w = zet();
  await stories.wijzig('Klant', 's1', { tekst: '  Nieuwe   tekst ', driveFileId: 'f2' }, false, NU);
  assert.equal(w[0].data.tekst, 'Nieuwe tekst');
  assert.equal(w[0].data.alt_tekst, 'Roze boeket');
  assert.ok(w[0].filter.filters.some((f) => f.columnName === 'status' && f.value === 'gepland'));
  await stories.wijzig('Klant', 's1', { overslaan: true }, false, NU);
  assert.equal(w[1].data.status, 'overgeslagen');
  await assert.rejects(stories.wijzig('Klant', 's1', { tekst: 'x'.repeat(81) }, false, NU), /maximaal 80/);
  await assert.rejects(stories.wijzig('Klant', 's1', { driveFileId: 'onbekend' }, false, NU), /beeldbank/);
});

test('wijzigen kan tot 10 uur op de dag zelf en niet meer na plaatsen', () => {
  const s = { status: 'gepland', datum: '2027-01-05' };
  assert.equal(stories.magWijzigen(s, NU), true);
  assert.equal(stories.magWijzigen(s, new Date('2027-01-05T09:00:00Z')), false);
  assert.equal(stories.magWijzigen({ status: 'geplaatst', datum: '2027-01-09' }, NU), false);
  assert.equal(stories.magWijzigen({ status: 'gepland', datum: '2027-01-04' }, NU), false);
});

test('het openbare beeld werkt alleen tijdens het plaatsen van een actief kanaal', async () => {
  zet({}, { datum: '2027-01-05' });
  assert.equal(await stories.beeldOpSleutel(sleutel, NU), null);
  zet({ testmodus: true }, { datum: '2027-01-05', status: 'bezig' });
  assert.equal(await stories.beeldOpSleutel(sleutel, NU), null);
  assert.equal(await stories.beeldOpSleutel('../x', NU), null);
});

test('een story wordt een JPG van 1080 bij 1920, ook van een liggende WebP', async () => {
  for (const [width, height] of [[800, 1200], [1600, 900]]) {
    const foto = await sharp({ create: { width, height, channels: 3, background: '#caa' } }).webp().toBuffer();
    const m = await sharp(await maakStory(foto, { tekst: 'Fröhliche <Farben> & Töne', website: 'x.de' })).metadata();
    assert.deepEqual([m.format, m.width, m.height], ['jpeg', W, H]);
  }
  assert.deepEqual(regels('Droogbloemen voor jouw bloemenwinkel'), ['Droogbloemen voor jouw', 'bloemenwinkel']);
});

test('datums en verdeling op het scherm', () => {
  assert.deepEqual(datumTekst('2027-01-06', '2027-01-05'), { dag: 'Morgen', datum: '6 januari' });
  assert.equal(datumTekst('2027-01-10', '2027-01-05').dag, 'Zondag');
  const v = verdeel([{ kanaal: 'a', datum: '2027-01-04', status: 'geplaatst' }, { kanaal: 'a', datum: '2027-01-05', status: 'gepland' }, { kanaal: 'b', datum: '2027-01-05' }], 'a', '2027-01-05');
  assert.deepEqual([v.komend.length, v.geweest.length], [1, 1]);
});
