const test = require('node:test');
const assert = require('node:assert');
const sc = require('../src/services/systeemcheck');

const NU = Date.parse('2026-12-01T12:00:00Z');
const uurGeleden = (u) => new Date(NU - u * 3600 * 1000).toISOString();

test('beoordeelRun: stilte is nooit groen', () => {
  assert.strictEqual(sc.beoordeelRun({ laatsteSucces: null, maxUren: 24, nu: NU }).kleur, 'oranje');
  assert.strictEqual(sc.beoordeelRun({ gemeten: false }).kleur, 'oranje');
  assert.strictEqual(sc.beoordeelRun({ laatsteSucces: 'rommel', maxUren: 24, nu: NU }).kleur, 'oranje');
  assert.strictEqual(sc.beoordeelRun({ laatsteSucces: uurGeleden(5), maxUren: 24, nu: NU }).kleur, 'groen');
  assert.strictEqual(sc.beoordeelRun({ laatsteSucces: uurGeleden(30), maxUren: 24, nu: NU }).kleur, 'rood');
});

test('slechtste: leeg is oranje, rood wint', () => {
  assert.strictEqual(sc.slechtste([]), 'oranje');
  assert.strictEqual(sc.slechtste(['groen', 'rood', 'oranje']), 'rood');
  assert.strictEqual(sc.slechtste(['groen', 'groen']), 'groen');
});

test('componentenVoorKlant: signaal kleurt het juiste onderdeel en gedeelde fout telt mee', () => {
  const r = sc.componentenVoorKlant({
    klant: { id: 'a', naam: 'A' },
    signalen: [{ niveau: 'oranje', soort: 'blog', tekst: 'Blog heeft geen interne link' }],
    machine: { kannibalisatie: { kleur: 'rood', tekst: 'Onderwerpcontrole: niet bereikbaar' } }
  });
  const per = Object.fromEntries(r.componenten.map((c) => [c.id, c]));
  assert.strictEqual(per.links.kleur, 'oranje');
  assert.strictEqual(per.kannibalisatie.kleur, 'rood');
  assert.strictEqual(per.portaal.kleur, 'groen');
  assert.strictEqual(r.kleur, 'rood');
});

test('beslisOverGang: melden bij rood, niet elk uur, herinnering na 24 uur, herstel eenmalig', () => {
  assert.strictEqual(sc.beslisOverGang({ vorige: null, nieuw: 'rood', nu: NU }).actie, 'meld_rood');
  assert.strictEqual(sc.beslisOverGang({ vorige: { status: 'groen' }, nieuw: 'rood', nu: NU }).actie, 'meld_rood');
  assert.strictEqual(sc.beslisOverGang({ vorige: { status: 'rood', gemeld: uurGeleden(2) }, nieuw: 'rood', nu: NU }).actie, 'geen');
  assert.strictEqual(sc.beslisOverGang({ vorige: { status: 'rood', gemeld: uurGeleden(30) }, nieuw: 'rood', nu: NU }).actie, 'herinner_rood');
  assert.strictEqual(sc.beslisOverGang({ vorige: { status: 'rood', gemeld: '' }, nieuw: 'rood', nu: NU }).actie, 'herinner_rood');
  assert.strictEqual(sc.beslisOverGang({ vorige: { status: 'rood' }, nieuw: 'groen', nu: NU }).actie, 'meld_hersteld');
  assert.strictEqual(sc.beslisOverGang({ vorige: { status: 'groen' }, nieuw: 'groen', nu: NU }).actie, 'geen');
  assert.strictEqual(sc.beslisOverGang({ vorige: { status: 'oranje' }, nieuw: 'oranje', nu: NU }).actie, 'geen');
});

test('verwerkStanden: rood stuurt een Telegram en bewaart; tweede ronde zwijgt', async () => {
  const verstuurd = [];
  const geschreven = [];
  const deps = {
    nu: NU,
    stuurTelegram: async (t) => { verstuurd.push(t); return true; },
    fetch: async (url, opt) => { geschreven.push(...JSON.parse(opt.body).data); return { ok: true }; }
  };
  process.env.N8N_API_KEY = process.env.N8N_API_KEY || 'testsleutel-testsleutel-1234';
  const onderdelen = [{ sleutel: 'machine:n8n', titel: 'n8n bereikbaar', kleur: 'rood', tekst: 'n8n antwoordt niet', klant: '', component: 'machinekamer' }];
  const r1 = await sc.verwerkStanden(onderdelen, {}, deps);
  assert.strictEqual(verstuurd.length, 1);
  assert.match(verstuurd[0], /^Rood: n8n bereikbaar/);
  assert.strictEqual(r1.meldingen[0].verstuurd, true);
  const status = geschreven.find((r) => r.soort === 'status');
  assert.ok(status.gemeld, 'gemeld wordt bewaard');
  assert.ok(geschreven.some((r) => r.soort === 'logboek'));
  const kaart = sc.huidigeStanden(geschreven);
  verstuurd.length = 0;
  await sc.verwerkStanden(onderdelen, kaart, { ...deps, nu: NU + 3600 * 1000 });
  assert.strictEqual(verstuurd.length, 0, 'geen herhaling binnen 24 uur');
});

test('verwerkStanden: mislukt Telegram wordt de volgende ronde opnieuw geprobeerd', async () => {
  const geschreven = [];
  let lukt = false;
  let aantal = 0;
  const deps = {
    nu: NU,
    stuurTelegram: async () => { aantal++; return lukt; },
    fetch: async (url, opt) => { geschreven.push(...JSON.parse(opt.body).data); return { ok: true }; }
  };
  const o = [{ sleutel: 'x', titel: 'X', kleur: 'rood', tekst: 't', klant: '', component: '' }];
  await sc.verwerkStanden(o, {}, deps);
  const kaart = sc.huidigeStanden(geschreven);
  assert.strictEqual(kaart.x.gemeld, '', 'niet als gemeld gemarkeerd');
  lukt = true;
  await sc.verwerkStanden(o, kaart, deps);
  assert.strictEqual(aantal, 2);
});

test('opzettelijk kapot: n8n die niet antwoordt wordt rood, een stille workflow ook', async () => {
  process.env.N8N_API_KEY = 'testsleutel-testsleutel-1234';
  const kapot = async () => { throw new Error('verbinding geweigerd'); };
  assert.strictEqual((await sc.meetN8n({ n8nGet: kapot })).kleur, 'rood');
  const oud = await sc.meetWorkflow({ id: 'w', naam: 'W', component: 'links', maxUren: 24 }, { nu: NU, n8nGet: async () => ({ data: [{ startedAt: uurGeleden(100) }] }) });
  assert.strictEqual(oud.kleur, 'rood');
  const onbekend = await sc.meetWorkflow({ id: 'w', naam: 'W', component: 'links', maxUren: 24 }, { nu: NU, n8nGet: kapot });
  assert.strictEqual(onbekend.kleur, 'oranje');
  const goed = await sc.meetWorkflow({ id: 'w', naam: 'W', component: 'links', maxUren: 24 }, { nu: NU, n8nGet: async () => ({ data: [{ startedAt: uurGeleden(2) }] }) });
  assert.strictEqual(goed.kleur, 'groen');
  const geenAntwoord = await sc.meetOnderwerpcontrole({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, resultaten: [] }) }) });
  assert.strictEqual(geenAntwoord.kleur, 'rood', 'een leeg antwoord is niet goed genoeg');
  const echt = await sc.meetOnderwerpcontrole({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ resultaten: [{ uitkomst: 'ok' }] }) }) });
  assert.strictEqual(echt.kleur, 'groen');
});

test('meetWorkflow: gearchiveerd, uitgezet of verdwenen is rood', async () => {
  const w = { id: 'w', naam: 'W', component: 'links', maxUren: 24 };
  const zonderRuns = async (pad) => (pad.startsWith('/workflows/') ? { active: true, isArchived: false } : { data: [{ startedAt: uurGeleden(1) }] });
  assert.strictEqual((await sc.meetWorkflow(w, { nu: NU, n8nGet: zonderRuns })).kleur, 'groen');
  const gearchiveerd = async (pad) => (pad.startsWith('/workflows/') ? { active: false, isArchived: true } : { data: [{ startedAt: uurGeleden(1) }] });
  assert.match((await sc.meetWorkflow(w, { nu: NU, n8nGet: gearchiveerd })).tekst, /gearchiveerd/);
  const uit = async (pad) => (pad.startsWith('/workflows/') ? { active: false, isArchived: false } : { data: [{ startedAt: uurGeleden(1) }] });
  assert.match((await sc.meetWorkflow(w, { nu: NU, n8nGet: uit })).tekst, /staat uit/);
  const weg = async (pad) => { if (pad.startsWith('/workflows/')) throw new Error('n8n gaf 404'); return { data: [] }; };
  assert.match((await sc.meetWorkflow(w, { nu: NU, n8nGet: weg })).tekst, /bestaat niet meer/);
});

test('gezondheid: nog niet gedraaid is niet ok', () => {
  assert.strictEqual(sc.gezondheid().ok, false);
});

test('een melding van de paginabron hoort bij Veiligheid', () => {
  const sc = require('../src/services/systeemcheck');
  assert.equal(sc.componentVanSignaal({ soort: 'blog', tekst: 'Paginabron van de nieuwste live blogs: er staat geen canonical' }), 'veiligheid');
  assert.equal(sc.componentVanSignaal({ soort: 'blog', tekst: 'Paginabron van de site: robots.txt blokkeert alles' }), 'veiligheid');
});
