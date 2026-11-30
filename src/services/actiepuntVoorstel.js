// Voorstel voor de status van de next steps van vorige maand, op basis van de wijzigingen in het Google Ads account.
// Het is een voorstel: Dylan bevestigt of past aan. Alleen Google Ads heeft wijzigingsdata. Voor LinkedIn, Meta, Bing,
// SEO en website blijft de status leeg en staat er "nog te bevestigen". Zonder passende wijzigingen stellen we geen
// "niet opgepakt" voor, want een wijziging kan buiten de wijzigingshistorie om gedaan zijn.

const pakket = require('./pakket');

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

const CATEGORIEEN = [
  { id: 'zoekwoorden', naam: 'zoekwoorden en uitsluitingen', tekst: /zoekwoord|zoekterm|uitsluit|negatie|matchtype|match type|broad|exact match|phrase/, onderdelen: ['AD_GROUP_CRITERION', 'CAMPAIGN_CRITERION', 'CUSTOMER_NEGATIVE_CRITERION', 'SHARED_CRITERION', 'SHARED_SET', 'CAMPAIGN_SHARED_SET'] },
  { id: 'advertenties', naam: 'advertenties en assets', tekst: /advertentie|koppen|headline|beschrijving|advertentietekst|rsa|asset|afbeelding|creatie|testen van tekst/, onderdelen: ['AD_GROUP_AD', 'AD', 'ASSET', 'CAMPAIGN_ASSET', 'AD_GROUP_ASSET', 'CUSTOMER_ASSET', 'ASSET_SET'] },
  { id: 'budget', naam: 'budget', tekst: /budget/, onderdelen: ['CAMPAIGN_BUDGET'] },
  { id: 'bieden', naam: 'biedstrategie of bod', tekst: /biedstrategie|bieden|\bbod\b|troas|tcpa|\broas\b|doel.?cpa|doel.?roas/, onderdelen: ['CAMPAIGN', 'AD_GROUP'], velden: /bidding|target_|cpc_bid|maximize|manual_cpc/i },
  { id: 'campagnes', naam: 'campagnes of advertentiegroepen', tekst: /campagne|advertentiegroep|pauzeer|pauzeren|live zetten|opschal|afschal|nieuwe groep/, onderdelen: ['CAMPAIGN', 'AD_GROUP'], eigen: (r) => r.actie === 'CREATE' || r.actie === 'REMOVE' || /status/i.test(String(r.velden || '')) },
  { id: 'targeting', naam: 'targeting', tekst: /locatie|regio|doelgroep|targeting|advertentieschema|apparaat|schema/, onderdelen: ['CAMPAIGN_CRITERION', 'AD_GROUP_CRITERION'] },
  { id: 'landingspagina', naam: 'eindbestemming van advertenties', tekst: /landingspagina|landing page|eindurl|final url/, onderdelen: ['AD_GROUP_AD', 'AD'], velden: /final_urls|url/i }
];

const ANDERE_KANALEN = [
  ['LinkedIn Ads', /linkedin/],
  ['Meta Ads', /\bmeta\b|facebook|instagram/],
  ['Bing Ads', /bing|microsoft ads/],
  ['SEO of website', /\bseo\b|website|tracking|ga4|gtm|tag manager|pagespeed|laadsnelheid/]
];

function dagMaand(moment) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(moment || ''));
  return m ? { dag: Number(m[3]), maand: Number(m[2]) } : null;
}

function periodeTekst(rijen, maand) {
  const dagen = rijen.map((r) => dagMaand(r.moment)).filter(Boolean).map((d) => d.dag).sort((a, b) => a - b);
  if (!dagen.length) return MAANDEN[maand - 1];
  const naam = MAANDEN[maand - 1];
  return dagen[0] === dagen[dagen.length - 1] ? `${dagen[0]} ${naam}` : `${dagen[0]} tot ${dagen[dagen.length - 1]} ${naam}`;
}

function bepaalCategorieen(tekst) {
  const t = String(tekst || '').toLowerCase();
  return CATEGORIEEN.filter((c) => c.tekst.test(t));
}

function past(r, cat) {
  if (!cat.onderdelen.includes(String(r.onderdeel || ''))) return false;
  if (cat.velden && !cat.velden.test(String(r.velden || ''))) return false;
  if (cat.eigen && !cat.eigen(r)) return false;
  return true;
}

// punten: [{ tekst }], wijzigingen: rijen uit Verdiepingsdata, maand: de maand van het pakket (de wijzigingen vallen daarin).
function stelVoor(punten, { wijzigingen, beschikbaar, maand }) {
  const rijen = (wijzigingen || []).filter((r) => r && r.onderdeel);
  return (punten || []).map((p) => {
    const t = String((p && p.tekst) || '').toLowerCase();
    const noemtGoogle = /google|zoekcampagne|shopping|performance max|pmax/.test(t);
    const andere = ANDERE_KANALEN.filter(([, re]) => re.test(t)).map(([naam]) => naam);
    if (andere.length && !noemtGoogle) {
      return { status: '', toelichting: '', voorstel: false, hint: `Nog te bevestigen: voor ${andere.join(' en ')} heb ik geen wijzigingsdata.` };
    }
    const cats = bepaalCategorieen(t);
    if (!cats.length) return { status: '', toelichting: '', voorstel: false, hint: 'Nog te bevestigen: ik kan dit punt niet aan wijzigingen in het account koppelen.' };
    if (beschikbaar === false) return { status: '', toelichting: '', voorstel: false, hint: 'Nog te bevestigen: Google bewaart wijzigingen maximaal 30 dagen, dus ze zijn niet meer op te halen.' };
    const passend = rijen.filter((r) => cats.some((c) => past(r, c)));
    if (!passend.length) return { status: '', toelichting: '', voorstel: false, hint: `Geen wijzigingen gevonden op ${cats.map((c) => c.naam).join(' en ')}. Controleer zelf of dit is gedaan.` };
    const naamLijst = cats.filter((c) => passend.some((r) => past(r, c))).map((c) => c.naam).join(' en ');
    return {
      status: 'opgepakt',
      toelichting: `${passend.length} wijzigingen op ${naamLijst} in het account (${periodeTekst(passend, maand)}).`,
      voorstel: true,
      hint: 'Voorstel op basis van de wijzigingen in Google Ads. Controleer of dit klopt.'
    };
  });
}

async function voorstel({ klant, jaar, maand, punten }, deps = {}) {
  const lijst = (punten || []).map((t) => ({ tekst: String((t && t.tekst) || t || '').trim() })).filter((p) => p.tekst);
  if (!lijst.length) return { punten: [] };
  const haal = deps.haalVerdieping || pakket.haalVerdieping;
  let g = {};
  try {
    g = await haal({ klant: String(klant || '').trim(), jaar: Number(jaar), maand: Number(maand) });
  } catch (err) {
    return { punten: lijst.map(() => ({ status: '', toelichting: '', voorstel: false, hint: `Nog te bevestigen: de wijzigingen ophalen mislukte (${err.message}).` })) };
  }
  const google = g.google || {};
  const wijzigingen = [...(google.wijzigingen || []), ...(google.wijzigingenOpgeslagen || [])];
  return { punten: stelVoor(lijst, { wijzigingen, beschikbaar: google.wijzigingenBeschikbaar, maand: Number(maand) }) };
}

module.exports = { stelVoor, voorstel, bepaalCategorieen };
