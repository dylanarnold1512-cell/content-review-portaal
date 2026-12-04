// Haalt de gegevens voor de ideeblog regelcheck op (blogs uit Notion, instellingen uit de Clients rij)
// en roept de pure regels in ideeRegels.js aan. De afhankelijkheden zijn injecteerbaar voor tests.

const regels = require('./ideeRegels');

function instellingenUitRij(rij) {
  const r = rij || {};
  return regels.leesInstellingen({
    ideeenPerWeek: r.ideeen_per_week,
    maxOpenIdeeblogs: r.ideeblog_max_open,
    maxBlogsPerWeek: r.blogs_max_per_week,
    minAfstandDagen: r.blog_min_afstand_dagen
  });
}

async function laadContext(clientId, naam, deps) {
  const items = await deps.lijstBlogs(clientId);
  let rij = null;
  try { rij = await deps.zoekRij(clientId, naam); } catch (e) { /* standaard instellingen */ }
  return { items, instellingen: instellingenUitRij(rij) };
}

async function dagen(clientId, naam, deps, nu) {
  const { items, instellingen } = await laadContext(clientId, naam, deps);
  return { dagen: regels.dagenOverzicht({ nu, items, instellingen, aantalDagen: 75 }), instellingen };
}

async function controle(clientId, naam, idee, deps, nu) {
  const { items, instellingen } = await laadContext(clientId, naam, deps);
  return regels.controleerIdee({ nu, idee, items, instellingen });
}

module.exports = { dagen, controle, instellingenUitRij };
