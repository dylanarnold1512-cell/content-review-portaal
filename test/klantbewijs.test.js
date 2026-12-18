const test = require('node:test');
const assert = require('node:assert');
const kb = require('../src/services/klantBewijs');

const NU = Date.parse('2026-12-01T12:00:00Z');
const dagenGeleden = (d) => new Date(NU - d * 86400000).toISOString();
const GEWICHT = { rood: 3, oranje: 2, groen: 1, uit: 0 };
const klanten = [{ id: 'hirs', naam: 'Hirs Installaties' }];

test('beoordeelVerseData: geen data is oranje, recent groen, oud oranje en rood', () => {
  const g = { oranjeVanaf: 3, roodVanaf: 7 };
  assert.strictEqual(kb.beoordeelVerseData({ laatste: null, grenzen: g, naam: 'X', nu: NU }).kleur, 'oranje');
  assert.strictEqual(kb.beoordeelVerseData({ laatste: NU - 86400000, grenzen: g, naam: 'X', nu: NU }).kleur, 'groen');
  assert.strictEqual(kb.beoordeelVerseData({ laatste: NU - 4 * 86400000, grenzen: g, naam: 'X', nu: NU }).kleur, 'oranje');
  assert.strictEqual(kb.beoordeelVerseData({ laatste: NU - 8 * 86400000, grenzen: g, naam: 'X', nu: NU }).kleur, 'rood');
});

test('beoordeelKlanten: prestaties met actieve bron en verse data is groen, zonder bron geen oordeel', () => {
  const tabellen = {
    clients: [{ client_name: 'Hirs Installaties', portaal_slug: 'hirs', ai_meting: false, status: 'actief' }],
    databronnen: [{ client_name: 'Hirs Installaties', actief: true }],
    overzicht: [{ client_name: 'Hirs Installaties', bijgewerkt: dagenGeleden(1), periode_type: '28d' }],
    aiSamenvatting: []
  };
  const r = kb.beoordeelKlanten({ klanten, tabellen, nu: NU });
  assert.strictEqual(r.hirs.prestaties.kleur, 'groen');
  assert.strictEqual(r.hirs.ai_meting, undefined);
  tabellen.databronnen = [];
  assert.strictEqual(kb.beoordeelKlanten({ klanten, tabellen, nu: NU }).hirs.prestaties, undefined);
});

test('beoordeelKlanten: prestaties staat aan maar geen rij is oranje, oude data is rood', () => {
  const basis = { clients: [], databronnen: [{ client_name: 'Hirs Installaties', actief: true }], overzicht: [], aiSamenvatting: [] };
  assert.strictEqual(kb.beoordeelKlanten({ klanten, tabellen: basis, nu: NU }).hirs.prestaties.kleur, 'oranje');
  basis.overzicht = [{ client_name: 'Hirs Installaties', bijgewerkt: dagenGeleden(10) }, { client_name: 'Hirs Installaties', bijgewerkt: dagenGeleden(9) }];
  assert.strictEqual(kb.beoordeelKlanten({ klanten, tabellen: basis, nu: NU }).hirs.prestaties.kleur, 'rood');
});

test('beoordeelKlanten: AI meting alleen als ai_meting aan staat en klant niet gepauzeerd is', () => {
  const tabellen = { clients: [{ client_name: 'Hirs Installaties', portaal_slug: 'hirs', ai_meting: true, status: 'actief' }], databronnen: [], overzicht: [], aiSamenvatting: [{ klant: 'Hirs Installaties', week_start: '2026-11-23', bijgewerkt: dagenGeleden(2) }] };
  assert.strictEqual(kb.beoordeelKlanten({ klanten, tabellen, nu: NU }).hirs.ai_meting.kleur, 'groen');
  tabellen.aiSamenvatting = [{ klant: 'Hirs Installaties', bijgewerkt: dagenGeleden(12) }];
  assert.strictEqual(kb.beoordeelKlanten({ klanten, tabellen, nu: NU }).hirs.ai_meting.kleur, 'oranje');
  tabellen.clients[0].status = 'Gepauzeerd';
  assert.strictEqual(kb.beoordeelKlanten({ klanten, tabellen, nu: NU }).hirs.ai_meting, undefined);
});

test('beoordeelKlanten: een tabel die niet te lezen is geeft oranje en nooit groen', () => {
  const r = kb.beoordeelKlanten({ klanten, tabellen: { clients: [{ client_name: 'Hirs Installaties', ai_meting: true, status: 'actief' }], databronnen: [{ client_name: 'Hirs Installaties', actief: true }] }, fouten: { overzicht: 'n8n gaf 500', aiSamenvatting: 'n8n gaf 500' }, nu: NU });
  assert.strictEqual(r.hirs.prestaties.kleur, 'oranje');
  assert.strictEqual(r.hirs.ai_meting.kleur, 'oranje');
});

test('pasBewijsToe: slechtste kleur wint en uit blijft uit', () => {
  const comps = [{ id: 'prestaties', kleur: 'groen', tekst: 'Draait goed' }, { id: 'ai_meting', kleur: 'uit', tekst: 'Staat uit' }, { id: 'links', kleur: 'oranje', tekst: 'Blog zonder link' }];
  const uit = kb.pasBewijsToe(comps, { prestaties: { kleur: 'rood', tekst: 'Prestaties: oud' }, ai_meting: { kleur: 'rood', tekst: 'x' }, links: { kleur: 'groen', tekst: 'y' } }, GEWICHT);
  assert.strictEqual(uit[0].kleur, 'rood');
  assert.strictEqual(uit[1].kleur, 'uit');
  assert.strictEqual(uit[2].kleur, 'oranje');
});

test('draaiSysteemcheck: bewijs per klant komt in de uitkomst en een leesfout stopt de ronde niet', async () => {
  const sc = require('../src/services/systeemcheck');
  const prev = process.env.N8N_API_KEY; process.env.N8N_API_KEY = 'test';
  const rijenPerTabel = {
    '42vYfT6ktan72bpa': [{ client_name: 'Hirs Installaties', portaal_slug: 'hirs', ai_meting: true, status: 'actief' }],
    Pqw248hvxDfG5y8E: [{ client_name: 'Hirs Installaties', actief: true }],
    caOsvqDNlG79IjTA: [],
    PO71b1z9NwtgTFoO: [{ klant: 'Hirs Installaties', bijgewerkt: new Date().toISOString() }]
  };
  const n8nGet = async (pad) => {
    const m = pad.match(/data-tables\/([^/]+)\/rows/);
    if (m) { if (m[1] === 'owZqW4vVABxdCN6c') return { data: [] }; return { data: rijenPerTabel[m[1]] || [] }; }
    if (pad.startsWith('/executions')) return { data: [{ startedAt: new Date().toISOString() }] };
    if (pad.startsWith('/workflows/')) return { active: true, isArchived: false };
    return { data: [] };
  };
  try {
    const uit = await sc.draaiSysteemcheck({
      n8nGet,
      fetch: async (url) => (String(url).includes('onderwerpcontrole') ? { ok: true, status: 200, json: async () => ({ resultaten: [{}] }) } : { ok: true, status: 200, json: async () => ({}) }),
      cockpit: { getCockpit: async () => ({ problemen: [], gedeeld: { signalen: [] }, klanten: [{ id: 'hirs', naam: 'Hirs Installaties', kleur: 'groen', signalen: [] }] }) },
      herstel: { draaiHerstel: async () => ({ nieuw: [], gedaan: [] }), logboekVoorScherm: () => [], telegramVerbeterd: (t) => t },
      stuurTelegram: async () => true
    });
    const hirs = uit.klanten.find((k) => k.klant === 'hirs');
    const per = Object.fromEntries(hirs.componenten.map((c) => [c.id, c]));
    assert.strictEqual(per.prestaties.kleur, 'oranje');
    assert.match(per.prestaties.tekst, /geen data/);
    assert.strictEqual(per.ai_meting.kleur, 'groen');
    assert.strictEqual(hirs.kleur, 'oranje');
  } finally { if (prev === undefined) delete process.env.N8N_API_KEY; else process.env.N8N_API_KEY = prev; }
});

// Google AI meting compleetheid (18-12-2026)
test('Google meting: ontbrekende week geeft oranje met aantallen', () => {
  const b = require('../src/services/klantBewijs');
  const prompts = Array.from({ length: 10 }, (_, i) => ({ klant: 'Schuijt Klussenbedrijf', prompt_id: 'p' + i, taal: 'nl', soort: 'kern', actief: true }));
  const nu = Date.parse('2026-12-18T09:00:00+01:00');
  const leeg = b.beoordeelGoogleCompleet({ klantNaam: 'Schuijt Klussenbedrijf', prompts, googleRijen: [], nu });
  assert.equal(leeg.kleur, 'oranje');
  assert.match(leeg.tekst, /2026-12-14/);
  assert.match(leeg.tekst, /nl 0 van 10/);
  const rijen = prompts.slice(0, 9).map((p) => ({ klant: 'Schuijt Klussenbedrijf', prompt_id: p.prompt_id, taal: 'nl', datum: '2026-12-18' }));
  assert.equal(b.beoordeelGoogleCompleet({ klantNaam: 'Schuijt Klussenbedrijf', prompts, googleRijen: rijen, nu }).kleur, 'groen');
  rijen.pop();
  assert.equal(b.beoordeelGoogleCompleet({ klantNaam: 'Schuijt Klussenbedrijf', prompts, googleRijen: rijen, nu }).kleur, 'oranje');
});

test('Google meting: op dinsdag telt nog de week ervoor, en rijen met fout tellen niet', () => {
  const b = require('../src/services/klantBewijs');
  assert.equal(b.googleWeekStart(Date.parse('2026-12-22T09:00:00+01:00')), '2026-12-14');
  assert.equal(b.googleWeekStart(Date.parse('2026-12-24T09:00:00+01:00')), '2026-12-21');
  const prompts = [{ klant: 'K', prompt_id: 'a', taal: 'nl', soort: 'kern', actief: true }, { klant: 'K', prompt_id: 'b', taal: 'nl', soort: 'kern', actief: true }, { klant: 'K', prompt_id: 'c', taal: 'nl', soort: 'extra', actief: true }, { klant: 'K', prompt_id: 'd', taal: 'nl', soort: 'kern', actief: false }];
  const rijen = [{ klant: 'K', prompt_id: 'a', taal: 'nl', datum: '2026-12-21', fout: 'time-out' }];
  const r = b.beoordeelGoogleCompleet({ klantNaam: 'K', prompts, googleRijen: rijen, nu: Date.parse('2026-12-24T09:00:00+01:00') });
  assert.equal(r.kleur, 'oranje');
  assert.match(r.tekst, /nl 0 van 2/);
});
