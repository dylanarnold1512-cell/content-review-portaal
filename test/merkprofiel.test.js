const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { parseProfiel, regelId, splitsHerkomst, parseSamenvatting, bouwSamenvatting, bouwWeergave, bouwKennisdocument, STANDAARD_REGELS, STANDAARD_REGELS_TITEL, EXTRA_REGELS_TITEL, leesTegenstrijdigheid, KOPJES } = require('../src/services/merkprofiel');

const tekst = fs.readFileSync(path.join(__dirname, 'fixtures', 'basecamp-profiel.txt'), 'utf8');

test('parseProfiel vindt alle tien kopjes in de goede volgorde', () => {
  const secties = parseProfiel(tekst);
  assert.ok(secties);
  assert.strictEqual(secties.length, 10);
  assert.deepStrictEqual(secties.map((s) => s.titel), KOPJES);
  secties.slice(0, 9).forEach((s) => assert.ok(s.feiten.length > 0, `sectie ${s.nr} heeft feiten`));
});

test('parseProfiel geeft null zonder de vaste kopjes', () => {
  assert.strictEqual(parseProfiel('Gewoon een lap tekst zonder kopjes.'), null);
  assert.strictEqual(parseProfiel(''), null);
  assert.strictEqual(parseProfiel('1. Over het bedrijf\nEen feit. (website: /)'), null);
});

test('splitsHerkomst haalt PDF en paden uit de herkomst', () => {
  const r = splitsHerkomst('De ruimte is groot. (PDF, website: /vergaderen/tipi, website: /contact)');
  assert.strictEqual(r.tekst, 'De ruimte is groot.');
  assert.strictEqual(r.herkomst.pdf, true);
  assert.deepStrictEqual(r.herkomst.paginas, ['/vergaderen/tipi', '/contact']);
  const z = splitsHerkomst('Zonder herkomst.');
  assert.strictEqual(z.herkomst.pdf, false);
  assert.strictEqual(z.herkomst.website, false);
});

test('prijzen krijgen het label intern en subkoppen worden herkend', () => {
  const secties = parseProfiel(tekst);
  const s8 = secties[7];
  const prijzen = s8.feiten.filter((f) => f.intern);
  assert.ok(prijzen.length > 5);
  assert.ok(s8.feiten.some((f) => f.subkop === 'Ruimtegegevens'));
  assert.ok(!s8.feiten.some((f) => f.tekst === 'Ruimtegegevens'));
});

test('regelId is stabiel en negeert hoofdletters en witruimte', () => {
  assert.strictEqual(regelId('Een  Feit'), regelId('een feit'));
  assert.notStrictEqual(regelId('een feit'), regelId('een ander feit'));
});

test('bouwWeergave telt bevestigde secties en verzamelt open vragen', () => {
  const secties = parseProfiel(tekst);
  const eerste = secties[0].feiten[0].id;
  const w = bouwWeergave(secties, { 'sectie-1': { status: 'klopt', datum: '2026-10-06' }, [eerste]: { status: 'niet_gebruiken', opmerking: 'x' } }, { bijgewerkt: '2026-10-06', aantalPaginas: 24 });
  assert.strictEqual(w.aantalBevestigd, 1);
  assert.strictEqual(w.secties[0].bevestigd, true);
  assert.strictEqual(w.secties[0].feiten[0].status, 'niet_gebruiken');
  assert.ok(w.openVragen.some((v) => /bevestigd/i.test(v.tekst)));
});

test('bouwKennisdocument laat uitgesloten feiten en open punten weg en past tekst aan', () => {
  const secties = parseProfiel(tekst);
  const uit = secties[1].feiten[0];
  const aan = secties[1].feiten[1];
  const open = secties[2].feiten.find((f) => f.open) || secties.flatMap((x) => x.feiten).find((f) => f.open);
  const regel9 = secties[8].feiten[0];
  const doc = bouwKennisdocument(secties, {
    [uit.id]: { status: 'niet_gebruiken', opmerking: '' },
    [aan.id]: { status: 'aangepast', opmerking: 'Nieuwe tekst van de klant.' },
    [regel9.id]: { status: 'niet_gebruiken', opmerking: '' }
  });
  assert.ok(!doc.includes(uit.tekst));
  assert.ok(doc.includes('Nieuwe tekst van de klant. (klant bevestigd)'));
  assert.ok(!doc.includes(aan.tekst));
  assert.ok(doc.includes(regel9.tekst), 'sectie 9 kan niet worden uitgesloten');
  assert.ok(!doc.includes(open.tekst));
  assert.ok(doc.startsWith('1. Over het bedrijf'));
});

test('aangepast open punt verdwijnt uit de open vragen', () => {
  const secties = parseProfiel(tekst);
  const open = secties.flatMap((x) => x.feiten).find((f) => f.open);
  const w = bouwWeergave(secties, { [open.id]: { status: 'aangepast', opmerking: 'Het zijn acht ruimtes.' } }, { bijgewerkt: '', aantalPaginas: 0 });
  assert.ok(!w.openVragen.some((v) => v.tekst === open.tekst));
});

test('parseMerktermen splitst op puntkomma, trimt en ontdubbelt', () => {
  const { parseMerktermen } = require('../src/services/merkprofiel');
  assert.deepEqual(parseMerktermen(' the base; Red Room ;;the base '), ['the base', 'Red Room']);
  assert.deepEqual(parseMerktermen(''), []);
  assert.deepEqual(parseMerktermen(null), []);
});

test('bouwKlantTermen leest beide kolommen en koppelt de reden als die er is', () => {
  const { bouwKlantTermen } = require('../src/services/merkprofiel');
  const r = bouwKlantTermen(
    { verboden_termen: 'goedkoop; Gratis ;goedkoop', vaste_termen: 'Basecamp Utrecht' },
    [{ soort: 'verboden', term: 'Goedkoop', reden: 'Past niet bij het merk' }, { soort: 'vast', term: 'basecamp utrecht', reden: ' Eigen schrijfwijze ' }]
  );
  assert.deepEqual(r.verboden, [{ term: 'goedkoop', reden: 'Past niet bij het merk' }, { term: 'Gratis', reden: '' }]);
  assert.deepEqual(r.vast, [{ term: 'Basecamp Utrecht', reden: 'Eigen schrijfwijze' }]);
});

test('bouwKlantTermen geeft lege lijsten bij lege of ontbrekende kolommen', () => {
  const { bouwKlantTermen } = require('../src/services/merkprofiel');
  assert.deepEqual(bouwKlantTermen({ verboden_termen: '', vaste_termen: null }, []), { verboden: [], vast: [] });
  assert.deepEqual(bouwKlantTermen({}, undefined), { verboden: [], vast: [] });
  assert.deepEqual(bouwKlantTermen(null), { verboden: [], vast: [] });
});

test('getKlantTermen gebruikt de redentabel alleen als die is ingesteld en crasht niet bij een fout', async () => {
  const { getKlantTermen } = require('../src/services/merkprofiel');
  const oudeFetch = global.fetch;
  const oudeKey = process.env.N8N_API_KEY;
  const oudeTabel = process.env.N8N_TERMEN_TABLE_ID;
  process.env.N8N_API_KEY = 'test';
  const urls = [];
  const antwoord = (data, ok = true) => ({ ok, status: ok ? 200 : 500, statusText: 'x', text: async () => JSON.stringify(data) });
  try {
    delete process.env.N8N_TERMEN_TABLE_ID;
    global.fetch = async (url) => { urls.push(url); return antwoord({ data: [{ verboden_termen: 'goedkoop', vaste_termen: 'Kamer A' }] }); };
    assert.deepEqual(await getKlantTermen('Klant'), { verboden: [{ term: 'goedkoop', reden: '' }], vast: [{ term: 'Kamer A', reden: '' }] });
    assert.strictEqual(urls.length, 1);

    process.env.N8N_TERMEN_TABLE_ID = 'TERMEN123';
    urls.length = 0;
    global.fetch = async (url) => {
      urls.push(url);
      if (url.includes('TERMEN123')) return antwoord({ data: [{ soort: 'verboden', term: 'goedkoop', reden: 'Klant wil dit niet' }] });
      return antwoord({ data: [{ verboden_termen: 'goedkoop', vaste_termen: '' }] });
    };
    const metReden = await getKlantTermen('Klant');
    assert.strictEqual(metReden.verboden[0].reden, 'Klant wil dit niet');
    assert.ok(urls.some((u) => u.includes('TERMEN123') && u.includes('limit=250')));

    global.fetch = async (url) => (url.includes('TERMEN123') ? antwoord({}, false) : antwoord({ data: [{ verboden_termen: 'goedkoop' }] }));
    assert.deepEqual((await getKlantTermen('Klant')).verboden, [{ term: 'goedkoop', reden: '' }]);

    global.fetch = async () => { throw new Error('netwerk'); };
    assert.deepEqual(await getKlantTermen('Klant'), { verboden: [], vast: [] });
  } finally {
    global.fetch = oudeFetch;
    if (oudeKey === undefined) delete process.env.N8N_API_KEY; else process.env.N8N_API_KEY = oudeKey;
    if (oudeTabel === undefined) delete process.env.N8N_TERMEN_TABLE_ID; else process.env.N8N_TERMEN_TABLE_ID = oudeTabel;
  }
});

test('bouwVerbodenEindlijst telt automatische en handmatige termen, zonder uitgezonderde', () => {
  const { bouwVerbodenEindlijst, termSleutel } = require('../src/services/merkprofiel');
  assert.strictEqual(termSleutel('  Groß-handel! '), 'grosshandel'.replace('grosshandel', 'gross handel'));
  assert.deepEqual(
    bouwVerbodenEindlijst(['neu', 'aktuell', 'Nummer 1'], ['Gratis', 'NEU'], ['aktuell']),
    ['neu', 'Nummer 1', 'Gratis']
  );
  assert.deepEqual(bouwVerbodenEindlijst([], [], []), []);
});

test('wijzigVerbodenTerm voegt toe, zondert uit, zet terug en schrijft de eindlijst mee', async () => {
  const { wijzigVerbodenTerm } = require('../src/services/merkprofiel');
  const oudeFetch = global.fetch;
  const oudeKey = process.env.N8N_API_KEY;
  process.env.N8N_API_KEY = 'test';
  let rij = { client_name: 'Klant', verboden_auto: 'neu; aktuell', verboden_handmatig: null, verboden_uitgezonderd: null, verboden_termen: 'neu; aktuell' };
  const schrijfacties = [];
  const antwoord = (data) => ({ ok: true, status: 200, statusText: 'ok', text: async () => JSON.stringify(data) });
  global.fetch = async (url, opties = {}) => {
    if (String(url).includes('/rows/upsert')) {
      const body = JSON.parse(opties.body);
      schrijfacties.push(body);
      rij = { ...rij, ...body.data };
      return antwoord({});
    }
    return antwoord({ data: [rij] });
  };
  try {
    let r = await wijzigVerbodenTerm('Klant', { actie: 'voeg', term: ' Gratis ' });
    assert.deepEqual(r.verboden, ['neu', 'aktuell', 'Gratis']);
    assert.strictEqual(schrijfacties[0].data.verboden_handmatig, 'Gratis');

    r = await wijzigVerbodenTerm('Klant', { actie: 'verwijder', term: 'aktuell' });
    assert.deepEqual(r.verboden, ['neu', 'Gratis']);
    assert.strictEqual(rij.verboden_uitgezonderd, 'aktuell');

    r = await wijzigVerbodenTerm('Klant', { actie: 'voeg', term: 'Aktuell' });
    assert.deepEqual(r.verboden, ['neu', 'aktuell', 'Gratis']);
    assert.strictEqual(rij.verboden_uitgezonderd, '');
    assert.strictEqual(rij.verboden_handmatig, 'Gratis');

    r = await wijzigVerbodenTerm('Klant', { actie: 'verwijder', term: 'gratis' });
    assert.deepEqual(r.verboden, ['neu', 'aktuell']);
    assert.strictEqual(rij.verboden_handmatig, '');

    await assert.rejects(() => wijzigVerbodenTerm('Klant', { actie: 'voeg', term: 'ab' }), /3 en 40/);
    await assert.rejects(() => wijzigVerbodenTerm('Klant', { actie: 'voeg', term: 'a;b;c' }), /puntkomma/);
    await assert.rejects(() => wijzigVerbodenTerm('Klant', { actie: 'raar', term: 'neu' }), /actie/);
  } finally {
    global.fetch = oudeFetch;
    if (oudeKey === undefined) delete process.env.N8N_API_KEY; else process.env.N8N_API_KEY = oudeKey;
  }
});

const KORT = 'Wie jullie zijn: Een vergaderlocatie in Utrecht.\nVoor wie jullie er zijn: Zakelijke teams.\nWat jullie onderscheidt: Eigen terras.\nZo klinken jullie: Zakelijk, met u.\nWaar we niet over schrijven: Gratis annuleren.';

test('splitsHerkomst herkent het kennisdocument als bron', () => {
  const r = splitsHerkomst('Gratis verzending vanaf 250 euro. (kennisdocument, website: /verzending)');
  assert.strictEqual(r.herkomst.kennisdocument, true);
  assert.strictEqual(r.herkomst.website, true);
  assert.deepStrictEqual(r.herkomst.paginas, ['/verzending']);
  assert.strictEqual(r.tekst, 'Gratis verzending vanaf 250 euro.');
});

test('parseSamenvatting leest vijf regels en weigert een onvolledig blok', () => {
  const r = parseSamenvatting(KORT);
  assert.strictEqual(r.length, 5);
  assert.strictEqual(r[3].tekst, 'Zakelijk, met u.');
  assert.strictEqual(parseSamenvatting('Wie jullie zijn: iets'), null);
  assert.strictEqual(parseSamenvatting(''), null);
});

test('bouwSamenvatting toont aanpassing van de klant en de stand', () => {
  assert.strictEqual(bouwSamenvatting('', {}), null);
  const nieuw = bouwSamenvatting(KORT, {});
  assert.strictEqual(nieuw.bevestigd, false);
  const klopt = bouwSamenvatting(KORT, { samenvatting: { status: 'klopt', opmerking: '', datum: '2026-10-09' } });
  assert.strictEqual(klopt.bevestigd, true);
  assert.strictEqual(klopt.aangepast, false);
  const eigen = KORT.replace('Eigen terras.', 'Eigen tuin.');
  const aangepast = bouwSamenvatting(KORT, { samenvatting: { status: 'aangepast', opmerking: eigen, datum: '2026-10-09' } });
  assert.strictEqual(aangepast.aangepast, true);
  assert.strictEqual(aangepast.regels[2].tekst, 'Eigen tuin.');
  const kapot = bouwSamenvatting(KORT, { samenvatting: { status: 'aangepast', opmerking: 'kapot', datum: '' } });
  assert.strictEqual(kapot.aangepast, false);
  assert.strictEqual(kapot.regels[2].tekst, 'Eigen terras.');
});

test('parseProfiel behandelt een korte regel met herkomst kennisdocument als feit en niet als subkop', () => {
  const kopjes = KOPJES.map((k, i) => `${i + 1}. ${k}`);
  kopjes[7] += '\nPrijzen (alleen intern)\nMinimale bestelwaarde 75 euro (kennisdocument)';
  const secties = parseProfiel(kopjes.join('\n'));
  assert.ok(secties);
  const feit = secties[7].feiten.find((f) => f.tekst.indexOf('Minimale bestelwaarde') === 0);
  assert.ok(feit);
  assert.strictEqual(feit.herkomst.kennisdocument, true);
  assert.strictEqual(feit.intern, true);
});

test('bouwKennisdocument laat concurrenten en prijslijst weg en markeert een tegenstrijdigheid als niet noemen', () => {
  const profiel = [
    '1. Over het bedrijf', 'Het bedrijf verhuurt zalen. (website: /)',
    '2. Doelgroep', 'Voor teams. (website: /)',
    '3. Diensten en aanbod', 'Zaalverhuur. (website: /)',
    '4. Werkgebied en bereikbaarheid', 'Utrecht. (website: /)',
    '5. Schrijfstijl en termen', 'Gebruik je. (website: /)',
    "6. USP's", 'Eigen keuken. (website: /)',
    '7. Vakkennis', 'Catering. (website: /)',
    '8. Geverifieerde feiten en voorwaarden', 'Annuleren kan schriftelijk. (website: /)', 'Prijzen (alleen intern, niet in blogs)', 'Zaal: prijs per dag 295,00. (PDF)',
    '9. Niet beweren en verboden onderwerpen', 'Niet beweren dat parkeren gratis is. (website: /)', 'Website wijkt af van het kennisdocument over de Tipi. (website: /)',
    '10. Concurrenten', 'https://concurrent.nl/ (website: /)'
  ].join('\n');
  const secties = parseProfiel(profiel);
  assert.ok(secties, 'profiel moet parseren');
  const doc = bouwKennisdocument(secties, {});
  assert.ok(doc.includes('Annuleren kan schriftelijk.'));
  assert.ok(doc.includes('Niet beweren dat parkeren gratis is.'));
  assert.ok(!doc.includes('295,00'), 'prijzen horen niet in de blogversie');
  assert.ok(!doc.includes('Prijzen (alleen intern'), 'kop van de prijslijst ook niet');
  assert.ok(!doc.includes('concurrent.nl'), 'concurrenten horen niet in de blogversie');
  assert.ok(!doc.includes('10. Concurrenten'));
  assert.ok(/Onzeker, nog geen keuze gemaakt, niet noemen in blogs: Website wijkt af/.test(doc), 'zonder keuze blijft de melding staan als waarschuwing');
});

const TIPI = 'Website wijkt af van het kennisdocument over de Tipi/Cabin. De website noemt maximaal 8 personen, terwijl het kennisdocument een bezetting van 1 tot 7 personen noemt.';
function profielMetTegenstrijdigheid(melding) {
  return [
    '1. Over het bedrijf', 'Het bedrijf verhuurt zalen. (website: /)',
    '2. Doelgroep', 'Voor teams. (website: /)',
    '3. Diensten en aanbod', 'Zaalverhuur. (website: /)',
    '4. Werkgebied en bereikbaarheid', 'Utrecht. (website: /)',
    '5. Schrijfstijl en termen', 'Gebruik je. (website: /)',
    "6. USP's", 'Eigen keuken. (website: /)',
    '7. Vakkennis', 'Catering. (website: /)',
    '8. Geverifieerde feiten en voorwaarden', 'De Tipi/Cabin heeft een bezetting van 1 tot 7 personen. (PDF)', melding + ' (website: /tipi)',
    '9. Niet beweren en verboden onderwerpen', 'Niet beweren dat parkeren gratis is. (website: /)',
    '10. Concurrenten', 'https://concurrent.nl/ (website: /)'
  ].join('\n');
}

test('leesTegenstrijdigheid haalt onderwerp en beide kanten uit de melding', () => {
  const r = leesTegenstrijdigheid(TIPI);
  assert.strictEqual(r.onderwerp, 'de Tipi/Cabin');
  assert.strictEqual(r.website, 'maximaal 8 personen');
  assert.strictEqual(r.document, 'een bezetting van 1 tot 7 personen');
  assert.strictEqual(r.opties.length, 2);
  assert.strictEqual(r.opties[0].tekst, 'De Tipi/Cabin: maximaal 8 personen (volgens de website).');
  assert.deepStrictEqual(leesTegenstrijdigheid('Website spreekt zichzelf tegen over de prijs.').opties, []);
  assert.strictEqual(r.advies.sleutel, 'website');
  const prijs = leesTegenstrijdigheid('Website wijkt af van het kennisdocument over de dagkaart. De website noemt 25 euro, terwijl het kennisdocument 20 euro noemt.');
  assert.strictEqual(prijs.advies.sleutel, 'niet');
});

test('bouwWeergave toont een open tegenstrijdigheid met keuzes en telt hem als open', () => {
  const secties = parseProfiel(profielMetTegenstrijdigheid(TIPI));
  assert.ok(secties);
  const w = bouwWeergave(secties, {}, { bijgewerkt: '', aantalPaginas: 0 });
  assert.strictEqual(w.tegenstrijdigheden.length, 1);
  assert.strictEqual(w.aantalOpenTegenstrijdigheden, 1);
  const t = w.tegenstrijdigheden[0];
  assert.strictEqual(t.besluit, '');
  assert.strictEqual(t.opties.length, 2);
  const feit = w.secties[7].feiten.find((f) => f.tegenstrijdig);
  assert.ok(feit, 'de melding is als tegenstrijdig gemarkeerd');
});

test('een gekozen kant komt in het Kennisdocument en de melding is niet meer open', () => {
  const secties = parseProfiel(profielMetTegenstrijdigheid(TIPI));
  const id = secties[7].feiten.find((f) => f.tekst.startsWith('Website wijkt af')).id;
  const keuze = leesTegenstrijdigheid(TIPI).opties[0].tekst;
  const beoordelingen = { [id]: { status: 'aangepast', opmerking: keuze, datum: '2026-10-10' } };
  const w = bouwWeergave(secties, beoordelingen, { bijgewerkt: '', aantalPaginas: 0 });
  assert.strictEqual(w.aantalOpenTegenstrijdigheden, 0);
  assert.strictEqual(w.tegenstrijdigheden[0].besluit, 'gekozen');
  assert.strictEqual(w.tegenstrijdigheden[0].keuzeTekst, keuze);
  const doc = bouwKennisdocument(secties, beoordelingen);
  assert.ok(doc.includes('Vastgesteld door de klant, gaat voor op andere vermeldingen: De Tipi/Cabin: maximaal 8 personen (volgens de website).'));
  assert.ok(!doc.includes('Onzeker'), 'er is geen onzeker punt meer');
  assert.ok(!doc.includes('Website wijkt af'));
});

test('niet noemen laat een waarschuwing in het Kennisdocument staan en telt als besloten', () => {
  const secties = parseProfiel(profielMetTegenstrijdigheid(TIPI));
  const id = secties[7].feiten.find((f) => f.tekst.startsWith('Website wijkt af')).id;
  const beoordelingen = { [id]: { status: 'niet_gebruiken', opmerking: '', datum: '2026-10-10' } };
  const w = bouwWeergave(secties, beoordelingen, { bijgewerkt: '', aantalPaginas: 0 });
  assert.strictEqual(w.aantalOpenTegenstrijdigheden, 0);
  assert.strictEqual(w.tegenstrijdigheden[0].besluit, 'niet_noemen');
  const doc = bouwKennisdocument(secties, beoordelingen);
  assert.ok(/Onzeker, de klant koos om dit niet te noemen in blogs: Website wijkt af/.test(doc));
});

test('bouwKennisdocument zet de standaardregels (ligging) onderaan, voor elke klant, een keer', () => {
  const secties = parseProfiel(tekst);
  const doc = bouwKennisdocument(secties, {});
  assert.ok(doc.includes(STANDAARD_REGELS_TITEL));
  STANDAARD_REGELS.forEach((r) => assert.ok(doc.includes(r)));
  assert.equal(doc.split(STANDAARD_REGELS_TITEL).length - 1, 1);
  assert.ok(doc.trimEnd().endsWith(STANDAARD_REGELS[STANDAARD_REGELS.length - 1]));
  assert.ok(doc.startsWith('1. Over het bedrijf'));
});

test('bouwKennisdocument zet goedgekeurde extra regels onderaan, na de standaardregels', () => {
  const secties = parseProfiel(tekst);
  const doc = bouwKennisdocument(secties, {}, ['Regel een.', 'Regel twee.']);
  assert.ok(doc.includes(EXTRA_REGELS_TITEL));
  assert.ok(doc.indexOf(EXTRA_REGELS_TITEL) > doc.indexOf(STANDAARD_REGELS_TITEL));
  assert.ok(doc.trimEnd().endsWith('Regel twee.'));
  assert.ok(!bouwKennisdocument(secties, {}).includes(EXTRA_REGELS_TITEL));
});

test('controleerLengte weigert een te lang antwoord in plaats van het stil af te kappen', () => {
  const m = require('../src/services/merkprofiel');
  // Een antwoord van precies de limiet mag.
  const passend = KORT.replace('Een vergaderlocatie in Utrecht.', 'a'.repeat(m.MAX_KORT_ANTWOORD));
  assert.doesNotThrow(() => m.controleerLengte('samenvatting', passend));
  // Een antwoord van 1 teken te veel geeft een melding met het kopje en de aantallen.
  const teLang = KORT.replace('Een vergaderlocatie in Utrecht.', 'a'.repeat(m.MAX_KORT_ANTWOORD + 1));
  assert.throws(() => m.controleerLengte('samenvatting', teLang), /Wie jullie zijn.*te lang.*600.*601/);
  // Het hele blok mag langer zijn dan 600 tekens zolang elk antwoord binnen de limiet blijft.
  const vijfLang = ['Wie jullie zijn', 'Voor wie jullie er zijn', 'Wat jullie onderscheidt', 'Zo klinken jullie', 'Waar we niet over schrijven'].map((l) => `${l}: ${'b'.repeat(500)}`).join('\n');
  assert.doesNotThrow(() => m.controleerLengte('samenvatting', vijfLang));
  // Leeg (bevestigen zonder tekst) en andere regels.
  assert.doesNotThrow(() => m.controleerLengte('samenvatting', ''));
  assert.doesNotThrow(() => m.controleerLengte('sectie-1', 'x'.repeat(m.MAX_OPMERKING)));
  assert.throws(() => m.controleerLengte('feit-abc', 'x'.repeat(m.MAX_OPMERKING + 1)), /te lang.*1000.*1001/);
});
