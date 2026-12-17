// Learningspakket: alle relevante data van een klant en maand in een tekst die Dylan in ChatGPT plakt.
// Bronnen (niets nieuws in n8n nodig):
// 1. Rapportage Maanddata: de cijfers uit het rapport (leidend, inclusief handmatige waarden).
// 2. Rapport Starts: de handmatige invoer van de start in het portaal.
// 3. De bestaande n8n webhook Verdiepingsdata volledig: campagnes, groepen, zoektermen, producten, LinkedIn, Meta, wijzigingen.
// 4. De actiepunten van vorige maand met de status die Dylan aangeeft.
// De tekst bevat alleen data en de context van Dylan. Er worden geen conclusies verzonnen.

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const MAANDDATA_TABLE_ID = process.env.N8N_MAANDDATA_TABLE_ID || 'ETh1KzCbKLnmPkz3';
const STARTS_TABLE_ID = process.env.N8N_RAPPORT_STARTS_TABLE_ID || 'xwFXvnAkrOkX3Rgp';
const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const STATUS_ACTIEPUNT = { opgepakt: 'Opgepakt', deels: 'Deels opgepakt', niet: 'Niet opgepakt' };

function getApiKey() {
  const key = process.env.N8N_API_KEY;
  if (!key) throw new Error('N8N_API_KEY is niet gezet, het portaal kan niet bij n8n.');
  return key;
}

// Klanten waarvan het Google Ads account nog niet in de n8n workflows staat. Het portaal geeft het ID dan zelf mee,
// beide workflows gebruiken een meegegeven googleAdsId boven dat uit hun eigen lijst.
const GOOGLE_ADS_ID_EXTRA = { 'AI Talents': '6041619446' };

function aanvraagBody(klant, jaar, maand, extra) {
  const body = { klant, jaar, maand, ...(extra || {}) };
  if (GOOGLE_ADS_ID_EXTRA[klant]) body.googleAdsId = GOOGLE_ADS_ID_EXTRA[klant];
  return body;
}

async function n8nApi(pad) {
  const res = await fetch(`${N8N_BASE_URL}/api/v1${pad}`, { headers: { 'X-N8N-API-KEY': getApiKey() } });
  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (err) { /* geen json */ }
  if (!res.ok) throw new Error(`n8n gaf een fout (${res.status}): ${data.message || raw.slice(0, 200)}`);
  return data;
}

async function alleRijen(tabelId) {
  let rijen = [];
  let cursor = '';
  for (let i = 0; i < 20; i++) {
    const data = await n8nApi(`/data-tables/${tabelId}/rows?limit=250${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    rijen = rijen.concat(data.data || []);
    if (!data.nextCursor) break;
    cursor = data.nextCursor;
  }
  return rijen;
}

function vorigePeriode(jaar, maand) {
  return maand === 1 ? { jaar: jaar - 1, maand: 12 } : { jaar, maand: maand - 1 };
}

// Opmaak helpers. Geen streepjes in de tekst: een verschil wordt "omhoog" of "omlaag".
const nf = (n, d) => Number(n || 0).toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
const euro = (n) => `€${nf(n, 2)}`;
const getal = (n) => nf(n, 0);
const conv = (n) => nf(n, Math.abs(Number(n || 0) - Math.round(Number(n || 0))) < 0.005 ? 0 : 2);
function verschil(nu, voor) {
  nu = Number(nu || 0); voor = Number(voor || 0);
  if (!voor) return nu ? 'nieuw' : 'gelijk';
  const p = ((nu - voor) / voor) * 100;
  if (Math.abs(p) < 0.5) return 'gelijk';
  return `${p > 0 ? 'omhoog' : 'omlaag'} ${nf(Math.abs(p), 0)}%`;
}
const perConv = (kosten, c) => (Number(c) > 0 ? euro(Number(kosten) / Number(c)) : 'geen, want geen conversies');
const TYPE = { SEARCH: 'Search', PERFORMANCE_MAX: 'Performance Max', SHOPPING: 'Shopping', DISPLAY: 'Display', VIDEO: 'Video', DEMAND_GEN: 'Demand Gen' };
const cpc = (kosten, klikken) => (Number(klikken) > 0 ? euro(Number(kosten) / Number(klikken)) : 'onbekend');
const ctr = (kl, vt) => (Number(vt) > 0 ? `${nf((Number(kl) / Number(vt)) * 100, 2)}%` : 'onbekend');
const som = (rijen, veld) => (rijen || []).reduce((t, r) => t + Number(r[veld] || 0), 0);
// Conversietekst: bij een toegerekende rij staat erbij hoeveel gemeten is en hoeveel is aangevuld vanuit het rapport.
const cv = (r) => (r.toegerekend
  ? `${conv(r.conversies)} conversies volgens het rapport (${conv(Number(r.conversies) - Number(r.toegerekend))} gemeten door het platform, ${conv(r.toegerekend)} toegerekend)`
  : `${conv(r.conversies)} conversies volgens het platform`);
const MATCH = { EXACT: 'exact', PHRASE: 'woordgroep', BROAD: 'broad' };

function platteLijst(obj, voorvoegsel, uit) {
  Object.entries(obj || {}).forEach(([k, v]) => {
    const naam = voorvoegsel ? `${voorvoegsel} ${k}` : k;
    if (v === null || v === undefined || v === '') return;
    if (Array.isArray(v)) {
      if (v.every((x) => typeof x !== 'object')) uit.push(`${naam}: ${v.join(', ')}`);
      else v.forEach((x, i) => platteLijst(x, `${naam} ${i + 1}`, uit));
    } else if (typeof v === 'object') platteLijst(v, naam, uit);
    else uit.push(`${naam}: ${v}`);
  });
  return uit;
}

function sectieRapportcijfers(maanddata, jaar, maand) {
  const regels = ['RAPPORTCIJFERS (deze komen uit het rapport en zijn leidend boven de platformcijfers)'];
  const nu = maanddata.nu;
  const voor = maanddata.voor;
  if (!nu) {
    regels.push('Voor deze maand staat nog niets in Rapportage Maanddata. Start eerst het rapport en wacht tot het klaar is.');
    return regels;
  }
  regels.push(`${MAANDEN[maand - 1]} ${jaar}`);
  platteLijst(nu, '', []).forEach((r) => regels.push(r));
  if (voor) {
    const p = vorigePeriode(jaar, maand);
    regels.push('', `Vorige maand (${MAANDEN[p.maand - 1]} ${p.jaar})`);
    platteLijst(voor, '', []).forEach((r) => regels.push(r));
  }
  return regels;
}

function sectieHandmatig(start) {
  const regels = ['HANDMATIG INGEVULD BIJ HET STARTEN VAN DE RAPPORTAGE'];
  if (!start) { regels.push('Geen start gevonden in het portaal voor deze maand. Als je handmatige waarden in n8n zelf hebt ingevuld, staan ze hierboven al in de rapportcijfers.'); return regels; }
  let velden = {};
  try { velden = JSON.parse(start.velden || '{}'); } catch (err) { /* leeg */ }
  const items = Object.entries(velden).filter(([k, v]) => k !== 'notities' && String(v).trim() !== '');
  if (!items.length) regels.push('Niets handmatig ingevuld. Alles kwam automatisch uit de API.');
  items.forEach(([k, v]) => regels.push(`${k}: ${v} (handmatig ingevuld)`));
  if (items.length) regels.push('Handmatige conversies kunnen niet aan een campagne of zoekterm worden gekoppeld door het platform. Gebruik hiervoor het rapport.');
  return regels;
}

function sectieActiepunten(punten) {
  const regels = ['ACTIEPUNTEN VAN VORIGE MAAND'];
  const lijst = (punten || []).filter((p) => p && String(p.tekst || '').trim());
  if (!lijst.length) { regels.push('Er zijn geen actiepunten van vorige maand aangeleverd.'); return regels; }
  lijst.forEach((p, i) => {
    const status = STATUS_ACTIEPUNT[p.status] || 'Status niet aangegeven';
    regels.push(`${i + 1}. ${String(p.tekst).trim()}`);
    regels.push(`   Status: ${status}${p.toelichting && String(p.toelichting).trim() ? `. ${String(p.toelichting).trim()}` : ''}`);
  });
  return regels;
}

function sectieCampagnes(g, vergelijk) {
  const regels = [vergelijk ? 'GOOGLE ADS: CAMPAGNES (deze maand tegenover vorige maand)' : 'GOOGLE ADS: CAMPAGNES DIE DEZE MAAND VERTOONDEN'];
  const nu = g.campagnes || [];
  const voor = vergelijk ? (g.campagnes_vorige_maand || []) : [];
  if (!nu.length && !voor.length) { regels.push('Geen campagnes met vertoningen in deze en vorige maand.'); return regels; }
  const namen = [...new Set([...nu.map((c) => c.campagne), ...voor.map((c) => c.campagne)])];
  namen.forEach((naam) => {
    const a = nu.find((c) => c.campagne === naam);
    const b = voor.find((c) => c.campagne === naam);
    const delen = [`${naam}${a && a.type ? ` (${TYPE[a.type] || a.type})` : ''}${a && a.status ? `, status nu: ${a.status}` : ''}`];
    if (a) delen.push(`   Deze maand: ${euro(a.kosten)} kosten, ${getal(a.klikken)} klikken, ${getal(a.vertoningen)} vertoningen, CTR ${ctr(a.klikken, a.vertoningen)}, CPC ${cpc(a.kosten, a.klikken)}, ${cv(a)}, kosten per conversie: ${perConv(a.kosten, a.conversies)}`);
    else delen.push('   Deze maand: geen vertoningen');
    if (vergelijk) {
      if (b) delen.push(`   Vorige maand: ${euro(b.kosten)} kosten, ${getal(b.klikken)} klikken, ${conv(b.conversies)} conversies volgens het platform${a ? `. Kosten ${verschil(a.kosten, b.kosten)}, klikken ${verschil(a.klikken, b.klikken)}` : ''}`);
      else delen.push('   Vorige maand: geen vertoningen');
    }
    regels.push(...delen);
  });
  regels.push('Let op: deze campagnes stonden deze maand live. Of ze nu nog aan staan, zie je alleen aan de status nu, niet aan de uitgaven.');
  return regels;
}

function sectieGroepen(g, vergelijk) {
  const regels = [vergelijk ? 'GOOGLE ADS: ADVERTENTIEGROEPEN (deze maand tegenover vorige maand)' : 'GOOGLE ADS: ADVERTENTIEGROEPEN DIE DEZE MAAND VERTOONDEN'];
  const nu = g.advertentiegroepen || [];
  const voor = vergelijk ? (g.advertentiegroepen_vorige_maand || []) : [];
  if (!nu.length && !voor.length) { regels.push('Geen advertentiegroepen met vertoningen (bijvoorbeeld bij Performance Max).'); return regels; }
  const sleutel = (r) => `${r.campagne}|||${r.advertentiegroep}`;
  const heeftStatus = nu.some((r) => r.advertentiegroepStatus || r.statusGroep);
  const sleutels = [...new Set([...nu.map(sleutel), ...voor.map(sleutel)])];
  let verborgen = 0;
  sleutels.forEach((k) => {
    const a = nu.find((r) => sleutel(r) === k);
    const b = voor.find((r) => sleutel(r) === k);
    if (!(a && (a.kosten > 0 || a.klikken > 0)) && !(b && (b.kosten > 0 || b.klikken > 0))) { verborgen++; return; }
    const [camp, groep] = k.split('|||');
    const status = a && (a.advertentiegroepStatus || a.statusGroep) ? `, status nu: ${a.advertentiegroepStatus || a.statusGroep}` : '';
    regels.push(`${camp}, groep ${groep}${status}`);
    regels.push(`   Deze maand: ${a ? `${euro(a.kosten)}, ${getal(a.klikken)} klikken, ${cv(a)}, kosten per conversie: ${perConv(a.kosten, a.conversies)}` : 'geen vertoningen'}`);
    if (vergelijk) regels.push(`   Vorige maand: ${b ? `${euro(b.kosten)}, ${getal(b.klikken)} klikken, ${conv(b.conversies)} conversies volgens het platform` : 'geen vertoningen'}`);
  });
  if (verborgen) regels.push(`${verborgen} groepen zonder kosten en klikken in beide maanden zijn weggelaten.`);
  if (!heeftStatus) regels.push('De status van de groepen zelf (actief of gepauzeerd) is niet opgehaald. Zeg dus niet dat een groep nu actief of uit staat. Een groep zonder vertoningen deze maand kan gepauzeerd zijn of gewoon niets hebben getoond.');
  return regels;
}

function sectieZoektermen(g, drempel) {
  const regels = ['GOOGLE ADS: ZOEKTERMEN DEZE MAAND'];
  const rijen = g.zoektermen || [];
  if (!rijen.length) { regels.push('Geen zoektermen beschikbaar voor deze maand.'); return regels; }
  const totaalKosten = som(g.campagnes, 'kosten');
  const zoekKosten = som(rijen, 'kosten');
  const dekking = totaalKosten > 0 ? Math.round((zoekKosten / totaalKosten) * 100) : null;
  regels.push(`Aantal zoektermen: ${getal(rijen.length)}. Samen ${euro(zoekKosten)} van ${euro(totaalKosten)} campagnekosten${dekking !== null ? ` (${dekking}% gedekt)` : ''}. Google toont niet elke zoekterm, dus de rest is niet te zien.`);
  const regel = (r) => `${r.zoekterm} | ${r.campagne}, groep ${r.advertentiegroep} | zoekwoord ${r.zoekwoord || 'onbekend'}${r.zoekwoordType ? ` (${MATCH[r.zoekwoordType] || r.zoekwoordType})` : ''} | ${euro(r.kosten)}, ${getal(r.klikken)} klikken, ${r.toegerekend ? cv(r) : `${conv(r.conversies)} conversies`}${r.zoektermStatus && r.zoektermStatus !== 'NONE' ? `, status: ${r.zoektermStatus}` : ''}`;
  const metConv = rijen.filter((r) => Number(r.conversies) > 0).sort((a, b) => b.conversies - a.conversies || b.kosten - a.kosten);
  regels.push('', `Zoektermen met conversies (${metConv.length})`);
  metConv.slice(0, 25).forEach((r) => regels.push(regel(r)));
  const duur = rijen.filter((r) => Number(r.conversies) === 0 && Number(r.kosten) >= drempel).sort((a, b) => b.kosten - a.kosten);
  regels.push('', `Zoektermen zonder conversie met minimaal ${euro(drempel)} kosten (${duur.length})`);
  duur.slice(0, 25).forEach((r) => regels.push(regel(r)));
  const meeste = rijen.slice().sort((a, b) => b.klikken - a.klikken).slice(0, 15);
  regels.push('', 'Zoektermen met de meeste klikken');
  meeste.forEach((r) => regels.push(regel(r)));
  return regels;
}


function sectieZoektermenAlles(g) {
  const regels = ['GOOGLE ADS: ZOEKTERMEN DEZE MAAND PER CAMPAGNE EN ADVERTENTIEGROEP'];
  const rijen = g.zoektermen || [];
  if (!rijen.length) { regels.push('Geen zoektermen beschikbaar voor deze maand (bijvoorbeeld bij Performance Max of Shopping).'); return regels; }
  const totaalKosten = som(g.campagnes, 'kosten');
  const zoekKosten = som(rijen, 'kosten');
  const dekking = totaalKosten > 0 ? Math.round((zoekKosten / totaalKosten) * 100) : null;
  regels.push(`Aantal zoektermen: ${getal(rijen.length)}. Samen ${euro(zoekKosten)} van ${euro(totaalKosten)} campagnekosten${dekking !== null ? ` (${dekking}% gedekt)` : ''}. Google toont niet elke zoekterm, dus de rest is niet te zien. Per regel: zoekterm | zoekwoord waarop hij matchte | kosten, klikken, conversies volgens het platform.`);
  const perCamp = {};
  rijen.forEach((r) => {
    const c = r.campagne || 'onbekend'; const a = r.advertentiegroep || 'onbekend';
    perCamp[c] = perCamp[c] || {}; (perCamp[c][a] = perCamp[c][a] || []).push(r);
  });
  Object.keys(perCamp).sort((x, y) => som(Object.values(perCamp[y]).flat(), 'kosten') - som(Object.values(perCamp[x]).flat(), 'kosten')).forEach((c) => {
    const alle = Object.values(perCamp[c]).flat();
    regels.push('', `Campagne ${c}: ${getal(alle.length)} zoektermen, ${euro(som(alle, 'kosten'))}, ${getal(som(alle, 'klikken'))} klikken, ${conv(som(alle, 'conversies'))} conversies`);
    Object.keys(perCamp[c]).sort((x, y) => som(perCamp[c][y], 'kosten') - som(perCamp[c][x], 'kosten')).forEach((a) => {
      const lijst = perCamp[c][a].slice().sort((x, y) => y.kosten - x.kosten || y.klikken - x.klikken);
      regels.push(`  Advertentiegroep ${a}: ${getal(lijst.length)} zoektermen, ${euro(som(lijst, 'kosten'))}, ${getal(som(lijst, 'klikken'))} klikken, ${conv(som(lijst, 'conversies'))} conversies`);
      lijst.forEach((r) => regels.push(`    ${r.zoekterm} | ${r.zoekwoord || 'onbekend'}${r.zoekwoordType ? ` (${MATCH[r.zoekwoordType] || r.zoekwoordType})` : ''} | ${euro(r.kosten)}, ${getal(r.klikken)} klikken, ${conv(r.conversies)} conversies${r.zoektermStatus && r.zoektermStatus !== 'NONE' ? `, status: ${r.zoektermStatus}` : ''}`));
    });
  });
  return regels;
}

function sectieZoekwoorden(g) {
  const regels = ['GOOGLE ADS: ZOEKWOORDEN DEZE MAAND'];
  const rijen = (g.zoekwoorden || []).slice().sort((a, b) => b.kosten - a.kosten);
  if (!rijen.length) { regels.push('Geen zoekwoorden beschikbaar (bijvoorbeeld bij Performance Max of Shopping).'); return regels; }
  rijen.slice(0, 30).forEach((r) => regels.push(`${r.zoekwoord} (${MATCH[r.zoekwoordType] || r.zoekwoordType}) | ${r.campagne}, groep ${r.advertentiegroep} | status: ${r.zoekwoordStatus || 'onbekend'} | ${euro(r.kosten)}, ${getal(r.klikken)} klikken, ${conv(r.conversies)} conversies`));
  if (rijen.length > 30) regels.push(`Nog ${rijen.length - 30} zoekwoorden met lagere kosten niet getoond.`);
  return regels;
}

function sectieAdvertenties(g) {
  const regels = ['GOOGLE ADS: ADVERTENTIES DEZE MAAND'];
  const rijen = g.advertenties || [];
  if (!rijen.length) { regels.push('Geen advertenties met vertoningen.'); return regels; }
  rijen.slice().sort((a, b) => b.kosten - a.kosten).slice(0, 25).forEach((r) => {
    const koppen = (r.koppen || []).slice(0, 4).join(' / ');
    regels.push(`${r.campagne}, groep ${r.advertentiegroep} | status nu: ${r.status || 'onbekend'}${koppen ? ` | koppen: ${koppen}` : ''} | ${euro(r.kosten)}, ${getal(r.klikken)} klikken, ${conv(r.conversies)} conversies`);
  });
  return regels;
}

function sectieProducten(g) {
  const regels = ['GOOGLE ADS: PRODUCTEN DEZE MAAND (Shopping en Performance Max)'];
  const rijen = (g.producten || []).slice().sort((a, b) => b.kosten - a.kosten);
  if (!rijen.length) { regels.push('Geen productdata voor deze maand.'); return regels; }
  rijen.slice(0, 25).forEach((r) => regels.push(`${r.product} | ${r.campagne} | ${euro(r.kosten)}, ${getal(r.klikken)} klikken, ${conv(r.conversies)} conversies${r.conversiewaarde ? `, waarde ${euro(r.conversiewaarde)}` : ''}`));
  if (rijen.length > 25) regels.push(`Nog ${rijen.length - 25} producten met lagere kosten niet getoond.`);
  return regels;
}

function sectieUitsluitingen(g) {
  const regels = ['GOOGLE ADS: UITGESLOTEN ZOEKWOORDEN (alleen aantallen)'];
  const camp = g.uitsluitingen_campagne || [];
  const lijsten = g.uitsluitingen_lijsten || [];
  regels.push(`Uitsluitingen op campagneniveau: ${getal(camp.length)}. Uitsluitingen in lijsten: ${getal(lijsten.length)}.`);
  const perCamp = {};
  camp.forEach((r) => { perCamp[r.campagne] = (perCamp[r.campagne] || 0) + 1; });
  Object.entries(perCamp).forEach(([k, v]) => regels.push(`${k}: ${getal(v)} uitsluitingen`));
  return regels;
}

function sectieLinkedIn(l, extraLi, rapportConversies) {
  const regels = ['LINKEDIN ADS DEZE MAAND'];
  if (!l) { regels.push('Geen LinkedIn account bij deze klant.'); return regels; }
  (l.campagnes || []).forEach((c) => regels.push(`${c.naam || `campagne ${c.id}`} | ${euro(c.kosten)}, ${getal(c.vertoningen)} vertoningen, ${getal(c.klikken)} klikken, ${conv(c.conversies)} conversies, ${getal(c.leads)} leads`));
  if (!(l.campagnes || []).length) regels.push('Geen campagnes met data.');
  const details = (extraLi && extraLi.advertentie_details) || [];
  const advertenties = (l.advertenties || []).slice().sort((a, b) => b.kosten - a.kosten);
  const naamVan = (a) => { const d = details.find((x) => x.id === a.id); return d && d.naam; };
  const metNaam = advertenties.filter(naamVan);
  if (metNaam.length) { regels.push('Per advertentie'); metNaam.forEach((a) => regels.push(`${naamVan(a)} | ${euro(a.kosten)}, ${getal(a.vertoningen)} vertoningen, ${getal(a.klikken)} klikken, CTR ${ctr(a.klikken, a.vertoningen)}, ${conv(a.conversies)} conversies`)); }
  if (advertenties.length > metNaam.length) regels.push(`${advertenties.length - metNaam.length} van de ${advertenties.length} advertenties hebben geen naam in LinkedIn, dus daarvan is het onderwerp niet bekend.`);
  const platform = som(l.campagnes, 'conversies');
  if (rapportConversies !== undefined && rapportConversies !== null && Math.abs(Number(rapportConversies) - platform) >= 0.5) regels.push(`Het rapport telt ${conv(rapportConversies)} LinkedIn conversies, LinkedIn zelf ${conv(platform)}. Het rapport is leidend voor het totaal. Bij welke advertentie het verschil hoort is niet bekend.`);
  const bedrijven = (l.bedrijven || []).filter((b) => !String(b.bedrijf).startsWith('urn:') && b.klikken > 0).sort((a, b) => b.klikken - a.klikken).slice(0, 10);
  if (bedrijven.length) { regels.push('Bedrijven met de meeste klikken'); bedrijven.forEach((b) => regels.push(`${b.bedrijf}: ${getal(b.klikken)} klikken, ${getal(b.vertoningen)} vertoningen`)); }
  return regels;
}

function sectieMeta(m) {
  const regels = ['META ADS DEZE MAAND'];
  if (!m) { regels.push('Geen Meta account bij deze klant.'); return regels; }
  const lijst = (naam, rijen) => { if (Array.isArray(rijen) && rijen.length) { regels.push(naam); rijen.forEach((r) => regels.push(platteLijst(r, '', []).join(' | '))); } };
  if (typeof m === 'object' && !Array.isArray(m) && Object.values(m).some((v) => Array.isArray(v) && v.length && typeof v[0] === 'object')) {
    Object.entries(m).forEach(([k, v]) => { if (Array.isArray(v) && v.length && typeof v[0] === 'object') { lijst(k, v.slice(0, 40)); } else if (v !== null && v !== undefined && typeof v !== 'object') regels.push(`${k}: ${v}`); });
  } else platteLijst(m, '', []).slice(0, 80).forEach((r) => regels.push(r));
  return regels;
}

function sectieWijzigingen(g) {
  const regels = ['GOOGLE ADS: WIJZIGINGEN IN HET ACCOUNT'];
  if (g.wijzigingenBeschikbaar === false) { regels.push('Google bewaart wijzigingen maximaal 30 dagen. Voor deze maand zijn ze niet meer op te halen.'); return regels; }
  const rijen = [...(g.wijzigingen || []), ...(g.wijzigingenOpgeslagen || [])];
  if (!rijen.length) { regels.push('Geen wijzigingen gevonden.'); return regels; }
  const groep = {};
  rijen.forEach((r) => {
    const dag = String(r.moment || '').slice(0, 10);
    const k = `${dag}|||${r.onderdeel}|||${r.actie}|||${r.campagne || ''}`;
    groep[k] = (groep[k] || 0) + 1;
  });
  Object.entries(groep).sort((a, b) => a[0].localeCompare(b[0])).slice(0, 60).forEach(([k, n]) => {
    const [dag, onderdeel, actie, campagne] = k.split('|||');
    regels.push(`${dag} | ${onderdeel} | ${actie}${campagne ? ` | ${campagne}` : ''} | ${n}x`);
  });
  return regels;
}

function sectieAccount(g) {
  const a = (g.account_3_maanden || [])[0];
  if (!a) return [];
  return ['GOOGLE ADS: DRIE MAANDEN SAMEN', `Kosten ${euro(a.kosten)}, ${getal(a.klikken)} klikken, ${conv(a.conversies)} conversies volgens het platform, gemiddelde kosten per conversie ${perConv(a.kosten, a.conversies)}.`];
}


// Het rapport is leidend. Toont het rapport meer Google Ads conversies dan het platform (bijvoorbeeld door handmatig
// toegevoegde conversies), dan rekenen we het verschil toe aan de campagne die deze maand live stond en de meeste conversies had,
// daarbinnen aan de advertentiegroep en zoekterm met de meeste conversies. Dit wordt in het pakket duidelijk als toegerekend gemarkeerd.
function toerekenen(g, rapportConversies) {
  const kopie = JSON.parse(JSON.stringify(g));
  const platform = som(kopie.campagnes, 'conversies');
  const nota = { rapport: rapportConversies, platform: Math.round(platform * 100) / 100, verschil: 0, toegepast: false, uitleg: '' };
  if (rapportConversies === null || rapportConversies === undefined || isNaN(Number(rapportConversies))) { nota.uitleg = 'Geen conversiecijfer uit het rapport gevonden, dus niets toegerekend.'; return { g: kopie, nota }; }
  const verschilWaarde = Math.round((Number(rapportConversies) - platform) * 100) / 100;
  nota.verschil = verschilWaarde;
  if (Math.abs(verschilWaarde) < 0.5) { nota.uitleg = 'Het rapport en het platform wijken niet af.'; return { g: kopie, nota }; }
  if (verschilWaarde < 0) { nota.uitleg = `Het rapport toont ${conv(rapportConversies)} conversies en het platform ${conv(platform)}. Het rapport is lager, dus er is niets toegerekend.`; return { g: kopie, nota }; }
  // Meet het platform helemaal niets, dan is elke toerekening een gok. Dan niet toerekenen.
  if (platform < 0.5) {
    nota.onbekend = true;
    nota.uitleg = `Het rapport toont ${conv(rapportConversies)} Google Ads conversies, Google Ads zelf meet er geen. Het is dus niet bekend bij welke campagne, groep of zoekterm ze horen. Noem alleen het totaal uit het rapport. Zeg nergens dat een campagne, groep of zoekterm geen conversie had of duur was per conversie; waar hieronder 0 conversies staat, betekent dat alleen dat het niet gemeten wordt. Beoordeel die onderdelen op kosten, klikken, CTR en kosten per klik.`;
    return { g: kopie, nota };
  }
  const kandidaten = (kopie.campagnes || []).filter((c) => c.status === 'ENABLED');
  const lijst = kandidaten.length ? kandidaten : (kopie.campagnes || []);
  if (!lijst.length) { nota.uitleg = 'Er is geen campagne om het verschil aan toe te rekenen.'; return { g: kopie, nota }; }
  const camp = lijst.slice().sort((x, y) => y.conversies - x.conversies || y.klikken - x.klikken)[0];
  camp.conversies = Math.round((Number(camp.conversies) + verschilWaarde) * 100) / 100; camp.toegerekend = verschilWaarde;
  const groepen = (kopie.advertentiegroepen || []).filter((r) => r.campagne === camp.campagne);
  const groep = groepen.slice().sort((x, y) => y.conversies - x.conversies || y.klikken - x.klikken)[0];
  if (groep) { groep.conversies = Math.round((Number(groep.conversies) + verschilWaarde) * 100) / 100; groep.toegerekend = verschilWaarde; }
  const termen = (kopie.zoektermen || []).filter((r) => r.campagne === camp.campagne && (!groep || r.advertentiegroep === groep.advertentiegroep));
  const term = termen.slice().sort((x, y) => y.conversies - x.conversies || y.klikken - x.klikken)[0];
  if (term) { term.conversies = Math.round((Number(term.conversies) + verschilWaarde) * 100) / 100; term.toegerekend = verschilWaarde; }
  nota.toegepast = true;
  nota.uitleg = `Het rapport toont ${conv(rapportConversies)} conversies en het platform ${conv(platform)}. De ${conv(verschilWaarde)} conversies die het platform mist, zijn toegerekend aan campagne ${camp.campagne}${camp.status === 'ENABLED' ? '' : ' (let op: deze campagne staat nu niet aan)'}${groep ? `, advertentiegroep ${groep.advertentiegroep}` : ''}${term ? ` en zoekterm ${term.zoekterm}` : ''}, omdat dat de campagne is die deze maand live stond en de meeste conversies had. Dit is een toerekening, geen meting.`;
  return { g: kopie, nota };
}

// Opvallende punten, alleen rekenwerk op de data. Geen conclusies: Dylan en ChatGPT bepalen wat ze ermee doen.
function sectieOpvallend(g, nota) {
  const regels = ['OPVALLEND IN DE DATA (voorstellen op basis van de cijfers hieronder, geen vaststaande conclusies)'];
  const camps = (g.campagnes || []).filter((c) => Number(c.kosten) > 0);
  if (!camps.length) { regels.push('Geen campagnes met kosten deze maand.'); return regels; }
  const totKosten = som(camps, 'kosten');
  const totConv = som(camps, 'conversies');
  const gem = totConv > 0 ? totKosten / totConv : null;
  const onbekend = !!(nota && nota.onbekend);
  regels.push(`Samen: ${euro(totKosten)} kosten, ${getal(som(camps, 'klikken'))} klikken, ${onbekend ? `${conv(nota.rapport)} conversies volgens het rapport` : `${conv(totConv)} conversies`}${gem ? `, gemiddeld ${euro(gem)} per conversie` : ''}${nota && nota.toegepast ? ' (inclusief toegerekende conversies)' : ''}.`);
  const duurste = camps.slice().sort((a, b) => b.kosten - a.kosten)[0];
  regels.push(`Grootste campagne: ${duurste.campagne} met ${euro(duurste.kosten)} (${nf((duurste.kosten / totKosten) * 100, 0)}% van de kosten)${onbekend ? '.' : ` en ${conv(duurste.conversies)} conversies.`}`);
  const metConv = camps.filter((c) => c.conversies > 0).sort((a, b) => a.kosten / a.conversies - b.kosten / b.conversies);
  if (metConv.length > 1) regels.push(`Laagste kosten per conversie: ${metConv[0].campagne} met ${perConv(metConv[0].kosten, metConv[0].conversies)}. Hoogste: ${metConv[metConv.length - 1].campagne} met ${perConv(metConv[metConv.length - 1].kosten, metConv[metConv.length - 1].conversies)}.`);
  camps.filter((c) => c.conversies === 0 && gem && c.kosten >= gem).forEach((c) => regels.push(`${c.campagne} kostte ${euro(c.kosten)} zonder conversie, meer dan de gemiddelde kosten per conversie van ${euro(gem)}.`));
  const vorige = g.campagnes_vorige_maand || [];
  if (vorige.length) {
    const delen = [`kosten ${verschil(totKosten, som(vorige, 'kosten'))}`, `klikken ${verschil(som(camps, 'klikken'), som(vorige, 'klikken'))}`];
    if (!onbekend) delen.push(`conversies ${verschil(totConv, som(vorige, 'conversies'))} (vorige maand ${conv(som(vorige, 'conversies'))} volgens het platform)`);
    regels.push(`Tegenover vorige maand: ${delen.join(', ')}.`);
  }
  const termen = g.zoektermen || [];
  if (termen.length) {
    const goed = termen.filter((t) => t.conversies > 0).sort((a, b) => b.conversies - a.conversies || a.kosten - b.kosten).slice(0, 5);
    if (goed.length) regels.push(`Zoektermen met conversies: ${goed.map((t) => `${t.zoekterm} (${conv(t.conversies)} conversies${t.toegerekend ? ` waarvan ${conv(t.toegerekend)} toegerekend, niet gemeten` : ''}, ${euro(t.kosten)})`).join('; ')}.`);
    if (gem) {
      const slecht = termen.filter((t) => t.conversies === 0 && t.kosten >= gem).sort((a, b) => b.kosten - a.kosten);
      if (slecht.length) regels.push(`Zoektermen zonder conversie met meer kosten dan de gemiddelde kosten per conversie (${euro(gem)}): ${slecht.slice(0, 8).map((t) => `${t.zoekterm} (${euro(t.kosten)})`).join('; ')}. Dit zijn kandidaten om uit te sluiten of te bekijken.`);
      else regels.push(`Geen zoekterm zonder conversie heeft meer kosten dan de gemiddelde kosten per conversie (${euro(gem)}).`);
    }
    const duurst = termen.slice().sort((x, y) => y.kosten - x.kosten).slice(0, 8);
    regels.push(`Zoektermen met de meeste kosten: ${duurst.map((t) => `${t.zoekterm} (${euro(t.kosten)}, ${getal(t.klikken)} klikken${onbekend ? '' : `, ${conv(t.conversies)} conversies`})`).join('; ')}.`);
    const nul = termen.filter((t) => t.conversies === 0);
    if (!onbekend) regels.push(`${getal(nul.length)} van de ${getal(termen.length)} zoektermen hadden geen conversie, samen ${euro(som(nul, 'kosten'))}.`);
    // Zoektermen over dezelfde zoekwoorden heen: welk deel van het geld ging naar zoektermen die bij een ander zoekwoord of type pasten.
    const perWoord = {};
    termen.forEach((t) => { const k = t.zoekwoord || 'onbekend'; perWoord[k] = perWoord[k] || { kosten: 0, klikken: 0, conversies: 0 }; perWoord[k].kosten += Number(t.kosten); perWoord[k].klikken += Number(t.klikken); perWoord[k].conversies += Number(t.conversies); });
    const woorden = Object.entries(perWoord).sort((x, y) => y[1].kosten - x[1].kosten).slice(0, 5);
    regels.push(`Zoekwoorden waar de zoektermen de meeste kosten op maakten: ${woorden.map(([k, v]) => `${k} (${euro(v.kosten)}, ${getal(v.klikken)} klikken${onbekend ? '' : `, ${conv(v.conversies)} conversies`})`).join('; ')}.`);
  }
  return regels;
}

// Wat bezoekers uit de advertenties op de site deden, uit de GA4 acties in Rapportage Maanddata.
const GA4_GROEPEN = [['Via Google Ads', ['Paid Search', 'Paid Shopping', 'Cross-network', 'Display']], ['Via betaald social (LinkedIn en eventueel Meta)', ['Paid Social']]];
const GA4_GEEN_ACTIE = /^(view_search_results|select_search_result|page_view|scroll|session_start|user_engagement|first_visit)$/;

function sectieSiteActies(klant, jaar, maand, nu, voor) {
  if (!isTalents(klant) || !nu || !Array.isArray(nu.channelEvents)) return null;
  const labels = {};
  [...((voor && voor.conversiedoelen) || []), ...(nu.conversiedoelen || [])].forEach((d) => { labels[d.eventName] = d.label; });
  const tel = (data, kanalen) => {
    const uit = {};
    ((data && data.channelEvents) || []).filter((e) => kanalen.includes(e.channel) && !GA4_GEEN_ACTIE.test(e.eventName)).forEach((e) => { uit[e.eventName] = (uit[e.eventName] || 0) + Number(e.keyEvents || 0); });
    return uit;
  };
  const vm = vorigePeriode(jaar, maand);
  const heeftVoor = !!(voor && Array.isArray(voor.channelEvents));
  const regels = ['WAT BEZOEKERS UIT DE ADVERTENTIES OP DE SITE DEDEN (gemeten in GA4)',
    'Gebruik dit om verbanden te leggen tussen advertenties en resultaat, bijvoorbeeld veel klikken maar weinig sollicitaties. Deze acties mag je noemen bij het advertentiekanaal. Ze kunnen afwijken van de aantallen in het rapport: tel ze niet op bij het rapport en vervang het rapport er niet mee.'];
  GA4_GROEPEN.forEach(([titel, kanalen]) => {
    const a = tel(nu, kanalen);
    const b = tel(voor, kanalen);
    const namen = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort((x, y) => (a[y] || 0) - (a[x] || 0));
    regels.push('', titel);
    if (!namen.length) regels.push('Geen acties gemeten.');
    namen.forEach((n) => regels.push(`${labels[n] || n}: ${getal(a[n] || 0)}${heeftVoor ? ` (${MAANDEN[vm.maand - 1]}: ${getal(b[n] || 0)})` : ''}`));
  });
  return regels;
}

// Extra data uit de losse workflow "Learningspakket extra data".
function metGroepStatus(g, exG) {
  const status = exG.groepen_status || [];
  if (!status.length) return g;
  const kaart = {};
  status.forEach((r) => { kaart[`${r.campagne}|||${r.advertentiegroep}`] = r.groepStatus; });
  const zet = (rijen) => (rijen || []).map((r) => { const st = kaart[`${r.campagne}|||${r.advertentiegroep}`]; return st ? { ...r, advertentiegroepStatus: st } : r; });
  return { ...g, advertentiegroepen: zet(g.advertentiegroepen), advertentiegroepen_vorige_maand: g.advertentiegroepen_vorige_maand, groepenStatusBekend: true };
}

const lijstTot = (rijen, n) => { const l = rijen.slice(0, n); return rijen.length > n ? [...l, `Nog ${rijen.length - n} regels met lagere kosten niet getoond.`] : l; };
const prestatie = (r) => `${euro(r.kosten)}, ${getal(r.klikken)} klikken, ${conv(r.conversies)} conversies`;

function sectiePmax(x, g) {
  // De view geeft ook zoekcampagnes terug. Die staan al bij de gewone zoektermen, dus laten we ze hier weg.
  const zoekCamp = new Set(((g && g.zoektermen) || []).map((r) => r.campagne));
  const alle = (x.pmax_zoektermen || []).filter((r) => !zoekCamp.has(r.campagne));
  const rijen = alle.filter((r) => Number(r.klikken) > 0 || Number(r.kosten) > 0 || Number(r.conversies) > 0).sort((a, b) => (b.kosten || 0) - (a.kosten || 0) || (b.klikken || 0) - (a.klikken || 0) || (b.conversies || 0) - (a.conversies || 0));
  if (!alle.length) return ['GOOGLE ADS: PERFORMANCE MAX ZOEKTERMEN', 'Geen zoektermen van Performance Max beschikbaar voor deze maand.'];
  const regels = ['GOOGLE ADS: PERFORMANCE MAX ZOEKTERMEN DEZE MAAND', `Google toonde ${getal(alle.length)} zoektermen voor Performance Max. ${getal(rijen.length)} daarvan kregen klikken, kosten of conversies. Samen ${euro(som(rijen, 'kosten'))} en ${getal(som(rijen, 'klikken'))} klikken. Per regel: zoekterm | campagne | kosten, klikken, conversies volgens het platform. Sortering: meeste kosten eerst.`];
  lijstTot(rijen, 60).forEach((r) => regels.push(typeof r === 'string' ? r : `${r.zoekterm} | ${r.campagne} | ${r.kosten !== undefined ? prestatie(r) : `${getal(r.klikken)} klikken, ${conv(r.conversies)} conversies`}`));
  return regels;
}

function sectieAssetgroepen(x) {
  const rijen = (x.assetgroepen || []).slice().sort((a, b) => b.kosten - a.kosten);
  if (!rijen.length) return null;
  const regels = ['GOOGLE ADS: PERFORMANCE MAX ONDERDELEN (eigen groepen binnen de campagne)'];
  rijen.forEach((r) => regels.push(`${r.campagne} | groep ${r.assetgroep}${r.assetgroepStatus ? `, status nu: ${r.assetgroepStatus}` : ''} | ${prestatie(r)}`));
  return regels;
}

function sectieInstellingen(x) {
  const rijen = (x.campagne_instellingen || []).slice().sort((a, b) => b.kosten - a.kosten);
  if (!rijen.length) return null;
  const pct = (v) => (v === undefined || v === null || v === '' ? 'onbekend' : (Number(v) <= 1 ? `${nf(Number(v) * 100, 0)}%` : String(v)));
  const regels = ['GOOGLE ADS: INSTELLINGEN PER CAMPAGNE (stand nu, cijfers van deze maand)'];
  rijen.forEach((r) => regels.push(`${r.campagne} | status nu: ${r.campagneStatus || 'onbekend'} | biedstrategie ${r.biedstrategie || 'onbekend'} | budget ${r.budgetPerDag !== undefined ? `${euro(r.budgetPerDag)} per dag` : 'onbekend'} | vertoningsaandeel ${pct(r.vertoningsaandeel)}, verloren door budget ${pct(r.verlorenDoorBudget)}, verloren door rang ${pct(r.verlorenDoorRang)}`));
  regels.push('Vertoningsaandeel bestaat alleen voor zoekcampagnes. Onbekend betekent dat Google geen waarde gaf.');
  return regels;
}

function samenTelPer(rijen, sleutel) {
  const m = {};
  rijen.forEach((r) => { const k = r[sleutel] || 'onbekend'; m[k] = m[k] || { kosten: 0, klikken: 0, vertoningen: 0, conversies: 0 }; m[k].kosten += Number(r.kosten || 0); m[k].klikken += Number(r.klikken || 0); m[k].vertoningen += Number(r.vertoningen || 0); m[k].conversies += Number(r.conversies || 0); });
  return Object.entries(m);
}

const APPARAAT = { MOBILE: 'mobiel', DESKTOP: 'desktop', TABLET: 'tablet', CONNECTED_TV: 'tv', OTHER: 'overig' };
const DAG = { MONDAY: 'maandag', TUESDAY: 'dinsdag', WEDNESDAY: 'woensdag', THURSDAY: 'donderdag', FRIDAY: 'vrijdag', SATURDAY: 'zaterdag', SUNDAY: 'zondag' };

function sectieApparaten(x) {
  const rijen = x.apparaten || [];
  if (!rijen.length) return null;
  const regels = ['GOOGLE ADS: APPARATEN DEZE MAAND (hele account)'];
  samenTelPer(rijen, 'apparaat').sort((a, b) => b[1].kosten - a[1].kosten).forEach(([k, v]) => regels.push(`${APPARAAT[k] || k}: ${prestatie(v)}, CTR ${ctr(v.klikken, v.vertoningen)}, kosten per conversie: ${perConv(v.kosten, v.conversies)}`));
  return regels;
}

function sectieWeekdagen(x) {
  const rijen = x.weekdagen || [];
  if (!rijen.length) return null;
  const volgorde = Object.keys(DAG);
  const regels = ['GOOGLE ADS: WEEKDAGEN DEZE MAAND (hele account)'];
  samenTelPer(rijen, 'dag').sort((a, b) => volgorde.indexOf(a[0]) - volgorde.indexOf(b[0])).forEach(([k, v]) => regels.push(`${DAG[k] || k}: ${prestatie(v)}, kosten per conversie: ${perConv(v.kosten, v.conversies)}`));
  return regels;
}

function sectieLandingspaginas(x) {
  const rijen = (x.landingspaginas || []).slice().sort((a, b) => b.klikken - a.klikken);
  if (!rijen.length) return null;
  const regels = ['GOOGLE ADS: LANDINGSPAGINAS DEZE MAAND (meeste klikken)'];
  lijstTot(rijen, 25).forEach((r) => regels.push(typeof r === 'string' ? r : `${r.url} | ${prestatie(r)}`));
  return regels;
}

function sectieConversieacties(x) {
  const rijen = x.conversieacties || [];
  if (!rijen.length) return null;
  const regels = ['GOOGLE ADS: CONVERSIEACTIES DEZE MAAND (platform, voor de verdeling)'];
  samenTelPer(rijen, 'conversieactie').sort((a, b) => b[1].conversies - a[1].conversies).forEach(([k, v]) => regels.push(`${k}: ${conv(v.conversies)} conversies`));
  return regels;
}

const LI_FUNCTIE = { 1: 'Boekhouding', 2: 'Administratie', 3: 'Kunst en design', 4: 'Business development', 5: 'Maatschappelijke dienstverlening', 6: 'Consulting', 7: 'Onderwijs', 8: 'Engineering', 9: 'Ondernemerschap', 10: 'Finance', 11: 'Gezondheidszorg', 12: 'HR', 13: 'IT', 14: 'Juridisch', 15: 'Marketing', 16: 'Media en communicatie', 17: 'Defensie en beveiliging', 18: 'Operations', 19: 'Productmanagement', 20: 'Programma en projectmanagement', 21: 'Inkoop', 22: 'Kwaliteitsborging', 23: 'Vastgoed', 24: 'Onderzoek', 25: 'Sales', 26: 'Ondersteuning' };
const LI_SENIORITEIT = { 1: 'Stagiair onbetaald', 2: 'Trainee', 3: 'Starter', 4: 'Senior', 5: 'Manager', 6: 'Directeur', 7: 'VP', 8: 'CXO', 9: 'Partner', 10: 'Eigenaar' };
function liNaam(soort, sleutel) {
  const s = String(sleutel || '');
  const id = s.split(':').pop();
  if (soort === 'functie' && LI_FUNCTIE[id]) return LI_FUNCTIE[id];
  if (soort === 'senioriteit' && LI_SENIORITEIT[id]) return LI_SENIORITEIT[id];
  if (soort === 'bedrijfsgrootte') return s.replace('SIZE_', '').replace(/_TO_/, ' tot ').replace('_OR_MORE', ' of meer').replace(/_/g, ' ') + ' medewerkers';
  if (soort === 'branche') return `branche met code ${id}`;
  if (soort === 'functietitel') return `functietitel met code ${id}`;
  return s || 'onbekend';
}

function liCampagne(nu, sleutel) {
  const id = String(sleutel || '').split(':').pop();
  const c = ((nu && nu.campagnes) || []).find((k) => String(k.id) === id);
  return c && c.naam ? c.naam : `campagne ${id} (naam niet bekend, niet actief deze maand)`;
}

function sectieLinkedInExtra(x, nu) {
  const regels = ['LINKEDIN ADS: EXTRA DATA'];
  let soort = '';
  const rij = (r) => `${liNaam(soort, r.sleutel)} | ${getal(r.vertoningen)} vertoningen, ${getal(r.klikken)} klikken, CTR ${ctr(r.klikken, r.vertoningen)}`;
  if ((x.campagnes_vorige_maand || []).length) {
    regels.push('Vorige maand per campagne');
    x.campagnes_vorige_maand.forEach((r) => regels.push(`${liCampagne(nu, r.sleutel)} | ${euro(r.kosten)}, ${getal(r.vertoningen)} vertoningen, ${getal(r.klikken)} klikken, ${conv(r.conversies)} conversies, ${getal(r.leads)} leads`));
  }
  // Branche en functietitel geeft LinkedIn alleen als code, die laten we weg.
  const demo = [['functie', 'Functie'], ['senioriteit', 'Senioriteit'], ['bedrijfsgrootte', 'Bedrijfsgrootte']];
  demo.forEach(([k, kop]) => { soort = k; if ((x[k] || []).length) { regels.push('', `${kop} van wie de advertenties zag of aanklikte, deze maand (sortering: meeste vertoningen eerst)`); x[k].slice(0, 15).forEach((r) => regels.push(rij(r))); } });
  if ((x.advertentie_details || []).length) { regels.push('', `Advertenties in het account: ${x.advertentie_details.length}, waarvan ${x.advertentie_details.filter((a) => a.status === 'ACTIVE').length} actief (namen van de actieve hieronder).`); x.advertentie_details.filter((a) => a.status === 'ACTIVE').slice(0, 25).forEach((a) => regels.push(`${a.naam || 'zonder naam'} | status ${a.status || 'onbekend'}`)); }
  return regels.length > 1 ? regels : null;
}

function sectieMetaExtra(x) {
  const regels = ['META ADS: EXTRA DATA', 'Let op: conversies bij Meta in dit blok zijn de som van de pixel en leadacties en kunnen dubbel tellen. Gebruik ze alleen om onderdelen met elkaar te vergelijken. Het rapport is leidend voor het totaal.'];
  const kop = (r) => [r.campagne, r.advertentieset, r.advertentie].filter(Boolean).join(' > ');
  if ((x.advertenties_vorige_maand || []).length) {
    regels.push('Vorige maand per advertentie');
    x.advertenties_vorige_maand.slice().sort((a, b) => b.kosten - a.kosten).slice(0, 25).forEach((r) => regels.push(`${kop(r)} | ${euro(r.kosten)}, ${getal(r.klikken)} klikken, ${getal(r.vertoningen)} vertoningen, ${conv(r.conversies)} conversies`));
  }
  const brek = [['leeftijd_geslacht', 'Leeftijd en geslacht', (r) => `${r.leeftijd || 'onbekend'}, ${r.geslacht || 'onbekend'}`], ['regio', 'Regio', (r) => r.regio || 'onbekend'], ['apparaat', 'Apparaat', (r) => r.apparaat || 'onbekend']];
  brek.forEach(([k, titel, f]) => {
    const rijen = x[k] || [];
    if (!rijen.length) return;
    const m = {};
    rijen.forEach((r) => { const s = f(r); m[s] = m[s] || { kosten: 0, klikken: 0, vertoningen: 0, conversies: 0 }; m[s].kosten += r.kosten; m[s].klikken += r.klikken; m[s].vertoningen += r.vertoningen; m[s].conversies += r.conversies; });
    regels.push('', `${titel} deze maand`);
    Object.entries(m).sort((a, b) => b[1].kosten - a[1].kosten).slice(0, 15).forEach(([s, v]) => regels.push(`${s} | ${prestatie(v)}, CTR ${ctr(v.klikken, v.vertoningen)}`));
  });
  if ((x.advertentie_details || []).length) {
    const actief = x.advertentie_details.filter((a) => a.status === 'ACTIVE');
    regels.push('', `Advertenties met tekst (${getal(actief.length)} actief van ${getal(x.advertentie_details.length)} in het account, alleen actieve getoond)`);
    actief.slice(0, 25).forEach((a) => regels.push(`${a.campagne || ''} > ${a.advertentieset || ''} > ${a.advertentie} | status ${a.status || 'onbekend'}${a.titel ? ` | titel: ${a.titel}` : ''}${a.tekst ? ` | tekst: ${a.tekst}` : ''}${a.knop ? ` | knop ${a.knop}` : ''}`));
  }
  return regels.length > 1 ? regels : null;
}

// Cijfers uit de tabellen van het Word rapport. Het rapport is leidend, dus deze cijfers gaan voor op n8n.
// Werkt met tabellen waar de maanden in de kolommen staan (kpi per rij) en met tabellen waar de maanden in de rijen staan.
const VELD_NAMEN = [
  ['conversies', /^(conversies|leads|reserveringen|aanvragen|offerte aanvragen|offertes)\b/i],
  ['kosten', /^kosten(\s*\(.*\))?$/i],
  ['klikken', /^(klikken|clicks)\b/i],
  ['vertoningen', /^(vertoningen|impressies|weergaven)\b/i]
];

function celGetal(t) {
  const m = String(t || '').replace(/ /g, ' ').match(/-?\d[\d.\s]*(?:,\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/[.\s]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const platTekst = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&euro;/g, '€').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c))).replace(/\s+/g, ' ').trim();

function tabelNaarRijen(html) {
  return (html.match(/<tr[\s\S]*?<\/tr>/g) || []).map((r) => (r.match(/<t[dh][\s\S]*?<\/t[dh]>/g) || []).map(platTekst));
}

function cijfersUitTabel(rijen, maandNaam) {
  const uit = {};
  const mn = maandNaam.toLowerCase();
  const kort = mn.slice(0, 3);
  const isMaand = (t) => { const x = String(t || '').toLowerCase().trim(); return x === mn || x.startsWith(`${mn} `) || x === kort || x.startsWith(`${kort} `) || x.startsWith(`${kort}.`); };
  // Maanden in de kolommen: zoek de kopregel met de maand
  for (const kop of rijen) {
    const kol = kop.findIndex((c, i) => i > 0 && isMaand(c));
    if (kol < 0) continue;
    rijen.forEach((r) => {
      const def = VELD_NAMEN.find(([, re]) => re.test(String(r[0] || '').trim()));
      if (def && uit[def[0]] === undefined) { const g = celGetal(r[kol]); if (g !== null) uit[def[0]] = g; }
    });
    if (Object.keys(uit).length) return uit;
  }
  // Maanden in de rijen: de eerste cel van de rij is de maand, de kop heeft de kpi namen
  const kopRij = rijen.find((r) => r.some((c) => VELD_NAMEN.some(([, re]) => re.test(String(c).trim()))));
  const maandRij = rijen.find((r) => isMaand(r[0]));
  if (kopRij && maandRij) {
    kopRij.forEach((c, i) => {
      const def = VELD_NAMEN.find(([, re]) => re.test(String(c).trim()));
      if (def && uit[def[0]] === undefined) { const g = celGetal(maandRij[i]); if (g !== null) uit[def[0]] = g; }
    });
  }
  return uit;
}

async function leesRapportCijfers(buffer, maand) {
  const mammoth = require('mammoth');
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const blokken = html.match(/<table[\s\S]*?<\/table>|<h[1-6][\s\S]*?<\/h[1-6]>|<p[\s\S]*?<\/p>/g) || [];
  const KANALEN = [['googleAds', /google/i], ['metaAds', /meta|facebook/i], ['linkedIn', /linkedin/i], ['bingAds', /bing|microsoft/i], ['website', /website/i]];
  let kanaal = '';
  const res = {};
  blokken.forEach((b) => {
    if (b.startsWith('<table')) {
      // Eén tabel kan meerdere kanalen bevatten, met per kanaal een titelrij (één gevulde cel, bijvoorbeeld "Google Ads").
      // Daarom knippen we de tabel in stukken bij elke titelrij.
      const rijen = tabelNaarRijen(b);
      const stukken = [];
      rijen.forEach((r) => {
        const gevuld = r.filter((c) => String(c).trim());
        const titel = gevuld.length === 1 && gevuld[0].length < 40 ? KANALEN.find(([, re]) => re.test(gevuld[0])) : null;
        if (titel || !stukken.length) stukken.push({ naam: titel ? titel[0] : null, rijen: [] });
        if (!titel) stukken[stukken.length - 1].rijen.push(r);
      });
      stukken.forEach((s) => {
        const eerste = (s.rijen[0] && s.rijen[0][0]) || '';
        const k = KANALEN.find(([, re]) => re.test(eerste));
        const naam = s.naam || (k ? k[0] : kanaal);
        if (!naam || res[naam]) return;
        const c = cijfersUitTabel(s.rijen, MAANDEN[maand - 1]);
        if (Object.keys(c).length) res[naam] = c;
      });
    } else {
      const t = platTekst(b);
      if (t.length < 60) { const k = KANALEN.find(([, re]) => re.test(t)); if (k) kanaal = k[0]; }
    }
  });
  return res;
}

// Rapport uit Word: tekst in het pakket en next steps van het vorige rapport.
const MAX_RAPPORT = 40000;

function sectieRapport(tekst) {
  const t = String(tekst || '').trim();
  if (!t) return null;
  const regels = ['RAPPORT VAN DEZE MAAND (tekst uit het geuploade Word bestand, het rapport is leidend voor de cijfers)'];
  regels.push(t.length > MAX_RAPPORT ? `${t.slice(0, MAX_RAPPORT)}\n[Tekst afgekapt na ${getal(MAX_RAPPORT)} tekens]` : t);
  return regels;
}

// Next steps uit een Word bestand via de opmaak (lijst met vette titel, regeleinde en uitleg). De platte tekst plakt titel en uitleg
// aan elkaar, dus voor een .docx lezen we de HTML. Elk genummerd punt wordt een regel: "Titel: uitleg".
async function haalNextStepsDocx(buffer) {
  const mammoth = require('mammoth');
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const kop = /<(h[1-6]|p)\b[^>]*>(?:\s*<a\b[^>]*>\s*<\/a>)*\s*(?:<strong>)?\s*Next steps?\s*(?:<\/strong>)?\s*<\/\1>/gi;
  const uit = [];
  const starts = [];
  let m;
  while ((m = kop.exec(html)) !== null) starts.push(m.index + m[0].length);
  starts.forEach((start) => {
    let rest = html.slice(start);
    const volgende = rest.search(/<h[1-6][ >]/);
    if (volgende >= 0) rest = rest.slice(0, volgende);
    // Een punt is een lijstitem met een vette titel. De uitleg staat in het item zelf of in de alinea's erna.
    const blokken = rest.match(/<li[\s\S]*?<\/li>|<p\b[\s\S]*?<\/p>/g) || [];
    let huidig = null;
    const klaar = () => { if (huidig) uit.push(huidig.uitleg ? `${huidig.titel.replace(/[.:]+$/, '')}: ${huidig.uitleg}` : huidig.titel); huidig = null; };
    blokken.forEach((bl) => {
      const tekst = platTekst(bl);
      if (!tekst) return;
      if (bl.startsWith('<li')) {
        klaar();
        const sterk = bl.match(/<strong>([\s\S]*?)<\/strong>/);
        const titel = sterk ? platTekst(sterk[1]) : '';
        if (titel && titel !== tekst && tekst.startsWith(titel)) huidig = { titel, uitleg: tekst.slice(titel.length).trim() };
        else huidig = { titel: tekst, uitleg: '' };
      } else if (huidig) {
        huidig.uitleg = `${huidig.uitleg} ${tekst}`.trim();
      }
    });
    klaar();
  });
  return uit;
}

// Zoekt de next steps in de tekst van een rapport. Word nummering zit niet in de platte tekst, dus we zoeken op de kop Next steps
// en nemen de zinnen eronder tot de volgende kop. Dylan controleert het resultaat in het portaal.
function haalNextSteps(tekst) {
  const alle = String(tekst || '').split(/\n+/).map((r) => r.trim()).filter(Boolean);
  const uit = [];
  let kanaal = '';
  const isKop = (r) => r.length < 60 && !/[.!?:]$/.test(r);
  for (let i = 0; i < alle.length; i++) {
    const r = alle[i];
    if (/^next steps?\b/i.test(r) && r.length < 40) {
      for (let j = i + 1; j < alle.length; j++) {
        const z = alle[j];
        if (isKop(z) || /^learnings?\b/i.test(z)) break;
        uit.push((kanaal ? `${kanaal}: ` : '') + z.replace(/^(\d+[.)]|[-\u2022*])\s*/, ''));
        i = j;
      }
    } else if (isKop(r) && /(google|meta|linkedin|bing|seo|website|overkoepelend)/i.test(r)) {
      kanaal = r.replace(/[:\u2013-].*$/, '').trim();
    }
  }
  return uit;
}

// Vaste opdracht bovenaan elk pakket. Zo hoeft er in ChatGPT geen losse prompt bij en wordt de data diep gebruikt.
const isTalents = (klant) => /Talents$/.test(String(klant || ''));

// House of Talents: werving en selectie (midlancers), met een eigen opbouw. Gebaseerd op de verstuurde rapporten van november 2026.
const OPDRACHT_HOT = [
  'HOUSE OF TALENTS: ZO ZIJN DE LEARNINGS OPGEBOUWD (gaat voor op de opdracht hierboven als ze botsen)',
  'Het doel is meestal sollicitaties van ervaren kandidaten via Google Ads en zichtbaarheid of aanvragen (whitepaper, test) via LinkedIn. Gebruik de woorden die bij de klant en het rapport horen, niet webshoptaal.',
  'Opbouw: eerst Google Ads, dan LinkedIn Ads (alleen wat deze maand liep), daarna Next steps. Geen kopje Website en geen afsluiter Overkoepelend.',
  'Binnen elk kanaal twee tot vier blokjes met een korte tussenkop die de conclusie zegt, bijvoorbeeld "Meer klikken, maar geen sollicitaties". Daaronder een of twee korte alinea\'s.',
  'Google Ads: eerst het resultaat tegenover vorige maand (sollicitaties of conversies, kosten, klikken, klikprijs), dan per vacature of campagne wat opvalt, dan een paar echte zoekopdrachten tussen aanhalingstekens en of ze bij de functie passen.',
  'LinkedIn Ads: eerst wat het opleverde, dan welke advertentie of vorm (beeld of video) wat deed, dan welke functies en ervaringsniveaus de advertenties aanklikten.',
  'Wees eerlijk over wat de cijfers niet laten zien ("dat kunnen we niet met zekerheid zeggen", "bij deze aantallen heeft een conversie veel invloed"). Leg verbanden alleen als voorzichtige verklaring.',
  'Noem wat we deze maand hebben gedaan alleen als het uit de wijzigingen, de context of de actiepunten blijkt.',
  'Next steps: circa drie. Elk begint met een korte titelzin ("Zoekopdrachten gerichter maken."), dan wat we doen, het cijfer dat de aanleiding is en wanneer we vergelijken. Een strategische keuze die we samen met de klant maken (doelen, functies, budget) mag als een van de punten.'
];

const OPDRACHT = [
  'OPDRACHT VOOR CHATGPT (lees dit eerst)',
  'Schrijf de learnings en next steps van deze maand voor deze klant, in de schrijfstijl van Dylan en in de opbouw van het bijgevoegde rapport.',
  'Werkwijze:',
  '1. Loop eerst alle onderdelen van dit pakket langs, per kanaal, voordat je schrijft. Gebruik de data op campagne, groep, zoekterm, advertentie, doelgroep, apparaat, regio en landingspagina, niet alleen de totalen. Een learning die alleen de hoofdlijn herhaalt uit het rapport is niet genoeg: zoek per kanaal wat erachter zit.',
  '2. Bepaal per kanaal wat de data laat zien en wat niet. Maak geen beweringen die de cijfers niet dragen. Noem kleine aantallen als klein.',
  '3. Het rapport is leidend voor de totalen. Cijfers uit het pakket gebruik je om te verklaren waar een verschil vandaan komt.',
  '4. Gebruik de context van Dylan en de status van de actiepunten van vorige maand. Een actiepunt dat niet is opgepakt, noem je eerlijk, en je beslist of het terugkomt.',
  '5. Next steps: kies circa drie punten voor de hele maand, de punten met de meeste impact. Elk punt is een concrete actie die wij uitvoeren, geen onderzoek. Een goed punt bevat: (a) wat we precies doen, met een werkwoord als uitsluiten, verhogen, verlagen, pauzeren, toevoegen, verplaatsen of testen, (b) waarop dat slaat, met de naam van de campagne, groep, zoekterm, doelgroep of advertentie, (c) hoeveel, bijvoorbeeld een bedrag per dag of een aantal zoektermen, (d) het cijfer uit de data dat de aanleiding is, en (e) wanneer we het resultaat beoordelen en wat we dan beslissen. Gebruik de lijst KANDIDAAT ACTIES in dit pakket als startpunt.',
  '5b. Verboden in next steps: bekijken, beoordelen, uitzoeken, onderzoeken, bespreken, meenemen, verder aanscherpen, verder uitwerken, verder sturen, in kaart brengen, de rol van een kanaal meenemen. Zulke punten zijn vaag. Schrijf wat we na het bekijken gaan doen. Slecht: \"We beoordelen zoekopdrachten in de campagne.\" Goed: \"We sluiten in oktober de 8 zoekopdrachten zonder conversie uit die samen € 55 kostten, en we verlagen het dagbudget van € 6 naar € 4. Halen we in november nog geen conversie uit deze campagne, dan pauzeren we hem.\" Is er in de data geen concrete actie te onderbouwen, noem dan een kleine test met een duidelijke meting in plaats van een vaag onderzoek.',
  '6. Noem de bron niet in de tekst. Schrijf niet "volgens Google Ads", "volgens het platform", "volgens het pakket" of "volgens de data". Schrijf het cijfer als feit: "de campagne leverde 10 conversies op". Alleen als het rapport en het platform echt verschillen en dat verschil voor de klant van belang is, benoem je het verschil.',
  '6b. Gebruik de vergelijkingen met vorige maand en het verloop over drie maanden om te laten zien wat er veranderd is en waarom. Noem een verschil pas als het genoeg klikken of conversies betreft. Gebruik de locatiecijfers voor regio en stad alleen bij voldoende klikken.',
  '6c. Kijk altijd naar het blok WIJZIGINGEN IN HET ACCOUNT, zowel bij het schrijven van de learnings als bij de next steps. Beoordeel zelf of er wijzigingen in staan die het benoemen waard zijn, bijvoorbeeld veel wijzigingen op zoekwoordniveau, nieuwe of aangepaste targeting, budget of biedstrategie, of nieuwe en gepauzeerde campagnes en advertenties. Noem alleen wat iets toevoegt voor de klant en leg alleen een verband met de resultaten als de cijfers dat laten zien. Staat er geen wijziging in of zijn ze niet te beoordelen, dan noem je ze niet en maak je er ook geen opmerking over.',
  '7. Controleer voor je antwoord geeft elk cijfer en elke bewering tegen het pakket. Wat het pakket niet laat zien, laat je weg of zet je onder een korte regel "Wat ik niet kon zien".',
  'Het ruwe concept onderaan is alleen een startpunt. Maak er een betere versie 2.0 van op basis van alle data.'
];

// Concrete kandidaat acties, direct uit de data. ChatGPT kiest hieruit de sterkste en maakt ze af.
function sectieKandidaten(g, exG, nota) {
  const onbekend = !!(nota && nota.onbekend);
  const regels = ['KANDIDAAT ACTIES (uit de data, ter keuze voor de next steps)'];
  const totKosten = som(g.campagnes, 'kosten');
  const totConv = som(g.campagnes, 'conversies');
  const gem = totConv > 0 ? totKosten / totConv : null;
  const termen = g.zoektermen || [];
  const drempel = Math.max(5, gem ? gem * 5 : 5);
  const weg = termen.filter((r) => Number(r.conversies) === 0 && Number(r.kosten) >= drempel).sort((a, b) => b.kosten - a.kosten);
  if (weg.length && !onbekend) {
    regels.push(`Zoektermen uitsluiten: ${getal(weg.length)} zoektermen zonder conversie met minimaal ${euro(drempel)} kosten, samen ${euro(som(weg, 'kosten'))}. Grootste: ${weg.slice(0, 8).map((r) => `${r.zoekterm} (${euro(r.kosten)}, ${getal(r.klikken)} klikken, campagne ${r.campagne})`).join('; ')}.`);
  }
  // Alleen campagnen die nu nog aan staan: een gepauzeerde campagne kun je niet meer verlagen of pauzeren.
  const camp = (g.campagnes || []).filter((c) => Number(c.kosten) >= 25 && (!c.status || c.status === 'ENABLED'));
  const metConv = camp.filter((c) => Number(c.conversies) > 0).sort((a, b) => a.kosten / a.conversies - b.kosten / b.conversies);
  if (metConv.length >= 2) {
    const goed = metConv[0]; const slecht = metConv[metConv.length - 1];
    if (slecht.kosten / slecht.conversies > 2 * (goed.kosten / goed.conversies)) {
      regels.push(`Budget verschuiven: ${goed.campagne} kost ${perConv(goed.kosten, goed.conversies)} per conversie (${euro(goed.kosten)} kosten), ${slecht.campagne} kost ${perConv(slecht.kosten, slecht.conversies)} per conversie (${euro(slecht.kosten)} kosten).`);
    }
  }
  if (!onbekend) camp.filter((c) => Number(c.conversies) === 0).forEach((c) => regels.push(`Campagne zonder conversie: ${c.campagne} kostte ${euro(c.kosten)} met ${getal(c.klikken)} klikken en 0 conversies. Kandidaat om budget te verlagen of te pauzeren.`));
  const inst = ((exG && exG.campagne_instellingen) || []).filter((r) => r.campagneStatus === 'ENABLED' && Number(r.verlorenDoorBudget) >= 0.1);
  inst.forEach((r) => regels.push(`Budget verhogen: ${r.campagne} liep ${nf(Number(r.verlorenDoorBudget) * 100, 0)}% van de vertoningen mis door budget (dagbudget ${r.budgetPerDag !== undefined ? euro(r.budgetPerDag) : 'onbekend'}, biedstrategie ${r.biedstrategie || 'onbekend'}).`));
  const apparaat = (exG && exG.apparaten) || [];
  if (apparaat.length) {
    const perApp = samenTelPer(apparaat, 'apparaat').filter(([, v]) => v.kosten >= 25 && v.conversies > 0).sort((a, b) => a[1].kosten / a[1].conversies - b[1].kosten / b[1].conversies);
    if (perApp.length >= 2) {
      const [k1, v1] = perApp[0]; const [k2, v2] = perApp[perApp.length - 1];
      if (v2.kosten / v2.conversies > 2 * (v1.kosten / v1.conversies)) regels.push(`Biedingen per apparaat: ${APPARAAT[k1] || k1} kost ${perConv(v1.kosten, v1.conversies)} per conversie, ${APPARAAT[k2] || k2} ${perConv(v2.kosten, v2.conversies)}. Kandidaat om het bod op ${APPARAAT[k2] || k2} te verlagen.`);
    }
  }
  const paginas = ((exG && exG.landingspaginas) || []).filter((r) => Number(r.klikken) >= 30 && Number(r.conversies) === 0).sort((a, b) => b.kosten - a.kosten).slice(0, 3);
  if (!onbekend) paginas.forEach((r) => regels.push(`Landingspagina: ${r.url} kreeg ${getal(r.klikken)} klikken voor ${euro(r.kosten)} zonder conversie. Kandidaat om de pagina of de advertentie die ernaar verwijst aan te passen.`));
  if (regels.length === 1) regels.push('Uit de Google data volgt geen duidelijke kandidaat. Kies een kleine test met een duidelijke meting.');
  regels.push('Dit zijn voorstellen op basis van de cijfers, geen besluiten. Kies de sterkste, controleer ze tegen de rest van het pakket en werk ze uit tot concrete next steps. Voor Meta, LinkedIn en Bing zoek je zelf kandidaten in hun blokken.');
  return regels;
}

// Locaties en vergelijkingen over maanden (uit de extra data workflow).
function geoNaamKaart(exG) {
  const k = {};
  ((exG && exG.geo_namen) || []).forEach((r) => { k[r.sleutel] = r.naam || r.sleutel; });
  return k;
}

function perLocatie(rijen, veld, namen) {
  const kaart = {};
  (rijen || []).forEach((r) => {
    const code = r[veld];
    if (!code) return;
    const x = kaart[code] || (kaart[code] = { naam: namen[code] || 'onbekende locatie', vertoningen: 0, klikken: 0, kosten: 0, conversies: 0 });
    x.vertoningen += Number(r.vertoningen || 0); x.klikken += Number(r.klikken || 0); x.kosten += Number(r.kosten || 0); x.conversies += Number(r.conversies || 0);
  });
  return Object.values(kaart);
}

function sectieLocaties(exG) {
  if (!exG) return null;
  const namen = geoNaamKaart(exG);
  const regio = perLocatie(exG.locaties_regio, 'regioCode', namen).sort((a, b) => b.kosten - a.kosten);
  const stad = perLocatie(exG.locaties_stad, 'stadCode', namen).sort((a, b) => b.kosten - a.kosten);
  if (!regio.length && !stad.length) return null;
  const regels = ['GOOGLE ADS: LOCATIES DEZE MAAND (van de locaties waar mensen zich bevonden, over alle campagnes samen)'];
  const regel = (r) => `${r.naam} | ${prestatie(r)} | kosten per conversie: ${perConv(r.kosten, r.conversies)}`;
  if (regio.length) {
    regels.push('Per regio (op kosten):');
    lijstTot(regio, 15).forEach((r) => regels.push(typeof r === 'string' ? r : regel(r)));
  }
  if (stad.length) {
    regels.push('Per stad (op kosten):');
    lijstTot(stad, 20).forEach((r) => regels.push(typeof r === 'string' ? r : regel(r)));
    const metConv = stad.filter((r) => r.conversies > 0).sort((a, b) => b.conversies - a.conversies).slice(0, 10);
    if (metConv.length) { regels.push('Steden met de meeste conversies:'); metConv.forEach((r) => regels.push(regel(r))); }
    const zonder = stad.filter((r) => r.conversies === 0 && r.kosten >= 15).slice(0, 8);
    if (zonder.length) { regels.push('Steden met kosten maar zonder conversie:'); zonder.forEach((r) => regels.push(regel(r))); }
  }
  regels.push('Let op: locatie cijfers dekken niet altijd de volledige kosten, bijvoorbeeld door campagnes zonder locatiedata. Trek alleen conclusies over locaties met genoeg klikken.');
  return regels;
}

const sleutelZw = (r) => [r.campagne, r.advertentiegroep, r.zoekwoord, r.zoekwoordType].join('|||');

function sectieZoekwoordenVergelijking(g, exG) {
  const nu = (g && g.zoekwoorden) || [];
  const voor = (exG && exG.zoekwoorden_vorige_maand) || [];
  if (!nu.length || !voor.length) return null;
  const vm = {};
  voor.forEach((r) => { vm[sleutelZw(r)] = r; });
  const rijen = nu.slice().sort((a, b) => b.kosten - a.kosten).slice(0, 30);
  const regels = ['GOOGLE ADS: ZOEKWOORDEN VERGELEKEN MET VORIGE MAAND (top 30 op kosten deze maand)'];
  rijen.forEach((r) => {
    const v = vm[sleutelZw(r)];
    const kop = `${r.zoekwoord} (${MATCH[r.zoekwoordType] || r.zoekwoordType}) | ${r.campagne}, groep ${r.advertentiegroep}`;
    if (!v) { regels.push(`${kop} | deze maand: ${prestatie(r)} | vorige maand: geen vertoningen of nieuw`); return; }
    regels.push(`${kop} | deze maand: ${prestatie(r)} | vorige maand: ${prestatie(v)} | verschil kosten ${verschil(r.kosten, v.kosten)}, klikken ${verschil(r.klikken, v.klikken)}, conversies ${verschil(r.conversies, v.conversies)}`);
  });
  return regels;
}

function sectieLandingspaginasVergelijking(exG) {
  const nu = (exG && exG.landingspaginas) || [];
  const voor = (exG && exG.landingspaginas_vorige_maand) || [];
  if (!nu.length || !voor.length) return null;
  const vm = {};
  voor.forEach((r) => { vm[r.url] = r; });
  const regels = ['GOOGLE ADS: LANDINGSPAGINAS VERGELEKEN MET VORIGE MAAND (top 30 op kosten deze maand)'];
  nu.slice().sort((a, b) => b.kosten - a.kosten).slice(0, 30).forEach((r) => {
    const v = vm[r.url];
    if (!v) { regels.push(`${r.url} | deze maand: ${prestatie(r)} | vorige maand: niet in de top of nieuw`); return; }
    regels.push(`${r.url} | deze maand: ${prestatie(r)} | vorige maand: ${prestatie(v)} | verschil klikken ${verschil(r.klikken, v.klikken)}, conversies ${verschil(r.conversies, v.conversies)}`);
  });
  return regels;
}

function maandNaam(datum) {
  const m = Number(String(datum || '').slice(5, 7));
  return m >= 1 && m <= 12 ? MAANDEN[m - 1] : String(datum || '');
}

function perMaandRegels(rijen, sleutelFn, kopFn) {
  const groepen = {};
  (rijen || []).forEach((r) => { const k = sleutelFn(r); (groepen[k] = groepen[k] || { kop: kopFn(r), maanden: [] }).maanden.push(r); });
  return Object.values(groepen)
    .sort((a, b) => som(b.maanden, 'kosten') - som(a.maanden, 'kosten'))
    .map((x) => `${x.kop} | ${x.maanden.sort((a, b) => String(a.maand).localeCompare(String(b.maand))).map((m) => `${maandNaam(m.maand)}: ${prestatie(m)}`).join(' | ')}`);
}

function sectieMaandverloop(exG) {
  if (!exG) return null;
  const camp = perMaandRegels(exG.campagnes_per_maand, (r) => r.campagne, (r) => r.campagne);
  const groep = perMaandRegels(exG.groepen_per_maand, (r) => `${r.campagne}|||${r.advertentiegroep}`, (r) => `${r.campagne}, groep ${r.advertentiegroep}`);
  if (!camp.length && !groep.length) return null;
  const regels = ['GOOGLE ADS: VERLOOP OVER DE LAATSTE DRIE MAANDEN (maanden naast elkaar, op totale kosten)'];
  if (camp.length) { regels.push('Per campagne:'); lijstTot(camp, 15).forEach((x) => regels.push(x)); }
  if (groep.length) { regels.push('Per advertentiegroep:'); lijstTot(groep, 25).forEach((x) => regels.push(x)); }
  return regels;
}

// Verloop per kanaal: de totalen van maximaal zes maanden uit Rapportage Maanddata, zodat de learnings op elkaar kunnen voortbouwen.
// Voor de maanden die in het geuploade rapport staan gaat het rapport voor. Alle cijfers worden hier berekend, niets wordt geschat.
const VERLOOP_MAANDEN = 6;
const VERLOOP_KANALEN = [['googleAds', 'Google Ads'], ['bingAds', 'Bing Ads'], ['metaAds', 'Meta Ads'], ['linkedIn', 'LinkedIn Ads']];
// Klanten waarvan Meta vanaf deze maand met linkklikken en een nieuwe telling in de maanddata staat. Oudere Meta maanden zijn daar niet mee te vergelijken.
const META_VERGELIJKBAAR_VANAF = { SPAWW: '2026-09', Interfastfood: '2026-09', 'J. van Doorn': '2026-09' };

const periodeSleutel = (p) => `${p.jaar}-${String(p.maand).padStart(2, '0')}`;

function nieuwsteRij(rijen, klant, jaar, maand) {
  return (rijen || []).filter((r) => r.klant === klant && Number(r.jaar) === jaar && Number(r.maand) === maand)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || Number(b.id || 0) - Number(a.id || 0))[0];
}

function leesData(rij) {
  try { return rij ? JSON.parse(rij.data) : null; } catch (err) { return null; }
}

// Het rapport gaat per kanaal en per cijfer voor op de maanddata.
function metRapport(data, cijfers) {
  if (!cijfers || typeof cijfers !== 'object' || !Object.keys(cijfers).length) return data;
  const uit = { ...(data || {}) };
  Object.entries(cijfers).forEach(([k, v]) => { uit[k] = { ...(uit[k] || {}), ...v }; });
  return uit;
}

// Cijfers die zijn opgehaald voordat de maand voorbij was, zijn mogelijk niet compleet.
function voorEindeMaand(rij, p) {
  const opgehaald = Date.parse((rij && (rij.createdAt || rij.updatedAt)) || '');
  return Number.isFinite(opgehaald) && opgehaald < Date.UTC(p.jaar, p.maand, 1) - 2 * 3600000;
}

function sectieKanaalVerloop({ rijen, klant, jaar, maand, huidig, verloopCijfers }) {
  const perioden = [{ jaar, maand }];
  while (perioden.length < VERLOOP_MAANDEN) perioden.unshift(vorigePeriode(perioden[0].jaar, perioden[0].maand));
  const maanden = perioden.map((p, i) => {
    const dezeMaand = i === perioden.length - 1;
    const rij = nieuwsteRij(rijen, klant, p.jaar, p.maand);
    // Het rapport toont deze maand en de twee maanden ervoor.
    const uitRapport = !dezeMaand && i >= perioden.length - 3 && verloopCijfers ? verloopCijfers[p.maand] : null;
    return { p, data: dezeMaand ? huidig : metRapport(leesData(rij), uitRapport), onvolledig: !dezeMaand && voorEindeMaand(rij, p) };
  });
  const heeftCijfers = (k) => !!k && ['kosten', 'klikken', 'conversies'].some((v) => Number(k[v]) > 0);
  const getalOf = (v, f, naam) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? `${naam} onbekend` : f(Number(v)));
  const blokken = [];
  let metaOuderWeggelaten = false;
  let onvolledig = false;
  VERLOOP_KANALEN.forEach(([sleutel, naam]) => {
    let lijst = maanden.filter((m) => heeftCijfers(m.data && m.data[sleutel]));
    // Zonder cijfers deze maand hoort het kanaal niet bij dit rapport.
    if (!lijst.some((m) => m === maanden[maanden.length - 1])) return;
    const vanaf = sleutel === 'metaAds' ? META_VERGELIJKBAAR_VANAF[klant] : null;
    if (vanaf && periodeSleutel({ jaar, maand }) >= vanaf) {
      const over = lijst.filter((m) => periodeSleutel(m.p) >= vanaf);
      if (over.length < lijst.length) metaOuderWeggelaten = true;
      lijst = over;
    }
    if (lijst.length < 2) return;
    blokken.push('', naam);
    lijst.forEach((m) => {
      const k = m.data[sleutel];
      const kosten = getalOf(k.kosten, euro, 'kosten');
      const delen = [
        kosten.endsWith('onbekend') ? kosten : `${kosten} kosten`,
        getalOf(k.klikken, (v) => `${getal(v)} klikken`, 'klikken'),
        getalOf(k.conversies, (v) => `${conv(v)} conversies`, 'conversies')
      ];
      if (Number(k.conversies) > 0 && Number(k.kosten) > 0) delen.push(`${euro(Number(k.kosten) / Number(k.conversies))} per conversie`);
      if (m.onvolledig) onvolledig = true;
      blokken.push(`${MAANDEN[m.p.maand - 1]} ${m.p.jaar}${m.onvolledig ? ' (opgehaald voor het einde van de maand)' : ''}: ${delen.join(', ')}`);
    });
  });
  if (!blokken.length) return null;
  const regels = [
    `VERLOOP PER KANAAL (totalen van maximaal ${VERLOOP_MAANDEN} maanden, volgens de rapportages)`,
    'Gebruik dit om te zien of iets deze maand nieuw is, al langer loopt of een uitschieter is. Noem het verloop alleen als het iets verklaart over deze maand en som de maanden niet op. Gaat het om een verschil dat deze cijfers niet verklaren, bedenk dan geen oorzaak.',
    'Staat een maand er niet bij, dan zijn er geen cijfers. Zeg daar niets over.'
  ];
  if (metaOuderWeggelaten) regels.push('Meta maanden van voor september 2026 zijn weggelaten, omdat die anders zijn geteld. Vergelijk Meta niet met oudere rapportages.');
  if (onvolledig) regels.push('Een maand die voor het einde van de maand is opgehaald, is mogelijk niet compleet. Trek daar geen conclusie uit.');
  return [...regels, ...blokken];
}

// Namen van locaties ophalen in een tweede aanroep (de eerste geeft alleen codes).
async function haalGeoNamen({ klant, jaar, maand }, extra) {
  const exG = extra && extra.google;
  if (!exG) return extra;
  const codes = (rijen, veld, n) => {
    const kaart = {};
    (rijen || []).forEach((r) => { if (r[veld]) kaart[r[veld]] = (kaart[r[veld]] || 0) + Number(r.kosten || 0) + Number(r.klikken || 0) / 1000; });
    return Object.entries(kaart).sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => e[0]);
  };
  const ids = [...codes(exG.locaties_regio, 'regioCode', 40), ...codes(exG.locaties_stad, 'stadCode', 150)];
  if (!ids.length) return extra;
  try {
    const res = await fetch(`${N8N_BASE_URL}/webhook/learningspakket-extra`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(aanvraagBody(klant, jaar, maand, { geoIds: ids })), signal: AbortSignal.timeout(60000)
    });
    const raw = await res.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (err) { /* geen json */ }
    if (Array.isArray(data)) data = data[0];
    const namen = data && data.google && data.google.geo_namen;
    if (res.ok && Array.isArray(namen)) exG.geo_namen = namen;
    else (exG.fouten = exG.fouten || []).push({ query: 'geo_namen', fout: `status ${res.status}` });
  } catch (err) {
    (exG.fouten = exG.fouten || []).push({ query: 'geo_namen', fout: err.message });
  }
  return extra;
}

function bouwTekst({ klant, jaar, maand, context, actiepunten, verdieping, opties, rapportData, rapportTekst, opdracht, kop, voorSecties, naSecties, zonderActiepunten, kanttekeningen, verloop, siteActies, meldingen }) {
  const opt = opties || {};
  const o = new Proxy({}, { get: (_, k) => opt[k] !== false });
  const ex = (verdieping && verdieping.extra) || {};
  const exG = ex.google || null;
  let g = (verdieping && verdieping.google) || null;
  if (g && exG) g = metGroepStatus(g, exG);
  let nota = null;
  if (g) {
    const t = toerekenen(g, rapportData && rapportData.googleAds ? rapportData.googleAds.conversies : null);
    g = t.g; nota = t.nota;
    if (nota.onbekend && meldingen) meldingen.push(`Google Ads meet 0 conversies, jouw rapport ${conv(nota.rapport)}. Ze zijn niet aan een campagne gekoppeld. Weet je waar ze bij horen, zet dat dan bij de context en maak het pakket opnieuw.`);
  }
  const delen = [];
  delen.push(kop || [`LEARNINGSPAKKET ${klant.toUpperCase()}, ${MAANDEN[maand - 1].toUpperCase()} ${jaar}`,
    'Dit pakket hoort bij het rapport met de maanddata. Het rapport is leidend: waar het platform minder conversies toont dan het rapport (bijvoorbeeld door handmatig toegevoegde conversies), is het verschil toegerekend aan een campagne en duidelijk als toegerekend gemarkeerd. Alle cijfers hieronder gaan over deze maand, tenzij erbij staat dat het vorige maand is.']);
  delen.push(opdracht || OPDRACHT);
  if (!opdracht && isTalents(klant)) delen.push(OPDRACHT_HOT);
  delen.push(['CONTEXT VAN DYLAN', context && String(context).trim() ? String(context).trim() : 'Geen extra context aangegeven.']);
  (voorSecties || []).forEach((x) => { if (x) delen.push(x); });
  if (verloop) delen.push(verloop);
  if (siteActies) delen.push(siteActies);
  if (!zonderActiepunten) delen.push(sectieActiepunten(actiepunten));
  if (rapportTekst) { const rp = sectieRapport(rapportTekst); if (rp) delen.push(rp); }
  if (g) {
    delen.push(['AFSTEMMING MET HET RAPPORT (Google Ads conversies)', nota.uitleg]);
    delen.push(sectieOpvallend(g, nota));
    delen.push(sectieKandidaten(g, exG, nota));
    delen.push(sectieCampagnes(g, !!o.vorigeMaand), sectieGroepen(g, !!o.vorigeMaand), sectieZoektermenAlles(g));
    if (o.zoekwoorden) delen.push(sectieZoekwoorden(g));
    if (o.advertenties) delen.push(sectieAdvertenties(g));
    if (o.producten) delen.push(sectieProducten(g));
    if (o.uitsluitingen) delen.push(sectieUitsluitingen(g));
    if (o.wijzigingen) delen.push(sectieWijzigingen(g));
    if (o.drieMaanden && sectieAccount(g).length) delen.push(sectieAccount(g));
    if (o.extra && exG) {
      [sectiePmax(exG, g), sectieAssetgroepen(exG), sectieInstellingen(exG), sectieApparaten(exG), sectieWeekdagen(exG), sectieLandingspaginas(exG), sectieConversieacties(exG), sectieLocaties(exG), sectieZoekwoordenVergelijking(g, exG), sectieLandingspaginasVergelijking(exG), sectieMaandverloop(exG)].forEach((x) => { if (x) delen.push(x); });
    }
  } else {
    delen.push(['GOOGLE ADS', 'Geen Google Ads data opgehaald voor deze klant.']);
  }
  if (o.linkedin) {
    delen.push(sectieLinkedIn(verdieping && verdieping.linkedin, ex.linkedin, rapportData && rapportData.linkedIn ? rapportData.linkedIn.conversies : null));
    if (o.extra && ex.linkedin) { const x = sectieLinkedInExtra(ex.linkedin, verdieping && verdieping.linkedin); if (x) delen.push(x); }
  }
  if (o.meta) {
    delen.push(sectieMeta(verdieping && verdieping.meta));
    if (o.extra && ex.meta) { const x = sectieMetaExtra(ex.meta); if (x) delen.push(x); }
  }
  (naSecties || []).forEach((x) => { if (x) delen.push(x); });
  const waarschuwingen = [...(kanttekeningen || [])];
  if (g && (g.fouten || []).length) g.fouten.forEach((f) => waarschuwingen.push(`Google query "${f.query}" gaf een fout: ${f.fout}`));
  if (g && (g.afgekapt || []).length) waarschuwingen.push(`Deze Google onderdelen zijn afgekapt omdat er meer rijen waren: ${g.afgekapt.join(', ')}`);
  ['google', 'linkedin', 'meta'].forEach((k) => { if (ex[k] && (ex[k].fouten || []).length) ex[k].fouten.forEach((f) => waarschuwingen.push(`Extra ${k} data, onderdeel "${f.query}" gaf een fout: ${f.fout}`)); });
  if (ex.fout) waarschuwingen.push(`De extra data kon niet worden opgehaald: ${ex.fout}`);
  if (waarschuwingen.length) delen.push(['KANTTEKENINGEN BIJ DE DATA', ...waarschuwingen]);
  return delen.filter(Boolean).map((d) => d.join('\n')).join('\n\n');
}


// Concept learnings en next steps. Een ruw concept in Dylans schrijfstijl, geschreven met OpenAI (OPENAI_API_KEY staat al in Render).
// ChatGPT maakt er daarna een versie 2.0 van op basis van alle data en het rapport.
const fs = require('fs');
const path = require('path');
const lees = (naam) => { try { return fs.readFileSync(path.join(__dirname, '..', 'config', naam), 'utf8'); } catch (err) { return ''; } };

const CONCEPT_KOP = [
  'RUW CONCEPT LEARNINGS EN NEXT STEPS (versie 1)',
  'Dit is een ruw concept en geen eindtekst. ChatGPT: maak hier een versie 2.0 van op basis van alle data in dit pakket en het bijgevoegde rapport. Verbeter de zinsopbouw en woordkeuze en schrijf het in Dylans schrijfstijl. Controleer elk cijfer en elke bewering tegen de data, haal weg wat de data niet laat zien en vul aan waar de data meer vertelt. Gebruik dit concept alleen als ruwe basis.'
];

function conceptSysteem(klant) {
  const hot = isTalents(klant);
  return [
    'Je schrijft een ruw concept voor de learnings en next steps van een maandrapportage voor online marketing, op basis van het pakket dat de gebruiker plakt. Een ander model maakt er daarna een betere versie van, dus werk netjes maar hoef niet te polijsten.',
    '',
    'Eisen voor dit pakket (deze gaan voor op de schrijfwijzer hieronder):',
    '1. Gebruik alleen cijfers en feiten uit het pakket. Verzin niets. Als iets niet in het pakket staat, schrijf je er niet over.',
    '2. Het rapport is leidend. Conversies die in het pakket als toegerekend zijn gemarkeerd, noem je conversies volgens het rapport. Schrijf nooit dat het platform ze mat en nooit dat een zoekterm of groep hierdoor "geen conversie" had als er toegerekende conversies bij die campagne staan zonder dat bekend is waar ze bij horen. Schrijf dan over kosten en klikken.',
    '3. Zeg alleen dat een campagne of groep nu aan of uit staat als de status nu in het pakket staat. De status van advertentiegroepen ontbreekt vaak: zeg daar dan niets over.',
    '4. Zoektermen dekken vaak maar een deel van de kosten. Noem dat als je conclusies over zoektermen trekt.',
    '5. Schrijf per kanaal dat in het pakket staat: Learnings en Next steps. Next steps voor de hele maand zijn circa drie sterke genummerde punten met de meeste impact, actief geformuleerd ("we sluiten uit", "we geven meer budget"), met de aanleiding in cijfers en waar mogelijk een beslismoment.',
    '5b. Kijk naar de wijzigingen in het account. Noem alleen wijzigingen die iets toevoegen voor de klant (bijvoorbeeld zoekwoorden specifieker maken of targeting aanpassen) en leg alleen een verband met de resultaten als de cijfers dat laten zien. Staat er niets benoemenswaardigs, zeg er dan niets over.',
    '6. Verwerk de context van de gebruiker en de status van de actiepunten van vorige maand als die in het pakket staan.',
    '7. Sluit af met een korte regel Wat ik niet kon zien, waarin je opnoemt welke data ontbrak en waar je dus niets over zegt.',
    '8. Schrijf in het Nederlands. Geen streepjes als leesteken, geen emoticons, geen vet. Schrijf cijfers als feit en noem de bron niet in de tekst (dus niet "volgens Google Ads" of "volgens het platform").',
    '',
    'SCHRIJFWIJZER',
    lees('schrijfwijzer-learnings.md'),
    '',
    'VOORBEELD VAN DE STIJL (andere klant en andere maand, gebruik de cijfers en feiten hieruit nooit)',
    lees(hot ? 'voorbeeld-learnings-hot.txt' : 'voorbeeld-learnings.txt')
  ].join('\n');
}

async function schrijfConcept(pakketTekst, klant) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { tekst: null, reden: 'OPENAI_API_KEY staat niet in Render, dus er is geen concept geschreven.' };
  try {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-5.5', instructions: conceptSysteem(klant), input: pakketTekst, reasoning: { effort: 'low' } }),
      signal: AbortSignal.timeout(150000)
    });
    if (!res.ok) return { tekst: null, reden: `Het concept schrijven mislukte (status ${res.status}): ${(await res.text().catch(() => '')).slice(0, 200)}` };
    const data = await res.json();
    let tekst = typeof data.output_text === 'string' ? data.output_text : '';
    if (!tekst) for (const o of data.output || []) for (const c of o.content || []) if (c.type === 'output_text') tekst += c.text || '';
    tekst = tekst.trim();
    return tekst ? { tekst, reden: null } : { tekst: null, reden: 'Het concept was leeg.' };
  } catch (err) {
    return { tekst: null, reden: `Het concept schrijven mislukte: ${err.message}` };
  }
}

async function maakPakket({ klant, jaar, maand, context, actiepunten, opties, rapportTekst, rapportCijfers, verloopCijfers }) {
  klant = String(klant || '').trim();
  jaar = Number(jaar); maand = Number(maand);
  if (!klant) throw new Error('Kies een klant.');
  if (!(maand >= 1 && maand <= 12) || !(jaar >= 2024 && jaar <= 2100)) throw new Error('Maand of jaar klopt niet.');
  const [verdieping, extra, rijen] = await Promise.all([haalVerdieping({ klant, jaar, maand }), haalExtra({ klant, jaar, maand }), alleRijen(MAANDDATA_TABLE_ID).catch(() => [])]);
  verdieping.extra = await haalGeoNamen({ klant, jaar, maand }, extra);
  const rapportData = metRapport(leesData(nieuwsteRij(rijen, klant, jaar, maand)), rapportCijfers);
  const verloop = sectieKanaalVerloop({ rijen, klant, jaar, maand, huidig: rapportData, verloopCijfers });
  const p = vorigePeriode(jaar, maand);
  const siteActies = sectieSiteActies(klant, jaar, maand, rapportData, leesData(nieuwsteRij(rijen, klant, p.jaar, p.maand)));
  const meldingen = [];
  let tekst = bouwTekst({ klant, jaar, maand, context, actiepunten, verdieping, opties, rapportData, rapportTekst, verloop, siteActies, meldingen });
  const concept = await schrijfConcept(tekst, klant);
  tekst += `\n\n${CONCEPT_KOP.join('\n')}\n${concept.tekst || `Geen concept meegegeven. ${concept.reden}`}`;
  return { tekst, bestandsnaam: `Learningspakket ${klant} ${jaar}-${String(maand).padStart(2, '0')}.txt`, rapportAanwezig: !!rapportData || !!(rapportTekst && String(rapportTekst).trim()), conceptGeschreven: !!concept.tekst, conceptReden: concept.reden, meldingen };
}

async function haalExtra({ klant, jaar, maand }) {
  try {
    const res = await fetch(`${N8N_BASE_URL}/webhook/learningspakket-extra`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(aanvraagBody(klant, jaar, maand)), signal: AbortSignal.timeout(170000)
    });
    const raw = await res.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (err) { /* geen json */ }
    if (Array.isArray(data)) data = data[0];
    if (!res.ok || !data) return { fout: `status ${res.status}${raw ? `, ${raw.slice(0, 150)}` : ''}` };
    return data;
  } catch (err) {
    return { fout: err.message };
  }
}

async function haalVerdieping({ klant, jaar, maand }) {
  const res = await fetch(`${N8N_BASE_URL}/webhook/verdiepingsdata-volledig`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(aanvraagBody(klant, jaar, maand))
  });
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (err) { /* geen json */ }
  if (!res.ok) throw new Error(`De accountdata ophalen mislukte (${res.status}): ${(data && data.message) || raw.slice(0, 200)}`);
  if (Array.isArray(data)) data = data[0];
  if (!data) throw new Error('De accountdata ophalen gaf een leeg antwoord.');
  return data;
}

module.exports = { haalVerdieping, haalExtra, haalGeoNamen, aanvraagBody, sectieLocaties, sectieZoekwoordenVergelijking, sectieLandingspaginasVergelijking, sectieMaandverloop, sectieKanaalVerloop, sectieSiteActies, OPDRACHT, OPDRACHT_HOT, haalNextStepsDocx, leesRapportCijfers, haalNextSteps, maakPakket, bouwTekst, CONCEPT_KOP, conceptSysteem };
