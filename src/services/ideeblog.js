// Ideeblog (bloggenerator voor de klant): gegevens ophalen, regels toepassen en het idee klaarzetten voor generatie.
// De regels zelf staan in ideeRegels.js. Afhankelijkheden zijn injecteerbaar voor tests.
//
// Hoe een ideeblog gegenereerd wordt: het portaal maakt een Notion regel met status Gepland en als
// publicatiedatum de gekozen datum. De Shared Blog Generatie pakt die regel op die dag, zoals elke geplande blog.
// De feiten van de klant staan in de n8n tabel ideeblog_feiten en worden door Bronnen Zoeken aan de prompt gegeven.

const regels = require('./ideeRegels');

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const FEITEN_TABEL_ID = process.env.N8N_IDEEBLOG_FEITEN_TABLE_ID || 'yVgGeE6NzZ7RjKZh';
const MELDING_CHAT = '-5035430754';

function instellingenUitRij(rij) {
  const r = rij || {};
  return regels.leesInstellingen({
    ideeenPerWeek: r.ideeen_per_week,
    maxOpenIdeeblogs: r.ideeblog_max_open,
    maxBlogsPerWeek: r.blogs_max_per_week,
    minAfstandDagen: r.blog_min_afstand_dagen
  });
}

// Schrijven vanaf vandaag kan alleen als de generatie meerdere keren per dag draait (IDEEBLOG_DIRECT=ja).
function vroegsteDatum(nu, env) {
  const vandaag = new Date(nu).toISOString().slice(0, 10);
  if (String((env || process.env).IDEEBLOG_DIRECT || '').toLowerCase() === 'ja') return vandaag;
  return new Date(new Date(vandaag + 'T00:00:00Z').getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
}

async function laadContext(clientId, naam, deps) {
  const items = await deps.lijstBlogs(clientId);
  let rij = null;
  try { rij = await deps.zoekRij(clientId, naam); } catch (e) { /* standaard instellingen */ }
  return { items, instellingen: instellingenUitRij(rij) };
}

async function dagen(clientId, naam, deps, nu) {
  const { items, instellingen } = await laadContext(clientId, naam, deps);
  return {
    dagen: regels.dagenOverzicht({ nu, items, instellingen, aantalDagen: 75, vroegsteDatum: vroegsteDatum(nu) }),
    instellingen,
    tegoed: regels.tegoed({ nu, items, instellingen }),
    vroegsteDatum: vroegsteDatum(nu)
  };
}

async function controle(clientId, naam, idee, deps, nu) {
  const { items, instellingen } = await laadContext(clientId, naam, deps);
  return regels.controleerIdee({ nu, idee, items, instellingen, vroegsteDatum: vroegsteDatum(nu) });
}

function maakSlug(titel) {
  let s = String(titel || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-');
  if (s.length > 60) {
    const cut = s.slice(0, 61);
    const i = cut.lastIndexOf('-');
    s = i > 30 ? cut.slice(0, i) : s.slice(0, 60);
  }
  return s.replace(/^-+|-+$/g, '') || 'idee';
}

// Zonder opgegeven zoekwoord gebruiken we de titel zonder lidwoorden. Zoekdata komt in een volgende stap.
function afgeleidKeyword(titel) {
  return String(titel || '').replace(/[:?!|].*$/, '').replace(/\b(een|de|het|je|jouw|jullie|onze|uw)\b/gi, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
}

// Controleert opnieuw en zet het idee klaar. Geeft { ok:false, ...uitkomst } terug als een regel het tegenhoudt.
async function maak(clientId, naam, idee, deps, nu) {
  const uitkomst = await controle(clientId, naam, idee, deps, nu);
  if (!uitkomst.ok) return { ok: false, ...uitkomst };
  const titel = String(idee.titel).trim();
  const hoofdkeyword = String(idee.hoofdkeyword || '').trim() || afgeleidKeyword(titel);
  const pagina = await deps.maakPagina(clientId, {
    titel,
    hoofdkeyword,
    slug: maakSlug(titel),
    feiten: String(idee.feiten).trim(),
    datum: idee.gewenstDatum
  });
  let feitenOpgeslagen = true;
  try {
    await deps.bewaarFeiten({ klant: naam, titel, page_id: pagina.id, feiten: String(idee.feiten).trim(), live_vanaf: idee.gewenstDatum, gemaakt_op: new Date(nu).toISOString() });
  } catch (err) {
    feitenOpgeslagen = false;
    console.error('Feiten van ideeblog niet opgeslagen:', err.message);
  }
  try {
    await deps.stuurMelding(MELDING_CHAT, meldingTekst(naam, titel, hoofdkeyword, idee, uitkomst, feitenOpgeslagen));
  } catch (err) {
    console.error('Melding ideeblog mislukt:', err.message);
  }
  // Staat de blog voor vandaag gepland, dan starten we de generatie meteen in plaats van te wachten op de uurrun.
  let direct = false;
  if (deps.startGeneratie && idee.gewenstDatum === new Date(nu).toISOString().slice(0, 10)) {
    try {
      await deps.startGeneratie();
      direct = true;
    } catch (err) {
      console.error('Directe start van de generatie mislukt, de uurrun pakt hem op:', err.message);
    }
  }
  return { ok: true, id: pagina.id, datum: idee.gewenstDatum, waarschuwingen: uitkomst.waarschuwingen, feitenOpgeslagen, direct };
}

// Mijn ideeën: de ideeblogs van de klant. Alleen wat nog op Gepland staat kan de klant wijzigen of intrekken.
async function lijst(clientId, deps) {
  const items = await deps.lijstBlogs(clientId);
  return items
    .filter((it) => it.vanKlant)
    .map((it) => ({
      id: it.id,
      titel: it.titel,
      status: it.status,
      datum: it.publicatiedatum,
      feiten: it.status === deps.statusGepland ? it.opmerkingenKlant : '',
      kanWijzigen: it.status === deps.statusGepland
    }))
    .sort((a, b) => String(b.datum || '').localeCompare(String(a.datum || '')));
}

function telWoordenTekst(t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; }

async function wijzig(clientId, naam, pageId, idee, deps) {
  const huidig = await deps.leesIdeeblog(clientId, pageId);
  if (!huidig || !huidig.gepland) return { ok: false, fout: 'Dit idee kan niet meer gewijzigd worden. De blog is al in de maak of klaar.' };
  const titel = String(idee.titel || '').trim();
  const feiten = String(idee.feiten || '').trim();
  const { instellingen } = await laadContext(clientId, naam, deps);
  if (!titel) return { ok: false, fout: 'Vul in waarover de blog moet gaan.' };
  if (telWoordenTekst(feiten) < instellingen.minFeitenWoorden) {
    return { ok: false, fout: 'Geef iets meer informatie. We schrijven alleen over wat jij ons vertelt.' };
  }
  await deps.pasPagina(clientId, pageId, { titel, slug: maakSlug(titel), feiten });
  let feitenOpgeslagen = true;
  try {
    await deps.werkFeitenBij({ page_id: pageId, titel, feiten });
  } catch (err) {
    feitenOpgeslagen = false;
    console.error('Feiten van ideeblog niet bijgewerkt:', err.message);
  }
  try {
    await deps.stuurMelding(MELDING_CHAT, '<b>Ideeblog gewijzigd door de klant</b> (' + String(naam).replace(/[&<>]/g, '') + ')\n\n' + String(titel).replace(/[&<>]/g, '') + (feitenOpgeslagen ? '' : '\n\nLet op: de feiten in de n8n tabel konden niet worden bijgewerkt.'));
  } catch (err) { console.error('Melding wijziging mislukt:', err.message); }
  return { ok: true, feitenOpgeslagen };
}

async function trekIn(clientId, naam, pageId, deps) {
  const huidig = await deps.leesIdeeblog(clientId, pageId);
  if (!huidig || !huidig.gepland) return { ok: false, fout: 'Dit idee kan niet meer ingetrokken worden. De blog is al in de maak of klaar.' };
  await deps.archiveerPagina(clientId, pageId);
  try { await deps.verwijderFeiten(pageId); } catch (err) { console.error('Feiten van ideeblog niet verwijderd:', err.message); }
  try {
    await deps.stuurMelding(MELDING_CHAT, '<b>Ideeblog ingetrokken door de klant</b> (' + String(naam).replace(/[&<>]/g, '') + ')\n\n' + String(huidig.item.titel).replace(/[&<>]/g, ''));
  } catch (err) { console.error('Melding intrekken mislukt:', err.message); }
  return { ok: true };
}

function meldingTekst(naam, titel, hoofdkeyword, idee, uitkomst, feitenOpgeslagen) {
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const regelsTekst = [
    '<b>Nieuw ideeblog aangedragen</b> (' + esc(naam) + ')',
    '',
    esc(titel),
    'Hoofdzoekwoord: ' + esc(hoofdkeyword),
    'Wordt geschreven op: ' + esc(idee.gewenstDatum),
    '',
    'Feiten van de klant:',
    esc(String(idee.feiten).slice(0, 700))
  ];
  if (uitkomst.waarschuwingen && uitkomst.waarschuwingen.length) {
    regelsTekst.push('', 'Let op, de klant zette door ondanks: ' + esc(uitkomst.waarschuwingen.map((w) => w.melding).join(' ')));
  }
  if (!feitenOpgeslagen) regelsTekst.push('', 'Let op: de feiten konden niet in de n8n tabel worden gezet. De blog krijgt ze dan niet mee.');
  return regelsTekst.join('\n');
}

function echteDeps(notionService, workflowGegevensService, fetchFn = fetch) {
  return {
    lijstBlogs: (id) => notionService.listAllPages(id),
    zoekRij: (id, naam) => workflowGegevensService.zoekRij(id, naam),
    maakPagina: (id, data) => notionService.createIdeeblog(id, data),
    bewaarFeiten: async (rij) => {
      const key = process.env.N8N_API_KEY;
      if (!key) throw new Error('N8N_API_KEY is niet gezet');
      const res = await fetchFn(`${N8N_BASE_URL}/api/v1/data-tables/${FEITEN_TABEL_ID}/rows`, {
        method: 'POST',
        headers: { 'X-N8N-API-KEY': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [rij], returnType: 'count' }),
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) throw new Error('n8n tabel gaf ' + res.status);
    },
    startGeneratie: async () => {
      const pad = process.env.IDEEBLOG_START_PAD;
      if (!pad) throw new Error('IDEEBLOG_START_PAD is niet gezet');
      const res = await fetchFn(`${N8N_BASE_URL}/webhook/${pad}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error('n8n webhook gaf ' + res.status);
    },
    statusGepland: 'Gepland',
    leesIdeeblog: (id, pageId) => notionService.leesIdeeblog(id, pageId),
    pasPagina: (id, pageId, data) => notionService.updateIdeeblog(id, pageId, data),
    archiveerPagina: (id, pageId) => notionService.archiveerIdeeblog(id, pageId),
    werkFeitenBij: async ({ page_id, titel, feiten }) => {
      const key = process.env.N8N_API_KEY;
      if (!key) throw new Error('N8N_API_KEY is niet gezet');
      const res = await fetchFn(`${N8N_BASE_URL}/api/v1/data-tables/${FEITEN_TABEL_ID}/rows/update`, {
        method: 'PATCH',
        headers: { 'X-N8N-API-KEY': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter: { type: 'and', filters: [{ columnName: 'page_id', condition: 'eq', value: page_id }] }, data: { titel, feiten }, returnData: false }),
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) throw new Error('n8n tabel gaf ' + res.status);
    },
    verwijderFeiten: async (pageId) => {
      const key = process.env.N8N_API_KEY;
      if (!key) throw new Error('N8N_API_KEY is niet gezet');
      const filter = encodeURIComponent(JSON.stringify({ type: 'and', filters: [{ columnName: 'page_id', condition: 'eq', value: pageId }] }));
      const res = await fetchFn(`${N8N_BASE_URL}/api/v1/data-tables/${FEITEN_TABEL_ID}/rows/delete?filter=${filter}`, {
        method: 'DELETE',
        headers: { 'X-N8N-API-KEY': key },
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) throw new Error('n8n tabel gaf ' + res.status);
    },
    stuurMelding: async (chatId, message) => {
      await fetchFn(`${N8N_BASE_URL}/webhook/stuur-telegram`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message }),
        signal: AbortSignal.timeout(15000)
      });
    }
  };
}

module.exports = { lijst, wijzig, trekIn, dagen, controle, maak, instellingenUitRij, vroegsteDatum, maakSlug, afgeleidKeyword, echteDeps };
