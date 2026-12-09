// Demogegevens voor de schermafbeeldingen in de handleiding: een verzonnen klant, nooit een echte.
// Branche: KYC en Wwft voor operators van coworking, serviced office en virtual office. Alle cijfers zijn
// verzonnen en bedoeld om het portaal te laten zien zoals het eruitziet als het een paar maanden draait.

const NAAM = process.env.DEMO_KLANT || 'Voorbeeld KYC';
const SLUG = 'demo-kyc';
const SITE = 'https://voorbeeld-kyc.nl';

const dag = (iso, plus) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + plus); return d.toISOString().slice(0, 10); };
const VANDAAG = new Date().toISOString().slice(0, 10);

// Blogs: titel, cluster, hoofdzoekwoord, slug, dagen geleden gepubliceerd, vertoningen, klikken, vorige vertoningen, vorige klikken, positie, vorige positie, paginaweergaven, zoekwoorden
const LIVE = [
  ['KYC proces: een complete gids voor verhuurders', 'KYC proces en dossier', 'kyc proces', 'kyc-proces-complete-gids', 74, 3420, 104, 2310, 63, 7.1, 9.6, 196, [['kyc proces', 44, 1520, 7.1], ['kyc stappen', 24, 990, 9.3], ['kyc dossier opbouwen', 13, 430, 11.6]]],
  ['Van Wwft naar AMLR: de transitie voor flex office operators', 'AMLR voorbereiding', 'van wwft naar amlr', 'van-wwft-naar-amlr', 61, 2680, 78, 1610, 41, 8.7, 12.1, 151, [['van wwft naar amlr', 39, 1240, 8.7], ['amlr flex office', 19, 820, 10.4], ['amlr operators', 11, 380, 12.9]]],
  ['UBO vaststellen bij zorgvuldig klantonderzoek', 'UBO PEP sancties en adverse media', 'ubo vaststellen', 'ubo-vaststellen', 47, 1990, 56, 1080, 29, 9.4, 13.8, 108, [['ubo vaststellen', 31, 980, 9.4], ['uiteindelijk belanghebbende', 15, 540, 11.9]]],
  ['Serviced office en coworking: wanneer val je onder de Wwft?', 'Wwft en cliëntenonderzoek voor operators', 'serviced office wwft', 'serviced-office-coworking-wwft', 33, 1340, 41, 700, 18, 10.6, 14.9, 80, [['serviced office wwft', 26, 760, 10.6], ['coworking wwft', 9, 290, 13.1]]],
  ['Postadres op de KvK inschrijving: waar let je als verhuurder op?', 'Wwft en cliëntenonderzoek voor operators', 'postadres kvk', 'postadres-kvk-inschrijving', 20, 690, 17, 0, 0, 14.2, null, 38, [['postadres kvk', 17, 430, 14.2]]],
  ['KYC bij coworking: de minimale gegevens bij een nieuw lid', 'KYC proces en dossier', 'kyc coworking', 'kyc-coworking-nieuw-lid', 9, 130, 2, 0, 0, null, null, 9, [['kyc coworking', 2, 95, 17.0]]]
];

function overzichtRij() {
  const v = LIVE.reduce((t, b) => t + b[5], 0), c = LIVE.reduce((t, b) => t + b[6], 0);
  const vv = LIVE.reduce((t, b) => t + b[7], 0), cv = LIVE.reduce((t, b) => t + b[8], 0);
  return { client_name: NAAM, periode_type: '28d', periode_start: dag(VANDAAG, -28), periode_eind: dag(VANDAAG, -1), vertoningen: v, vertoningen_vorig: vv, clicks: c, clicks_vorig: cv, paginaweergaven: LIVE.reduce((t, b) => t + b[11], 0), blogs_gepubliceerd: LIVE.length, blogs_pipeline: 4, toelichting: '', bijgewerkt: VANDAAG + 'T05:10:00.000Z' };
}

function blogRijen() {
  return LIVE.map((b) => ({
    client_name: NAAM, periode_type: '28d', blog_pad: '/' + b[3] + '/', blog_url: SITE + '/blog/' + b[3] + '/', titel: b[0], cluster: b[1], publicatiedatum: dag(VANDAAG, -b[4]),
    hoofdkeyword: b[2], hk_positie: b[9], hk_positie_vorig: b[10], hk_vertoningen: Math.round(b[5] * 0.45), vertoningen: b[5], vertoningen_vorig: b[7], clicks: b[6], clicks_vorig: b[8], paginaweergaven: b[11],
    zoekwoorden: JSON.stringify(b[12].map((z) => ({ q: z[0], c: z[1], i: z[2], p: z[3] })))
  }));
}

function wekenRijen() {
  const start = dag(VANDAAG, -7 * 12 - ((new Date(VANDAAG + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const klik = [4, 6, 9, 14, 19, 27, 35, 44, 58, 66, 78, 96];
  const vert = [210, 340, 520, 780, 1040, 1390, 1760, 2140, 2780, 3150, 3640, 4390];
  const nieuw = { 1: [LIVE[0]], 3: [LIVE[1]], 5: [LIVE[2]], 7: [LIVE[3]], 9: [LIVE[4]], 10: [LIVE[5]] };
  return klik.map((k, i) => ({ client_name: NAAM, week_start: dag(start, i * 7), week_eind: dag(start, i * 7 + 6), volledig: true, clicks: k, vertoningen: vert[i], nieuwe_blogs: JSON.stringify((nieuw[i] || []).map((b) => ({ titel: b[0], url: SITE + '/blog/' + b[3] + '/' }))) }));
}

function conversieRijen() {
  return LIVE.map((b, i) => ({ client_name: NAAM, periode_type: '28d', blog_pad: '/blog/' + b[3] + '/', sessies_google: Math.round(b[6] * 0.9), betrokken_seconden: 70 + i * 9, leads: [3, 2, 2, 1, 0, 0][i], doorkliks_contact: [9, 6, 5, 3, 1, 0][i], sessies_ai: [8, 5, 6, 2, 1, 0][i], leads_ai: [1, 0, 1, 0, 0, 0][i] }));
}

function conversieTotalen() {
  return [{ client_name: NAAM, periode_type: '28d', periode_start: dag(VANDAAG, -28), sessies_ai: 22, leads_ai: 2, ai_bronnen: JSON.stringify([{ naam: 'ChatGPT', aantal: 14 }, { naam: 'Gemini', aantal: 6 }, { naam: 'Perplexity', aantal: 2 }]), ondersteund_actief: false }];
}

function aiRijen() {
  const start = dag(VANDAAG, -7 * 8 - ((new Date(VANDAAG + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const genoemdChat = [1, 2, 2, 3, 5, 6, 8, 9];
  const genoemdGem = [0, 1, 2, 2, 3, 5, 6, 7];
  const citChat = [0, 0, 1, 1, 2, 3, 4, 5];
  const citGem = [0, 0, 1, 1, 1, 2, 3, 4];
  const rijen = [];
  for (let i = 0; i < 8; i += 1) {
    const wk = dag(start, i * 7);
    for (const [pf, gen, cit] of [['chatgpt', genoemdChat[i], citChat[i]], ['gemini', genoemdGem[i], citGem[i]]]) {
      for (const cl of ['kern', 'totaal']) rijen.push({ klant: NAAM, week_start: wk, platform: pf, cluster: cl, antwoorden: 24, genoemd: gen, geciteerd: cit, fouten: 0, bijgewerkt: wk + 'T08:00:00.000Z', eigen_urls: cl === 'totaal' ? JSON.stringify([{ naam: SITE + '/blog/kyc-proces-complete-gids/', aantal: Math.max(1, cit) }, { naam: SITE + '/blog/van-wwft-naar-amlr/', aantal: Math.max(0, cit - 1) }]) : '[]' });
      if (i === 7) {
        for (const [cl, f] of [['KYC proces en dossier', 0.4], ['Wwft en cliëntenonderzoek voor operators', 0.3], ['AMLR voorbereiding', 0.2], ['UBO PEP sancties en adverse media', 0.1]]) rijen.push({ klant: NAAM, week_start: wk, platform: pf, cluster: cl, antwoorden: 6, genoemd: Math.round(gen * f * 2), geciteerd: Math.round(cit * f * 2), fouten: 0, bijgewerkt: wk + 'T08:00:00.000Z', eigen_urls: '[]' });
      }
    }
  }
  return rijen;
}

function rapportRijen() {
  const maanden = [
    ['2026-10', '2026-11-04', 5120, 2860, 138, 71, 2, 'In oktober kwamen er twee blogs bij. Jullie werden bijna twee keer zo vaak getoond in Google en de eerste aanvragen kwamen binnen via de blogs over de Wwft en het KYC proces.'],
    ['2026-09', '2026-10-04', 2860, 1010, 71, 22, 3, 'In september stonden de eerste blogs live. Google begon ze te ontdekken en de eerste bezoekers kwamen binnen.']
  ];
  return maanden.map(([m, aangemaakt, v, vv, c, cv, nieuw, alinea]) => ({
    client_name: NAAM, maand: m, aangemaakt: aangemaakt + 'T06:00:00.000Z', periode_start: m + '-01', periode_eind: m + '-30', bron: 'search_console', voortgang: '',
    totalen: JSON.stringify({ vertoningen: v, vertoningen_vorig: vv, clicks: c, clicks_vorig: cv }),
    blogs: JSON.stringify(LIVE.slice(0, 4).map((b) => ({ titel: b[0], url: SITE + '/blog/' + b[3] + '/', vertoningen: Math.round(b[5] * 0.6), clicks: Math.round(b[6] * 0.6) }))),
    nieuwe_blogs: JSON.stringify(LIVE.slice(nieuw === 2 ? 4 : 0, nieuw === 2 ? 6 : 3).map((b) => ({ titel: b[0], url: SITE + '/blog/' + b[3] + '/', datum: dag(VANDAAG, -b[4]) }))),
    kansen: '[]', vooruitblik: '[]', terugblik: JSON.stringify({ alinea: [alinea] })
  }));
}


// Clients rij van de demoklant: alleen wat het tabblad Publiceren nodig heeft (automatisch publiceren aan, met inkijktijd).
function clientRij() {
  return { client_name: NAAM, portaal_slug: SLUG, auto_publiceren: 'ja', publiceer_modus: 'inkijk', inkijk_uren: 48 };
}

// Blogs die voor automatisch publiceren zijn ingepland. De page_id's zijn die van items() (review-1 en review-2).
function autoPublicatieRijen() {
  return [
    { klant: NAAM, page_id: 'review-1', titel: 'Wanneer wordt een virtual office dienst domicilieverlening?', modus: 'inkijk', status: 'gepland', klaar_op: dag(VANDAAG, -1) + 'T08:00:00.000Z', live_op: dag(VANDAAG, 1) + 'T11:00:00.000Z' },
    { klant: NAAM, page_id: 'review-2', titel: 'UBO register: wat betekent het voor jou als verhuurder van werkruimte?', modus: 'inkijk', status: 'gepland', klaar_op: dag(VANDAAG, 0) + 'T08:00:00.000Z', live_op: dag(VANDAAG, 2) + 'T11:00:00.000Z' }
  ];
}

// AI vragen en Google AI Overviews metingen (aparte tabel, een meting per vraag per week).
const PROMPTS = [
  ['k1', 'Wanneer valt een virtual office onder de Wwft?', 'Wwft en cliëntenonderzoek voor operators'],
  ['k2', 'Wat moet een coworkingspace vastleggen bij een nieuwe klant?', 'KYC proces en dossier'],
  ['k3', 'Hoe stel ik een UBO vast bij een holdingstructuur?', 'UBO PEP sancties en adverse media'],
  ['k4', 'Wat verandert er voor operators door de AMLR?', 'AMLR voorbereiding'],
  ['k5', 'Wat is een goede KYC tool voor een serviced office?', 'Software kiezen'],
  ['k6', 'Welke boete krijg je als je geen cliëntenonderzoek doet?', 'Toezicht en handhaving']
];

function promptRijen() {
  return PROMPTS.map(([id, prompt, cluster]) => ({ klant: NAAM, prompt_id: id, prompt, cluster, soort: 'kern', actief: true }));
}

function googleRijen() {
  const start = dag(VANDAAG, -7 * 5 - ((new Date(VANDAAG + 'T00:00:00Z').getUTCDay() + 6) % 7));
  // Per week: bij welke vragen Google een overzicht toonde, en in welke daarvan het merk staat (aantallen groeien).
  const getoond = [3, 3, 4, 4, 4, 5];
  const genoemd = [0, 0, 1, 1, 2, 3];
  const geciteerd = [0, 0, 0, 1, 1, 2];
  const rijen = [];
  for (let w = 0; w < 6; w += 1) {
    const datum = dag(start, w * 7);
    PROMPTS.forEach(([id], i) => {
      const toont = i < getoond[w];
      const noemt = toont && i < genoemd[w];
      const cit = toont && i < geciteerd[w];
      rijen.push({ klant: NAAM, prompt_id: id, datum, overzicht_getoond: toont, genoemd: noemt, geciteerd: cit, geciteerde_urls: cit ? SITE + '/blog/' + LIVE[i % LIVE.length][3] + '/' : '', fout: '' });
    });
  }
  return rijen;
}

function items() {
  const mk = (id, titel, status, cluster, datum, kw, sec, extra = {}) => ({ id, titel, status, categorie: cluster, cta: '', seoTitle: titel, seoDescription: 'Lees wat je vooraf moet weten en hoe je dit in je dossier vastlegt.', publicatiedatum: datum, opmerkingenKlant: '', wordpressPostId: '', liveUrl: '', mainKeyword: kw, slug: '', secundaireKeywords: sec, zoekintentie: 'Informatief', cluster, clicks30d: null, impressions30d: null, avgPosition30d: null, pageviews30d: null, strategieOnderbouwing: '', topKeywords30d: '', intentie: '', bestaandeUrl: '', laatstGewijzigd: VANDAAG + 'T07:00:00.000Z', ...extra });
  const lijst = [];
  LIVE.forEach((b, i) => lijst.push(mk('live-' + i, b[0], 'Gepubliceerd', b[1], dag(VANDAAG, -b[4]), b[2], '', { liveUrl: SITE + '/blog/' + b[3] + '/' })));
  lijst.push(mk('review-1', 'Wanneer wordt een virtual office dienst domicilieverlening?', 'Ter review', 'Wwft en cliëntenonderzoek voor operators', dag(VANDAAG, 1), 'virtual office', 'domicilieadres, postadres kvk'));
  lijst.push(mk('review-2', 'UBO register: wat betekent het voor jou als verhuurder van werkruimte?', 'Ter review', 'UBO PEP sancties en adverse media', dag(VANDAAG, 8), 'ubo register', 'ubo, uiteindelijk belanghebbende'));
  lijst.push(mk('review-3', 'Vestigingsadres, correspondentieadres en domicilieadres: wat is het verschil?', 'Ter review', 'Wwft en cliëntenonderzoek voor operators', dag(VANDAAG, 15), 'vestigingsadres', 'domicilieadres, postadres'));
  lijst.push(mk('review-4', 'Virtual office aanbieden: de intakechecklist voor een nieuwe klant', 'Ter review', 'KYC proces en dossier', dag(VANDAAG, 22), 'virtual office aanbieden', 'nieuwe klant, cliëntenonderzoek'));
  lijst.push(mk('gepland-1', 'Wat gaat er in de praktijk mis bij cliëntenonderzoek?', 'Gepland', 'Toezicht en handhaving', dag(VANDAAG, 29), 'wwft cliëntenonderzoek', ''));
  lijst.push(mk('gepland-2', 'Hoe AMLR domicilieverlening en je intake verandert', 'Gepland', 'AMLR voorbereiding', dag(VANDAAG, 36), 'amlr domicilieverlening', ''));
  return lijst;
}

const BLOG_TEKST = {
  'review-1': ['Een virtual office kan verschillende vormen hebben. De grens wordt belangrijk zodra je een zakelijk adres verstrekt waarmee een onderneming zich kan inschrijven.', 'Het gebruik van het adres', 'Gewone verhuur van een werkplek valt in principe niet onder de Wwft. Bij domicilieverlening ligt dat anders. De naam van je dienst is minder relevant dan het feitelijke gebruik.', 'Heldere intake', 'De intake is het moment om vast te stellen waarvoor een klant het adres wil gebruiken. Leg de antwoorden per dossier vast.', 'Onderzoek naar de klant', 'Een praktisch dossier bevat onder meer identiteitscontrole, adresbewijs, bedrijfsgegevens en onderzoek naar UBO\'s.']
};

// Kennisdocument en merkprofiel van de demoklant. Realistisch maar verzonnen: een platform voor KYC bij operators.
const KENNIS = `1. Over het bedrijf
- Voorbeeld KYC is een platform voor cliëntenonderzoek (KYC) voor operators van coworkingspaces, serviced offices en virtual offices.
- Het platform brengt identiteitscontrole, bedrijfsgegevens, UBO onderzoek, screening, risicobeoordeling en dossieropbouw samen.

2. Doelgroep
- Eigenaren en compliance medewerkers van coworkingspaces en kantoorverhuurders.
- Operators die een zakelijk adres verstrekken, bijvoorbeeld bij een virtual office.

3. Werkwijze
- AI stelt risico indicatoren en vragen voor. Een medewerker voert iedere beoordeling en beslissing uit en legt die vast.
- Een audit trail legt vast welke stap is gezet, wanneer en door wie.

4. Regels voor gebruik in blogs
- Maximaal twee zakelijke voorwaarden per blog.
- Geen uitspraken over wat operators vaak of meestal doen.
- Geen boetebedragen of cijfers zonder bron.`;

const PROFIEL = `1. Over het bedrijf
Platform voor cliëntenonderzoek voor operators van werkruimtes (website, kennisdocument).
2. Doelgroep
Eigenaren en compliance medewerkers van coworkingspaces en kantoorverhuurders (kennisdocument).
Operators die een zakelijk adres verstrekken (website).
3. Diensten en aanbod
Identiteitscontrole, UBO onderzoek, screening en dossieropbouw in een platform (website).
Een gratis KYC check om mee te beginnen (website).
4. Werkgebied en bereikbaarheid
Nederland en de Europese markt (website).
5. Schrijfstijl en termen
Helder, zakelijk en praktisch, je voor de lezer (kennisdocument).
Termen als UBO en PEP altijd kort uitleggen (kennisdocument).
6. USP's
Alle stappen van het klantonderzoek op een plek (website).
AI ondersteunt, de medewerker beslist (kennisdocument).
7. Vakkennis
Een dossier bevat identiteitscontrole, adresbewijs, bedrijfsgegevens en UBO onderzoek (kennisdocument).
8. Geverifieerde feiten en voorwaarden
De AMLR geldt vanaf 10 juli 2027 (kennisdocument).
9. Niet beweren en verboden onderwerpen
Geen uitspraken over wat operators vaak doen. Geen boetebedragen zonder bron.
10. Concurrenten
Geen concurrenten noemen in blogs.`;

const SAMENVATTING = `Wie jullie zijn: Een platform voor cliëntenonderzoek voor operators van werkruimtes.
Voor wie jullie er zijn: Eigenaren en compliance medewerkers van coworkings en kantoorverhuurders.
Wat jullie onderscheidt: Alle stappen op een plek, AI ondersteunt en de medewerker beslist.
Zo klinken jullie: Helder, zakelijk en praktisch.
Waar we niet over schrijven: Concurrenten, boetebedragen zonder bron en wat operators vaak doen.`;

function kennisRij() { return { client_name: NAAM, kennisdocument: KENNIS, bron: 'Website en antwoorden van de klant', laatst_bijgewerkt: dag(VANDAAG, -3) }; }
function profielRij() { return { id: 1, client_name: NAAM, status: 'bevestigd', concept: PROFIEL, samenvatting: SAMENVATTING, aangemaakt: dag(VANDAAG, -5) + 'T09:00:00.000Z', bron_paginas: 'https://voorbeeld-kyc.nl/ | https://voorbeeld-kyc.nl/platform/' }; }

// Bloggenerator in de handleiding tonen.
const ideeblog = true;

module.exports = {
  ideeblog, kennisRij, profielRij, clientRij, autoPublicatieRijen, promptRijen, googleRijen, NAAM, SLUG, SITE, VANDAAG, items, blogRijen, overzichtRij, wekenRijen, conversieRijen, conversieTotalen, aiRijen, rapportRijen, BLOG_TEKST, LIVE };
