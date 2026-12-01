// Vult bij live pagina's zonder livedatum de echte publicatiedatum uit WordPress in (01-12-2026). Dat gaat om pagina's
// van voor die datum en om pagina's die buiten het portaal op Gepubliceerd zijn gezet. Draait bij het starten en daarna
// elke dag, voor alle Pagr. klanten.
const lpNotion = require('./notion');
const wordpress = require('./wordpress');
const { clients } = require('./clients');

async function vulKlant(klant, profile, deps = {}) {
  const notion = deps.notion || lpNotion;
  const wp = deps.wordpress || wordpress;
  const open = (await notion.listPages({ klant, status: 'Gepubliceerd' })).filter((p) => !p.liveDatum && p.wpPaginaId);
  if (!open.length) return 0;
  const datums = await wp.haalLiveDatums({ profile, ids: open.map((p) => p.wpPaginaId) });
  let gevuld = 0;
  for (const p of open) {
    if (!datums[p.wpPaginaId]) continue;
    await notion.setLiveDatum(p.id, datums[p.wpPaginaId]);
    gevuld += 1;
  }
  return gevuld;
}

async function vulAlle(deps = {}) {
  const lijst = deps.clients || clients;
  let totaal = 0;
  for (const [klant, client] of Object.entries(lijst)) {
    try {
      totaal += await vulKlant(klant, client.profile, deps);
    } catch (err) {
      console.warn(`[livedatum] ${klant}: ${err.message}`);
    }
  }
  if (totaal) console.log(`[livedatum] ${totaal} livedatum(s) ingevuld`);
  return totaal;
}

// Na een ronde met ingevulde datums meldt de systeemcheck dat als verbetering (logboek en korte Telegram).
async function vulEnMeld(deps = {}) {
  const aantal = await vulAlle(deps);
  if (aantal > 0) {
    try {
      await (deps.meldVerbetering || require('../services/systeemcheck').meldVerbetering)({
        soort: 'livedatum', component: 'publicatie',
        tekst: aantal === 1 ? 'Van 1 live pagina is de ontbrekende livedatum ingevuld' : `Van ${aantal} live pagina's is de ontbrekende livedatum ingevuld`
      });
    } catch (err) {
      console.warn(`[livedatum] melden mislukte: ${err.message}`);
    }
  }
  return aantal;
}

function start() {
  setTimeout(vulEnMeld, 60 * 1000).unref();
  setInterval(vulEnMeld, 24 * 3600 * 1000).unref();
}

module.exports = { vulKlant, vulAlle, vulEnMeld, start };
