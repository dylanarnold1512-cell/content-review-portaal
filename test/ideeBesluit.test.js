const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

// Nagemaakte Notion koppeling, zodat er niets echt wordt gelezen of geschreven.
const nep = { paginas: {}, updates: [], gemaakt: [], schema: {}, schemaUpdates: [], schemaFout: false };
class NepClient {
  constructor() {
    this.pages = {
      retrieve: async ({ page_id }) => nep.paginas[page_id],
      update: async ({ page_id, properties }) => {
        nep.updates.push({ page_id, properties });
        const p = nep.paginas[page_id];
        p.properties.Status = { type: 'select', select: { name: properties.Status.select.name } };
        return p;
      },
      create: async (arg) => { nep.gemaakt.push(arg); return { id: 'nieuw' }; }
    };
    this.databases = {
      retrieve: async () => { if (nep.schemaFout) throw new Error('geen rechten'); return { properties: nep.schema }; },
      update: async (arg) => { nep.schemaUpdates.push(arg); return {}; },
      // Geeft net als Notion hooguit 100 rijen per keer terug en filtert op status.
      query: async ({ filter, page_size = 100, start_cursor } = {}) => {
        const alle = Object.values(nep.paginas).filter((p) => !filter || p.properties.Status.select.name === filter.select.equals);
        const van = Number(start_cursor || 0);
        return { results: alle.slice(van, van + page_size), has_more: van + page_size < alle.length, next_cursor: String(van + page_size) };
      }
    };
  }
}
const laad = Module._load;
Module._load = function (naam, ...rest) { return naam === '@notionhq/client' ? { Client: NepClient } : laad.call(this, naam, ...rest); };
for (const n of ['PPE', 'TBG', 'BASECAMP', 'HIRS', 'SCHUIJT', 'ROOTS', 'CERTO']) process.env[`NOTION_TOKEN_${n}`] = 'test';
const notion = require('../src/services/notion');
const { clients } = require('../src/config/clients');
Module._load = laad;

const NU = new Date('2026-12-01T10:00:00Z');
function pagina(id, { datum = '2026-12-21', slug = 'een-slug', vanKlant, status = 'Idee' } = {}) {
  const properties = {
    Titel: { type: 'title', title: [{ plain_text: 'Titel ' + id }] },
    Status: { type: 'select', select: { name: status } },
    Slug: { type: 'rich_text', rich_text: slug ? [{ plain_text: slug }] : [] },
    Publicatiedatum: { type: 'date', date: datum ? { start: datum } : null }
  };
  if (vanKlant !== undefined) properties['Idee van klant'] = { type: 'checkbox', checkbox: vanKlant };
  nep.paginas[id] = { id, properties, created_time: '2026-11-01T00:00:00.000Z' };
}
function schoon() { Object.assign(nep, { paginas: {}, updates: [], gemaakt: [], schema: {}, schemaUpdates: [], schemaFout: false }); }

test('elke klant met een blogdatabase heeft een slug veld, anders kan geen idee worden goedgekeurd', () => {
  for (const c of clients.filter((x) => x.databaseId)) assert.equal(c.fields.slug, 'Slug', c.naam);
});

test('de cockpit toont bij elke klant precies de ideeën die de klant in zijn portaal ziet', async () => {
  for (const c of clients.filter((x) => x.databaseId)) {
    schoon(); pagina('vol'); pagina('leeg', { slug: '' }); pagina('klant', { slug: '', vanKlant: true, datum: '' }); pagina('gepland', { status: 'Gepland' });
    const portaal = (await notion.listItems(c.id)).filter((i) => i.status === c.statusValues.idea).map((i) => i.id);
    const cockpit = (await notion.listIdeaProposals(c.id)).map((i) => i.id);
    assert.deepEqual(cockpit, ['vol', 'leeg', 'klant'], c.naam);
    assert.deepEqual(cockpit, portaal, c.naam);
  }
});

test('ook na 100 rijen blijven portaal en cockpit gelijk', async () => {
  schoon();
  for (let i = 0; i < 130; i++) pagina('g' + i, { status: 'Gepubliceerd' });
  for (let i = 0; i < 120; i++) pagina('i' + i);
  assert.equal((await notion.listItems('roots')).length, 250);
  assert.equal((await notion.listIdeaProposals('roots')).length, 120);
});

test('een klant zonder blogdatabase geeft een lege lijst en geen fout', async () => {
  for (const c of clients.filter((x) => !x.databaseId)) assert.deepEqual(await notion.listIdeaProposals(c.id), [], c.naam);
});

test('alleen bij PPExport staat erbij dat je zelf moet aanvullen', async () => {
  schoon(); pagina('a', { slug: '' });
  assert.equal((await notion.listIdeaProposals('ppe'))[0].zelfAanvullen, true);
  assert.equal((await notion.listIdeaProposals('roots'))[0].zelfAanvullen, false);
});

test('goedkeuren zet PPExport op In generatie en andere klanten op Gepland', async () => {
  schoon(); pagina('a'); pagina('b');
  const ppe = await notion.decideIdeaProposal('ppe', 'a', 'approve', NU);
  const tbg = await notion.decideIdeaProposal('trockenblumengrosshandel', 'b', 'approve', NU);
  assert.equal(ppe.item.status, 'In generatie');
  assert.equal(tbg.item.status, 'Gepland');
  assert.equal(ppe.veranderd, true);
});

test('alleen een aangevinkt idee telt als idee van de klant', async () => {
  schoon(); pagina('a', { vanKlant: true }); pagina('b', { vanKlant: false }); pagina('c');
  for (const [id, verwacht] of [['a', true], ['b', false], ['c', false]]) {
    const r = await notion.decideIdeaProposal('schuijt-klussenbedrijf', id, 'approve', NU);
    assert.equal(r.item.vanKlant, verwacht, id);
  }
});

test('goedkeuren zonder datum, met een oude datum of met vandaag kan niet', async () => {
  schoon(); pagina('geen', { datum: '' }); pagina('oud', { datum: '2026-11-30' }); pagina('vandaag', { datum: '2026-12-01' });
  await assert.rejects(notion.decideIdeaProposal('roots', 'geen', 'approve', NU), (e) => e.status === 400 && /nog geen publicatiedatum/.test(e.message));
  await assert.rejects(notion.decideIdeaProposal('roots', 'oud', 'approve', NU), /in het verleden/);
  await assert.rejects(notion.decideIdeaProposal('roots', 'vandaag', 'approve', NU), /vandaag/);
  assert.equal(nep.updates.length, 0);
  pagina('morgen', { datum: '2026-12-02' });
  await notion.decideIdeaProposal('roots', 'morgen', 'approve', NU);
  assert.equal(nep.updates.length, 1);
});

test('een idee dat nog niet is aangevuld kan niet worden goedgekeurd', async () => {
  schoon(); pagina('leeg', { slug: '' });
  for (const id of ['ppe', 'roots']) await assert.rejects(notion.decideIdeaProposal(id, 'leeg', 'approve', NU), (e) => e.status === 400 && /nog niet aangevuld/.test(e.message));
  assert.equal(nep.updates.length, 0);
});

test('afwijzen kan altijd', async () => {
  schoon(); pagina('geen', { datum: '', slug: '' });
  const r = await notion.decideIdeaProposal('roots', 'geen', 'reject', NU);
  assert.equal(r.item.status, 'Afgewezen');
});

test('dubbel klikken verandert niets, ook niet na de publicatiedatum', async () => {
  schoon(); pagina('a', { status: 'Gepland', datum: '2026-11-01' });
  const r = await notion.decideIdeaProposal('roots', 'a', 'approve', NU);
  assert.equal(r.veranderd, false);
});

test('een idee van de klant krijgt het vakje, en het vakje wordt zo nodig gemaakt', async () => {
  schoon();
  await notion.createIdea('roots', { titel: 'Nieuw' });
  assert.equal(nep.schemaUpdates.length, 1);
  assert.deepEqual(nep.gemaakt[0].properties['Idee van klant'], { checkbox: true });
  schoon(); nep.schema = { 'Idee van klant': { type: 'checkbox' } };
  await notion.createIdea('roots', { titel: 'Nieuw' });
  assert.equal(nep.schemaUpdates.length, 0);
  assert.deepEqual(nep.gemaakt[0].properties['Idee van klant'], { checkbox: true });
});

test('lukt het vakje niet, dan wordt het idee toch opgeslagen', async () => {
  schoon(); nep.schemaFout = true;
  const fout = console.error; console.error = () => {};
  try { await notion.createIdea('roots', { titel: 'Nieuw' }); } finally { console.error = fout; }
  assert.equal(nep.gemaakt.length, 1);
  assert.equal('Idee van klant' in nep.gemaakt[0].properties, false);
});

test('voor de maandlimiet tellen alleen ideeën van de klant, niet die van de topic generators', async () => {
  schoon();
  const nu = new Date().toISOString();
  const nieuw = (id, opties, verrijkt) => {
    pagina(id, opties);
    nep.paginas[id].created_time = nu;
    if (verrijkt) nep.paginas[id].properties['Verrijkt op'] = { type: 'date', date: { start: nu.slice(0, 10) } };
  };
  nieuw('generator', { slug: '' });
  nieuw('generatorVerrijkt', { vanKlant: false }, true);
  nieuw('generatorGepland', { status: 'Gepland' }, true);
  assert.equal(await notion.telIdeeenDezeMaand('roots'), 0);
  nieuw('klantNieuw', { slug: '', vanKlant: true });
  assert.equal(await notion.telIdeeenDezeMaand('roots'), 1);
  nieuw('klantIngepland', { status: 'Gepland', vanKlant: true }, true);
  assert.equal(await notion.telIdeeenDezeMaand('roots'), 2);
  pagina('klantVorigeMaand', { vanKlant: true });
  nep.paginas.klantVorigeMaand.created_time = '2020-01-01T00:00:00.000Z';
  assert.equal(await notion.telIdeeenDezeMaand('roots'), 2);
});
