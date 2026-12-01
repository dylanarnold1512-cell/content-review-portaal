// De klantenlijst voor het scherm "Rapportages in een keer". De bron is de n8n tabel "Rapport Klantenlijst"
// (organisatie, klant, volgorde, actief). Staat de tabel leeg of is n8n niet bereikbaar, dan geldt de lijst uit
// src/config/rapportStart.js. Het n8n formulier blijft de plek waar een klant echt gekozen wordt, dus het portaal
// vergelijkt de tabel met de keuzelijst van het formulier en meldt verschillen.

const { ORGANISATIES } = require('../config/rapportStart');

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const TABLE_ID = process.env.N8N_RAPPORT_KLANTENLIJST_TABLE_ID || 'Natl3CDalIGkaipQ';

function getApiKey() {
  const key = process.env.N8N_API_KEY;
  if (!key) throw new Error('N8N_API_KEY is niet gezet, het portaal kan niet bij n8n.');
  return key;
}

async function n8nGet(pad) {
  const res = await fetch(`${N8N_BASE_URL}/api/v1${pad}`, { headers: { 'X-N8N-API-KEY': getApiKey(), 'Content-Type': 'application/json' } });
  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (err) { /* geen json */ }
  if (!res.ok) throw new Error(`n8n gaf een fout (${res.status}): ${data.message || raw.slice(0, 200)}`);
  return data;
}

// { organisatieId: [klant, ...] } uit de tabel, in volgorde, alleen actieve klanten. Null als de tabel leeg of onbereikbaar is.
async function uitTabel() {
  try {
    const data = await n8nGet(`/data-tables/${TABLE_ID}/rows?limit=250`);
    const rijen = (data.data || []).filter((r) => r && r.organisatie && r.klant);
    if (!rijen.length) return null;
    const uit = {};
    rijen.filter((r) => r.actief !== false).sort((a, b) => Number(a.volgorde || 0) - Number(b.volgorde || 0)).forEach((r) => {
      (uit[r.organisatie] = uit[r.organisatie] || []);
      if (!uit[r.organisatie].includes(r.klant)) uit[r.organisatie].push(r.klant);
    });
    return uit;
  } catch (err) {
    return null;
  }
}

// De klanten per organisatie, met de bron erbij.
async function klantenPerOrganisatie() {
  const tabel = await uitTabel();
  const uit = {};
  ORGANISATIES.forEach((o) => { uit[o.id] = tabel && Array.isArray(tabel[o.id]) && tabel[o.id].length ? tabel[o.id] : o.klanten; });
  return { klanten: uit, bron: tabel ? 'tabel' : 'config' };
}

// De keuzelijst Klant of Domein in het n8n formulier van de workflow. Null als die niet te lezen is.
async function formulierKlanten(org) {
  try {
    const wf = await n8nGet(`/workflows/${org.workflowId}`);
    const trigger = (wf.nodes || []).find((n) => n.type === 'n8n-nodes-base.formTrigger');
    const velden = (trigger && trigger.parameters && trigger.parameters.formFields && trigger.parameters.formFields.values) || [];
    const veld = velden.find((v) => v && String(v.fieldLabel || '').trim() === org.klantLabel);
    const opties = veld && veld.fieldOptions && veld.fieldOptions.values;
    if (!Array.isArray(opties) || !opties.length) return null;
    return opties.map((x) => String(x.option || '').trim()).filter(Boolean);
  } catch (err) {
    return null;
  }
}

// Alle veldnamen van het n8n formulier. Null als die niet te lezen zijn.
async function formulierVelden(org) {
  try {
    const wf = await n8nGet(`/workflows/${org.workflowId}`);
    const trigger = (wf.nodes || []).find((n) => n.type === 'n8n-nodes-base.formTrigger');
    const velden = (trigger && trigger.parameters && trigger.parameters.formFields && trigger.parameters.formFields.values) || [];
    const labels = velden.map((v) => String((v && v.fieldLabel) || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    return labels.length ? labels : null;
  } catch (err) {
    return null;
  }
}

// Verschillen tussen de lijst die het portaal gebruikt en het n8n formulier, als leesbare meldingen.
async function controle(klantenPerOrg) {
  const meldingen = [];
  for (const org of ORGANISATIES) {
    if (org.id === 'excel' && !org.workflowId) continue;
    const form = await formulierKlanten(org);
    const lijst = klantenPerOrg[org.id] || [];
    if (!form) { meldingen.push(`${org.naam}: de keuzelijst van het n8n formulier kon niet worden gelezen, dus niet vergeleken.`); continue; }
    const teveel = lijst.filter((k) => !form.includes(k));
    const mist = form.filter((k) => !lijst.includes(k));
    if (teveel.length) meldingen.push(`${org.naam}: ${teveel.join(', ')} staat in de klantenlijst maar niet in het n8n formulier. Starten lukt pas als het formulier is aangepast.`);
    const formVelden = await formulierVelden(org);
    if (formVelden) {
      const norm = (t) => String(t).replace(/\s+/g, ' ').trim().toLowerCase();
      const weg = org.velden.map((v) => v.label).filter((l) => !formVelden.some((f) => norm(f) === norm(l)));
      if (weg.length) meldingen.push(`${org.naam}: de velden ${weg.map((l) => `"${l}"`).join(', ')} staan niet meer onder die naam in het n8n formulier. Starten met die velden lukt dan niet.`);
    }
    if (mist.length) meldingen.push(`${org.naam}: ${mist.join(', ')} staat in het n8n formulier maar niet in de klantenlijst.`);
  }
  return meldingen;
}

module.exports = { klantenPerOrganisatie, controle, formulierKlanten, uitTabel };
