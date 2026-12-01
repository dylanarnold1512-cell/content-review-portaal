// Eigen bewijs per klant (1-12-2026, fase 3).
//
// Tot nu toe was een onderdeel van een klant groen zolang de cockpit niets rood of oranje meldde. Dat is stilte, en stilte
// is nooit groen. Hier meten we per klant of er echt recente data ligt:
//   Prestaties: heeft de klant een actieve databron, dan moet Prestaties Overzicht recent zijn bijgewerkt.
//   AI meting: staat ai_meting aan, dan moet ai_samenvatting een rij van de laatste week hebben.
// Ontbreekt de data helemaal dan is het oranje (kan nog komen), is de data oud dan oranje of rood.
//
// Links blijft gebaseerd op de wekelijkse Linkbeheer run en de blogsignalen: daar bestaat geen tabel per klant.

const DAG = 24 * 60 * 60 * 1000;

const TABELLEN = {
  clients: process.env.N8N_CLIENTS_TABLE_ID || '42vYfT6ktan72bpa',
  databronnen: process.env.N8N_DATABRONNEN_TABLE_ID || 'Pqw248hvxDfG5y8E',
  overzicht: process.env.N8N_PRESTATIES_OVERZICHT_TABLE_ID || 'caOsvqDNlG79IjTA',
  aiSamenvatting: process.env.N8N_AI_SAMENVATTING_TABLE_ID || 'PO71b1z9NwtgTFoO'
};

// Grenzen in dagen: tot oranjeVanaf is het groen, daarna oranje, vanaf roodVanaf rood.
const PRESTATIES = { oranjeVanaf: 3, roodVanaf: 7 };
const AI_METING = { oranjeVanaf: 9, roodVanaf: 16 };

function sleutelNaam(naam) {
  return String(naam || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function zelfde(a, b) {
  const x = sleutelNaam(a);
  return x !== '' && x === sleutelNaam(b);
}

function tijd(waarde) {
  const t = Date.parse(String(waarde || ''));
  return Number.isFinite(t) ? t : null;
}

function jongste(rijen, velden) {
  let beste = null;
  for (const r of rijen) {
    for (const v of velden) {
      const t = tijd(r && r[v]);
      if (t !== null && (beste === null || t > beste)) beste = t;
    }
  }
  return beste;
}

function dagenTekst(dagen) {
  if (dagen < 1) return 'vandaag';
  return dagen === 1 ? '1 dag geleden' : `${dagen} dagen geleden`;
}

// Pure beoordeling van hoe oud de laatste data is.
function beoordeelVerseData({ laatste, grenzen, naam, nu = Date.now() }) {
  if (laatste === null || laatste === undefined) {
    return { kleur: 'oranje', tekst: `${naam}: er is nog geen data van deze klant gevonden` };
  }
  const dagen = Math.floor((nu - laatste) / DAG);
  if (dagen >= grenzen.roodVanaf) return { kleur: 'rood', tekst: `${naam}: laatste data is ${dagenTekst(dagen)}` };
  if (dagen >= grenzen.oranjeVanaf) return { kleur: 'oranje', tekst: `${naam}: laatste data is ${dagenTekst(dagen)}` };
  return { kleur: 'groen', tekst: `${naam}: laatste data is ${dagenTekst(dagen)}` };
}

function actiefRij(r) {
  const s = String((r && r.status) || '').trim().toLowerCase();
  return s !== 'gepauzeerd' && s !== 'beëindigd' && s !== 'beeindigd';
}

// Bepaalt per klant welke onderdelen bewezen moeten worden en wat de uitkomst is.
// klanten: [{ id, naam }]. tabellen: { clients, databronnen, overzicht, aiSamenvatting } (rijen) of een fout per tabel in fouten.
function beoordeelKlanten({ klanten, tabellen, fouten = {}, nu = Date.now() }) {
  const uit = {};
  for (const k of klanten) {
    const res = {};
    const clientsRij = (tabellen.clients || []).find((r) => String(r.portaal_slug || '').trim() === k.id) || (tabellen.clients || []).find((r) => zelfde(r.client_name, k.naam));

    // Prestaties
    const heeftBron = (tabellen.databronnen || []).some((r) => zelfde(r.client_name, k.naam) && r.actief === true);
    if (fouten.databronnen || fouten.overzicht) {
      if (heeftBron || fouten.databronnen) res.prestaties = { kleur: 'oranje', tekst: `Prestaties kon niet worden gemeten: ${fouten.databronnen || fouten.overzicht}` };
    } else if (heeftBron) {
      const rijen = (tabellen.overzicht || []).filter((r) => zelfde(r.client_name, k.naam));
      res.prestaties = beoordeelVerseData({ laatste: jongste(rijen, ['bijgewerkt']), grenzen: PRESTATIES, naam: 'Prestaties', nu });
    }

    // AI meting
    const aanAi = Boolean(clientsRij && clientsRij.ai_meting === true && actiefRij(clientsRij));
    if (fouten.clients || fouten.aiSamenvatting) {
      if (aanAi || fouten.clients) res.ai_meting = { kleur: 'oranje', tekst: `AI meting kon niet worden gemeten: ${fouten.clients || fouten.aiSamenvatting}` };
    } else if (aanAi) {
      const rijen = (tabellen.aiSamenvatting || []).filter((r) => zelfde(r.klant, k.naam));
      res.ai_meting = beoordeelVerseData({ laatste: jongste(rijen, ['bijgewerkt', 'week_start']), grenzen: AI_METING, naam: 'AI meting', nu });
    }
    uit[k.id] = res;
  }
  return uit;
}

// Legt het bewijs over de onderdelen van een klant heen: de slechtste kleur wint, en bij gelijk blijft de tekst van het bestaande signaal.
function pasBewijsToe(componenten, bewijs, gewicht) {
  return componenten.map((c) => {
    const b = bewijs && bewijs[c.id];
    if (!b || c.kleur === 'uit') return c;
    if ((gewicht[b.kleur] || 0) > (gewicht[c.kleur] || 0)) return { ...c, kleur: b.kleur, tekst: b.tekst };
    if (c.kleur === 'groen' && b.kleur === 'groen') return { ...c, tekst: b.tekst };
    return c;
  });
}

async function leesTabel(tabelId, get) {
  const rijen = [];
  let cursor = '';
  for (let i = 0; i < 20; i++) {
    const data = await get(`/data-tables/${tabelId}/rows?limit=250${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
    rijen.push(...(data.data || []));
    if (!data.nextCursor) break;
    cursor = data.nextCursor;
  }
  return rijen;
}

// Leest de vier tabellen. Een tabel die niet te lezen is geeft een fout in plaats van een lege lijst (stilte is nooit groen).
async function leesBewijsTabellen(get) {
  const tabellen = {};
  const fouten = {};
  await Promise.all(Object.entries(TABELLEN).map(async ([naam, id]) => {
    try { tabellen[naam] = await leesTabel(id, get); } catch (err) { fouten[naam] = err.message; }
  }));
  return { tabellen, fouten };
}

module.exports = {
  PRESTATIES,
  AI_METING,
  beoordeelVerseData,
  beoordeelKlanten,
  pasBewijsToe,
  leesBewijsTabellen,
  zelfde
};
