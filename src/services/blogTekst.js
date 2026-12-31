// Een klant past de tekst van zijn eigen ideeblog aan. De echte tekst staat in het WordPress concept, want de
// publicatie van 11:00 zet dat concept op live. Het portaal komt niet zelf bij WordPress. Het praat met de n8n
// workflow "Klant past blog aan", die het geheim uit de n8n tabel portaal_geheimen controleert.
const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const PAD = 'portaal-blogtekst';

// Alleen een blog van de klant zelf, met een WordPress concept, die nog niet live is.
function magTekstAanpassen(item, config) {
  const sv = (config && config.statusValues) || {};
  if (!item || item.vanKlant !== true || !item.wordpressPostId) return false;
  return item.status === sv.review || item.status === sv.approved;
}

// De foto mag bij elke blog met een concept die nog niet live is, niet alleen bij een eigen idee.
function magFotoWijzigen(item, config, isBeheerder = false) {
  const sv = (config && config.statusValues) || {};
  if (!item || !item.wordpressPostId) return false;
  // Bij een mislukte blog kiest alleen de beheerder een foto, de klant ziet dan de melding dat wij ernaar kijken.
  if (item.status === 'Fout') return isBeheerder === true;
  return item.status === sv.review || item.status === sv.approved;
}

async function roepN8n(klant, body, fetchFn = fetch) {
  const geheim = process.env.N8N_PORTAAL_GEHEIM;
  if (!geheim) throw Object.assign(new Error('Tekst aanpassen is nog niet ingesteld.'), { status: 503 });
  let res;
  try {
    res = await fetchFn(`${N8N_BASE_URL}/webhook/${PAD}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-portaal-geheim': geheim },
      body: JSON.stringify({ klant, ...body }),
      signal: AbortSignal.timeout(60000)
    });
  } catch (err) {
    throw Object.assign(new Error('De blog kon nu niet worden bereikt. Probeer het zo nog eens.'), { status: 502 });
  }
  let json = null;
  try { json = await res.json(); } catch (err) { json = null; }
  if (!res.ok || !json || json.ok === false) {
    const status = res.status >= 400 && res.status < 500 && res.status !== 401 ? res.status : 502;
    throw Object.assign(new Error((json && json.fout) || 'Er ging iets mis bij het opslaan.'), { status });
  }
  return json;
}

const ophalen = (klant, wpPostId, fetchFn) => roepN8n(klant, { actie: 'ophalen', wpPostId }, fetchFn);
const opslaan = (klant, wpPostId, titel, html, fetchFn) => roepN8n(klant, { actie: 'opslaan', wpPostId, titel, html }, fetchFn);

function decodeer(s) {
  return String(s || '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
}

// Inline HTML (links, vet, cursief) naar Notion rich text. Stukken langer dan 1900 tekens worden gesplitst.
function richText(html) {
  const delen = [];
  const voegToe = (tekst, extra) => {
    const t = decodeer(String(tekst || '').replace(/<[^>]+>/g, ''));
    for (let i = 0; i < t.length; i += 1900) {
      const stuk = { type: 'text', text: { content: t.slice(i, i + 1900) } };
      if (extra && extra.link) stuk.text.link = { url: extra.link };
      if (extra && extra.annotations) stuk.annotations = extra.annotations;
      if (stuk.text.content.trim() !== '' || t.length === 0) delen.push(stuk);
    }
  };
  const re = /(<a\b[^>]*>[\s\S]*?<\/a>|<strong>[\s\S]*?<\/strong>|<em>[\s\S]*?<\/em>)/gi;
  for (const seg of String(html || '').split(re)) {
    let m;
    if ((m = seg.match(/^<a\b([^>]*)>([\s\S]*?)<\/a>$/i))) {
      const h = m[1].match(/href="([^"]*)"/i);
      const url = h ? decodeer(h[1]) : '';
      voegToe(m[2], /^https?:\/\//i.test(url) ? { link: url } : null);
    } else if ((m = seg.match(/^<strong>([\s\S]*?)<\/strong>$/i))) voegToe(m[1], { annotations: { bold: true } });
    else if ((m = seg.match(/^<em>([\s\S]*?)<\/em>$/i))) voegToe(m[1], { annotations: { italic: true } });
    else if (seg.trim()) voegToe(seg);
  }
  return delen.length ? delen : [{ type: 'text', text: { content: '' } }];
}

// De opgeslagen HTML als Notion blokken, zodat Notion en het portaal dezelfde tekst tonen als WordPress.
function htmlNaarBlokken(html) {
  const blokken = [];
  const maak = (type, inhoud) => blokken.push({ object: 'block', type, [type]: { rich_text: richText(inhoud) } });
  const re = /<(h2|h3|h4|p|blockquote|ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const tag = m[1].toLowerCase();
    const inhoud = m[2];
    if (tag === 'ul' || tag === 'ol') {
      const li = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let l;
      while ((l = li.exec(inhoud)) !== null) maak(tag === 'ul' ? 'bulleted_list_item' : 'numbered_list_item', l[1]);
    } else if (tag === 'h2') maak('heading_2', inhoud);
    else if (tag === 'h3') maak('heading_3', inhoud);
    else if (tag === 'h4') maak('paragraph', '<strong>' + inhoud + '</strong>');
    else if (tag === 'blockquote') maak('quote', inhoud);
    else if (decodeer(inhoud.replace(/<[^>]+>/g, '')).trim()) maak('paragraph', inhoud);
  }
  return blokken;
}

const foto = (klant, wpPostId, fetchFn) => roepN8n(klant, { actie: 'foto', wpPostId }, fetchFn);
const fotoZet = (klant, wpPostId, inv, fetchFn) => roepN8n(klant, { actie: 'fotoZet', wpPostId, dataBase64: inv.dataBase64, mime: inv.mime, bestandsnaam: inv.bestandsnaam, alt: inv.alt }, fetchFn);

// Stockfoto's die door de AI controle zijn gekomen (workflow "Stockfoto met controle").
const stockZoek = (klant, wpPostId, titel, fetchFn) => roepN8n(klant, { actie: 'stockZoek', wpPostId, titel }, fetchFn);

// Alleen foto's van de stockdienst zelf worden opgehaald, nooit een willekeurig adres.
const STOCK_ADRES = /^https:\/\/pixabay\.com\/get\/[A-Za-z0-9_.-]+$/;
async function haalStock(url, fetchFn = fetch) {
  if (!STOCK_ADRES.test(String(url || ''))) throw Object.assign(new Error('Deze foto kan niet worden gebruikt.'), { status: 400 });
  const fout = () => Object.assign(new Error('De foto kon niet worden opgehaald. Zoek opnieuw.'), { status: 502 });
  let res;
  try { res = await fetchFn(url, { signal: AbortSignal.timeout(30000) }); } catch (err) { throw fout(); }
  if (!res.ok) throw fout();
  const mime = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw fout();
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, mime };
}

module.exports = { magTekstAanpassen, magFotoWijzigen, stockZoek, haalStock, ophalen, opslaan, foto, fotoZet, htmlNaarBlokken, richText };
