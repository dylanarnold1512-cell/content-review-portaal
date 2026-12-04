// Regelcheck voor het ideeën tabblad (bloggenerator voor de klant).
// Pure functies: geen netwerk, geen Notion. Het portaal geeft de bestaande blogs van de klant mee
// (zelfde vorm als notion.listAllPages) en krijgt terug of een idee gegenereerd mag worden.
//
// Sloten (besluit Dylan 4 december 2026):
//  1. Tegoed: standaard 1 ideeblog per week per klant.
//  2. Maximaal 1 ideeblog tegelijk open (In generatie of Ter review).
//  3. Weekplafond voor alle blogs samen (standaard 2 per week).
//  4. Nooit twee blogs op dezelfde dag en minimale afstand tot de buurblogs (standaard 3 dagen).
//  5. Kannibalisatie: zelfde hoofdzoekwoord is geblokkeerd, sterke overlap is een waarschuwing.
//  6. Feiten: zonder genoeg feiten geen blog.

const { vergelijkKeywords } = require('./dubbelingen');

const STANDAARD = {
  ideeenPerWeek: 1,
  maxOpenIdeeblogs: 1,
  maxBlogsPerWeek: 2,
  minAfstandDagen: 3,
  minFeitenWoorden: 20
};

// Blogs die niet meetellen voor planning of tegoed.
const GEEN_PLEK = new Set(['Afgewezen', 'Fout', 'Idee']);
const OPEN_STATUSSEN = new Set(['In generatie', 'Ter review']);

function dagStart(datumTekst) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(datumTekst || ''));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function naarDatum(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

const DAG = 24 * 60 * 60 * 1000;

// Maandag van de week (UTC datum) waarin deze dag valt.
function weekStart(ms) {
  const dagNr = (new Date(ms).getUTCDay() + 6) % 7; // maandag = 0
  return ms - dagNr * DAG;
}

function leesInstellingen(opties) {
  const o = opties || {};
  const getal = (waarde, standaard) => {
    const n = parseInt(waarde, 10);
    return Number.isFinite(n) && n >= 0 ? n : standaard;
  };
  return {
    ideeenPerWeek: getal(o.ideeenPerWeek, STANDAARD.ideeenPerWeek),
    maxOpenIdeeblogs: getal(o.maxOpenIdeeblogs, STANDAARD.maxOpenIdeeblogs),
    maxBlogsPerWeek: getal(o.maxBlogsPerWeek, STANDAARD.maxBlogsPerWeek),
    minAfstandDagen: getal(o.minAfstandDagen, STANDAARD.minAfstandDagen),
    minFeitenWoorden: getal(o.minFeitenWoorden, STANDAARD.minFeitenWoorden)
  };
}

function telWoorden(tekst) {
  return String(tekst || '').trim().split(/\s+/).filter(Boolean).length;
}

// Blogs die een dag bezetten: alles met een publicatiedatum dat niet afgewezen, mislukt of nog een kaal idee is.
function bezetteBlogs(items) {
  return (items || []).filter((it) => !GEEN_PLEK.has(it.status) && dagStart(it.publicatiedatum) !== null);
}

// Geeft de reden waarom een dag niet kan, of null als de dag vrij is.
function redenDagBezet(datumMs, bezet, instellingen) {
  const week = weekStart(datumMs);
  let inWeek = 0;
  for (const it of bezet) {
    const ms = dagStart(it.publicatiedatum);
    if (ms === datumMs) return { code: 'zelfde_dag', blog: it };
    if (Math.abs(ms - datumMs) < instellingen.minAfstandDagen * DAG) return { code: 'te_dichtbij', blog: it };
    if (weekStart(ms) === week) inWeek++;
  }
  if (inWeek >= instellingen.maxBlogsPerWeek) return { code: 'week_vol' };
  return null;
}

function vindVrijeDag(vanafMs, bezet, instellingen, maxDagen) {
  for (let i = 0; i <= (maxDagen || 90); i++) {
    const ms = vanafMs + i * DAG;
    if (!redenDagBezet(ms, bezet, instellingen)) return naarDatum(ms);
  }
  return null;
}

function datumNl(datumTekst) {
  const ms = dagStart(datumTekst);
  if (ms === null) return String(datumTekst || '');
  const maanden = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const d = new Date(ms);
  return d.getUTCDate() + ' ' + maanden[d.getUTCMonth()];
}

// invoer: { nu: Date|ISO, idee: { titel, hoofdkeyword, feiten, gewenstDatum }, items: [...], instellingen: {...} }
// uitkomst: { ok, blokkades: [{ code, melding }], waarschuwingen: [{ code, melding, blogs }], voorstelDatum }
function controleerIdee(invoer) {
  const inv = invoer || {};
  const idee = inv.idee || {};
  const items = inv.items || [];
  const inst = leesInstellingen(inv.instellingen);
  const nuMs = dagStart(naarDatum(new Date(inv.nu || Date.now()).getTime()));
  const blokkades = [];
  const waarschuwingen = [];

  // 6. Feiten
  if (!String(idee.titel || '').trim()) {
    blokkades.push({ code: 'onderwerp_leeg', melding: 'Vul in waarover de blog moet gaan.' });
  }
  if (telWoorden(idee.feiten) < inst.minFeitenWoorden) {
    blokkades.push({
      code: 'te_weinig_feiten',
      melding: 'Geef iets meer informatie. We schrijven alleen over wat jij ons vertelt, dus hoe meer feiten, hoe beter de blog wordt. Denk aan data, prijzen, wat er gebeurt en voor wie.'
    });
  }

  // 1. Tegoed per week (ISO week, maandag tot zondag), gemeten op wanneer het idee is aangemaakt.
  const dezeWeek = weekStart(nuMs);
  const ideeblogs = items.filter((it) => it.vanKlant && it.status !== 'Fout');
  const dezeWeekAantal = ideeblogs.filter((it) => {
    const ms = dagStart(it.gemaaktOp);
    return ms !== null && weekStart(ms) === dezeWeek;
  }).length;
  if (dezeWeekAantal >= inst.ideeenPerWeek) {
    blokkades.push({
      code: 'tegoed_op',
      melding: 'Je hebt deze week al ' + (dezeWeekAantal === 1 ? 'een blog' : dezeWeekAantal + ' blogs') + ' laten maken. Je kunt er ' + (inst.ideeenPerWeek === 1 ? 'een' : inst.ideeenPerWeek) + ' per week laten maken. Vanaf maandag kun je weer een nieuwe aanvragen.'
    });
  }

  // 2. Maximaal aantal open ideeblogs
  const open = ideeblogs.filter((it) => OPEN_STATUSSEN.has(it.status));
  if (open.length >= inst.maxOpenIdeeblogs) {
    blokkades.push({
      code: 'nog_open',
      melding: 'Je hebt nog een blog die op jouw beoordeling wacht: "' + (open[0].titel || 'zonder titel') + '". Keur die eerst goed of geef feedback, daarna kun je een nieuwe aanvragen.'
    });
  }

  // 3 en 4. Datum: zelfde dag, afstand, weekplafond
  const bezet = bezetteBlogs(items);
  const gewenstMs = dagStart(idee.gewenstDatum);
  let voorstelDatum = null;
  if (gewenstMs === null) {
    blokkades.push({ code: 'datum_ontbreekt', melding: 'Kies een datum waarop de blog live mag.' });
  } else if (gewenstMs < Math.max(nuMs, dagStart(inv.vroegsteDatum) || 0)) {
    const vroegst = Math.max(nuMs, dagStart(inv.vroegsteDatum) || 0);
    blokkades.push({ code: 'datum_verleden', melding: vroegst === nuMs ? 'Kies een datum vanaf vandaag.' : 'Kies een datum vanaf ' + datumNl(naarDatum(vroegst)) + '.' });
  } else {
    const reden = redenDagBezet(gewenstMs, bezet, inst);
    if (reden) {
      voorstelDatum = vindVrijeDag(gewenstMs, bezet, inst);
      const uitleg = {
        zelfde_dag: 'Op die dag staat al een blog gepland.',
        te_dichtbij: 'Er staat al een blog op ' + (reden.blog ? datumNl(reden.blog.publicatiedatum) : 'een dag er vlak naast') + '. Tussen twee blogs moeten minstens ' + inst.minAfstandDagen + ' dagen zitten.',
        week_vol: 'In die week staan al ' + inst.maxBlogsPerWeek + ' blogs. Meer dan dat past niet in een week.'
      }[reden.code];
      blokkades.push({
        code: reden.code,
        melding: uitleg + (voorstelDatum ? ' De eerstvolgende vrije dag is ' + datumNl(voorstelDatum) + '.' : ' Er is de komende tijd geen vrije dag.'),
        voorstelDatum
      });
    }
  }

  // 5. Kannibalisatie op hoofdzoekwoord en onderwerp
  const zoekwoord = String(idee.hoofdkeyword || '').trim();
  const bestaand = items.filter((it) => !['Afgewezen', 'Fout'].includes(it.status));
  const zelfde = [];
  const deels = [];
  for (const it of bestaand) {
    const redenen = [];
    if (zoekwoord && it.mainKeyword) redenen.push(vergelijkKeywords(zoekwoord, it.mainKeyword));
    if (idee.titel && it.titel) redenen.push(vergelijkKeywords(idee.titel, it.titel));
    if (idee.titel && it.mainKeyword) redenen.push(vergelijkKeywords(idee.titel, it.mainKeyword));
    if (redenen.includes('zelfde')) zelfde.push(it);
    else if (redenen.includes('deels')) deels.push(it);
  }
  if (zelfde.length) {
    const b = zelfde[0];
    blokkades.push({
      code: 'zelfde_onderwerp',
      melding: 'Hier bestaat al een blog over: "' + (b.titel || b.mainKeyword) + '"' + (b.publicatiedatum ? ' (' + datumNl(b.publicatiedatum) + ')' : '') + '. Twee blogs over hetzelfde onderwerp werken elkaar tegen in Google. Kies een andere invalshoek.',
      blogs: zelfde.map((x) => ({ id: x.id, titel: x.titel, publicatiedatum: x.publicatiedatum }))
    });
  } else if (deels.length) {
    const b = deels[0];
    waarschuwingen.push({
      code: 'lijkt_op_bestaand',
      melding: 'Dit lijkt op een bestaande blog: "' + (b.titel || b.mainKeyword) + '"' + (b.publicatiedatum ? ' (' + datumNl(b.publicatiedatum) + ')' : '') + '. Kies een andere invalshoek, of zet door als het echt om iets anders gaat.',
      blogs: deels.map((x) => ({ id: x.id, titel: x.titel, publicatiedatum: x.publicatiedatum }))
    });
  }

  return { ok: blokkades.length === 0, blokkades, waarschuwingen, voorstelDatum };
}

// Voor de klant, bovenaan het tabblad: hoeveel eigen blogs kan er nog gemaakt worden en zo niet, waarom niet.
// Gebruikt dezelfde tellingen als controleerIdee, zodat de melding en de echte controle nooit uit elkaar lopen.
function tegoed(invoer) {
  const inv = invoer || {};
  const inst = leesInstellingen(inv.instellingen);
  const nuMs = dagStart(naarDatum(new Date(inv.nu || Date.now()).getTime()));
  const dezeWeek = weekStart(nuMs);
  const ideeblogs = (inv.items || []).filter((it) => it.vanKlant && it.status !== 'Fout');
  const gebruikt = ideeblogs.filter((it) => {
    const ms = dagStart(it.gemaaktOp);
    return ms !== null && weekStart(ms) === dezeWeek;
  }).length;
  const open = ideeblogs.filter((it) => OPEN_STATUSSEN.has(it.status));
  const over = Math.max(0, inst.ideeenPerWeek - gebruikt);
  let reden = null;
  if (open.length >= inst.maxOpenIdeeblogs) reden = 'nog_open';
  else if (over === 0) reden = 'tegoed_op';
  return {
    perWeek: inst.ideeenPerWeek,
    gebruikt,
    over,
    magNu: reden === null,
    reden,
    openTitel: reden === 'nog_open' ? (open[0].titel || '') : '',
    volgendeWeek: naarDatum(dezeWeek + 7 * DAG)
  };
}

// Voor de agenda in het portaal: per dag of hij vrij is, met reden als hij bezet is.
function dagenOverzicht(invoer) {
  const inv = invoer || {};
  const inst = leesInstellingen(inv.instellingen);
  const bezet = bezetteBlogs(inv.items);
  const nuMs = dagStart(naarDatum(new Date(inv.nu || Date.now()).getTime()));
  const aantal = Math.min(Math.max(parseInt(inv.aantalDagen, 10) || 60, 1), 120);
  const dagen = [];
  for (let i = 0; i < aantal; i++) {
    const ms = nuMs + i * DAG;
    const vroegst = dagStart(inv.vroegsteDatum) || 0;
    const reden = ms < vroegst ? { code: 'te_vroeg' } : redenDagBezet(ms, bezet, inst);
    dagen.push({ datum: naarDatum(ms), vrij: !reden, reden: reden ? reden.code : null });
  }
  return dagen;
}

module.exports = { STANDAARD, controleerIdee, tegoed, dagenOverzicht, leesInstellingen, vindVrijeDag, weekStart, dagStart };
