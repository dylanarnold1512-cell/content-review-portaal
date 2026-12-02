const test = require('node:test');
const assert = require('node:assert');
const h = require('../src/services/systeemherstel');

const NU = Date.parse('2026-12-01T12:00:00Z');
const uurGeleden = (u) => new Date(NU - u * 3600 * 1000).toISOString();
const KWALITEITSCHECK = 'WnrIvt3dEWeT0gCf';
const AI_METING = '8GpVS5PUXC9sDPeb';

test('beslisHerstart: mislukte run recent en nog geen succes mag opnieuw', () => {
  const r = h.beslisHerstart({ workflowId: KWALITEITSCHECK, fout: { id: '10', startedAt: uurGeleden(2) }, laatsteSucces: uurGeleden(30), nu: NU });
  assert.strictEqual(r.doen, true);
  assert.strictEqual(r.sleutel, `herstel:${KWALITEITSCHECK}:10`);
});

test('beslisHerstart: AI meting en onbekende workflows nooit automatisch', () => {
  assert.strictEqual(h.beslisHerstart({ workflowId: AI_METING, fout: { id: '1', startedAt: uurGeleden(1) }, laatsteSucces: null, nu: NU }).doen, false);
  assert.strictEqual(h.beslisHerstart({ workflowId: 'onbekend', fout: { id: '1', startedAt: uurGeleden(1) }, laatsteSucces: null, nu: NU }).doen, false);
});

test('beslisHerstart: niet als er na de fout al een succes was, niet bij oude fout, niet twee keer', () => {
  assert.strictEqual(h.beslisHerstart({ workflowId: KWALITEITSCHECK, fout: { id: '10', startedAt: uurGeleden(5) }, laatsteSucces: uurGeleden(1), nu: NU }).doen, false);
  assert.strictEqual(h.beslisHerstart({ workflowId: KWALITEITSCHECK, fout: { id: '10', startedAt: uurGeleden(30) }, laatsteSucces: null, nu: NU }).doen, false);
  assert.strictEqual(h.beslisHerstart({ workflowId: KWALITEITSCHECK, fout: { id: '10', startedAt: uurGeleden(2) }, laatsteSucces: null, eerdereHerstarts: [{ sleutel: `herstel:${KWALITEITSCHECK}:10`, gemeten_op: uurGeleden(1) }], nu: NU }).doen, false);
});

test('beslisHerstart: andere fout binnen 6 uur na een herstart wacht (geen lus)', () => {
  const r = h.beslisHerstart({ workflowId: KWALITEITSCHECK, fout: { id: '11', startedAt: uurGeleden(1) }, laatsteSucces: null, eerdereHerstarts: [{ sleutel: `herstel:${KWALITEITSCHECK}:10`, gemeten_op: uurGeleden(3) }], nu: NU });
  assert.strictEqual(r.doen, false);
});

test('beoordeelHerstarts: gelukt pas bij succes na de herstart, mislukt na 3 uur', () => {
  const open = [{ sleutel: `herstel:${KWALITEITSCHECK}:10`, gemeten_op: uurGeleden(1) }];
  assert.strictEqual(h.beoordeelHerstarts({ open, succesPerWorkflow: { [KWALITEITSCHECK]: uurGeleden(0.5) }, nu: NU })[0].uitkomst, 'gelukt');
  assert.strictEqual(h.beoordeelHerstarts({ open, succesPerWorkflow: { [KWALITEITSCHECK]: uurGeleden(5) }, nu: NU })[0].uitkomst, 'wacht');
  const oud = [{ sleutel: `herstel:${KWALITEITSCHECK}:10`, gemeten_op: uurGeleden(4) }];
  assert.strictEqual(h.beoordeelHerstarts({ open: oud, succesPerWorkflow: {}, nu: NU })[0].uitkomst, 'mislukt');
});

test('draaiHerstel: herstart een keer, meldt pas na succes, en meldt maar een keer', async () => {
  const bewaakt = [{ id: KWALITEITSCHECK, naam: 'Kwaliteitscheck', component: 'kwaliteit' }];
  const opgeslagen = []; const berichten = []; const herstarts = [];
  let succes = null;
  const io = {
    get: async (pad) => pad.includes('status=error') ? { data: [{ id: 10, startedAt: uurGeleden(2) }] } : { data: succes ? [{ startedAt: succes }] : [] },
    post: async (pad) => { herstarts.push(pad); return {}; },
    schrijf: async (r) => { opgeslagen.push(...r); },
    telegram: async (t) => { berichten.push(t); return true; }
  };
  // Ronde 1: herstart, nog geen Telegram.
  const r1 = await h.draaiHerstel({ bewaakt, rijen: [], io, nu: NU });
  assert.deepStrictEqual(herstarts, [`/executions/10/retry`]);
  assert.strictEqual(berichten.length, 0);
  assert.strictEqual(r1.nieuw[0].status, 'bezig');
  // Ronde 2: succes na de herstart, een Telegram en geen tweede herstart.
  succes = new Date(NU + 30 * 60 * 1000).toISOString();
  const r2 = await h.draaiHerstel({ bewaakt, rijen: r1.nieuw, io, nu: NU + 60 * 60 * 1000 });
  assert.strictEqual(berichten.length, 1);
  assert.match(berichten[0], /Verbeterd door het systeem/);
  assert.strictEqual(herstarts.length, 1);
  assert.strictEqual(r2.nieuw[0].status, 'gelukt');
  // Ronde 3: niets meer te doen.
  const r3 = await h.draaiHerstel({ bewaakt, rijen: [...r1.nieuw, ...r2.nieuw], io, nu: NU + 2 * 60 * 60 * 1000 });
  assert.strictEqual(berichten.length, 1);
  assert.strictEqual(herstarts.length, 1);
  assert.strictEqual(r3.nieuw.length, 0);
});

test('draaiHerstel: mislukte Telegram wordt de volgende ronde opnieuw geprobeerd', async () => {
  const bewaakt = [{ id: KWALITEITSCHECK, naam: 'Kwaliteitscheck' }];
  let lukt = false; const berichten = [];
  const io = {
    get: async (pad) => pad.includes('status=error') ? { data: [] } : { data: [{ startedAt: new Date(NU + 1000).toISOString() }] },
    post: async () => ({}), schrijf: async () => {},
    telegram: async (t) => { berichten.push(t); return lukt; }
  };
  const open = [{ soort: 'verbeterd', sleutel: `herstel:${KWALITEITSCHECK}:10`, status: 'bezig', klant: 'Kwaliteitscheck', gemeten_op: new Date(NU).toISOString() }];
  const r1 = await h.draaiHerstel({ bewaakt, rijen: open, io, nu: NU + 3600 * 1000 });
  assert.strictEqual(r1.nieuw[0].gemeld, '');
  lukt = true;
  const r2 = await h.draaiHerstel({ bewaakt, rijen: [...open, ...r1.nieuw], io, nu: NU + 2 * 3600 * 1000 });
  assert.strictEqual(r2.nieuw.length, 1);
  assert.ok(r2.nieuw[0].gemeld);
});

test('draaiHerstel: verbetering zonder herstart (livedatum) wordt bij mislukte Telegram opnieuw gemeld met eigen tekst', async () => {
  const berichten = [];
  const io = { get: async () => ({ data: [] }), post: async () => ({}), schrijf: async () => {}, telegram: async (t) => { berichten.push(t); return true; } };
  const rijen = [{ soort: 'verbeterd', sleutel: 'verbeterd:livedatum:2026-12-01T10:00:00.000Z', status: 'gelukt', tekst: 'Van 2 live pagina\'s is de ontbrekende livedatum ingevuld', gemeten_op: '2026-12-01T10:00:00.000Z', gemeld: '' }];
  const r = await h.draaiHerstel({ bewaakt: [], rijen, io, nu: NU });
  assert.strictEqual(berichten.length, 1);
  assert.match(berichten[0], /livedatum ingevuld/);
  assert.ok(r.nieuw[0].gemeld);
});

test('beslisHerstart: Kannibalisatie en Linkbeheer worden nooit automatisch herstart (ze passen live pagina\'s aan)', () => {
  for (const id of ['OFaqM2j9kr7LsjL1', 'c3ijN25FN8Dm2X8M']) {
    const r = h.beslisHerstart({ workflowId: id, fout: { id: '10', startedAt: uurGeleden(2) }, laatsteSucces: uurGeleden(30), nu: NU });
    assert.strictEqual(r.doen, false);
  }
});
