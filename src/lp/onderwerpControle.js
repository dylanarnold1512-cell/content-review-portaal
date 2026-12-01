// Gedeelde onderwerpcontrole (kannibalisatie, laag 1). Voor een nieuw onderwerp of een nieuwe pagina vraagt het portaal
// aan de n8n workflow "BA - Shared - Onderwerpcontrole" of er al een blog of pagina is die hetzelfde zoekt.
// Uitkomst per onderwerp: ok, andere_invalshoek, update_bestaande of afvallen.
//
// Een fout of time-out in de controle mag het plan nooit blokkeren: dan geven we null terug en gaat het plan door
// zoals voorheen. De n8n workflow valt zelf ook terug op een woordcontrole als de AI niet antwoordt.

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const CONTROLE_PAD = process.env.N8N_ONDERWERPCONTROLE_PATH || 'onderwerpcontrole-7f3a9c2e41b8d605';

// Bestaande inhoud van een klant als lijst voor de controle: pagina's (met dienst en plaats) en blogs (titel en url).
function bouwBestaand({ paginas = [], blogs = [] } = {}) {
  const uit = [];
  (paginas || []).forEach((p) => {
    if (!p || !p.titel) return;
    const inv = p.invoer || {};
    const dienst = inv.dienstFocus || inv.dienst || inv.onderwerp || '';
    const hoofd = [dienst, inv.plaatsnaam].filter(Boolean).join(' ').trim();
    uit.push({ soort: 'pagina', titel: String(p.titel), hoofdkeyword: hoofd, url: p.url || '' });
  });
  (blogs || []).forEach((b) => {
    const titel = (b && (b.titel || b.label)) || '';
    if (!titel) return;
    uit.push({ soort: 'blog', titel: String(titel), hoofdkeyword: '', url: b.url || '' });
  });
  return uit;
}

// Geeft een lijst { index, uitkomst, overlapt_met, reden, voorstel_invalshoek } of null als de controle niet lukte.
async function controleerOnderwerpen({ klantNaam, producten = 'Blogr. en Pagr.', kandidaten, bestaand, fetchFn = globalThis.fetch }) {
  if (!Array.isArray(kandidaten) || !kandidaten.length) return [];
  try {
    const res = await fetchFn(`${N8N_BASE_URL}/webhook/${CONTROLE_PAD}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: klantNaam || '', taal: 'nl', producten, kandidaten, bestaand: bestaand || [] }),
      signal: AbortSignal.timeout(120000)
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data && data.resultaten) ? data.resultaten : null;
  } catch (err) {
    console.error('Onderwerpcontrole mislukt:', err.message);
    return null;
  }
}

module.exports = { bouwBestaand, controleerOnderwerpen };
