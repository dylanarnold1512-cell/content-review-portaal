// Demogegevens voor de schermafbeeldingen in de handleiding: een verzonnen klant, nooit een echte.
// Per branche een eigen set (hier: hostel en hotel). Alle cijfers zijn verzonnen en bedoeld om het portaal
// te laten zien zoals het eruitziet als het een paar maanden draait.

const NAAM = process.env.DEMO_KLANT || 'Voorbeeld Hostel';
const SLUG = 'demo-hostel';
const SITE = 'https://voorbeeld-hostel.nl';

const dag = (iso, plus) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + plus); return d.toISOString().slice(0, 10); };
const VANDAAG = new Date().toISOString().slice(0, 10);

// Blogs: titel, cluster, hoofdzoekwoord, dagen geleden gepubliceerd, vertoningen, klikken, vorige vertoningen, vorige klikken, positie, vorige positie, paginaweergaven, zoekwoorden
const LIVE = [
  ['Wat te doen in de stad rond het station: vijf plekken op loopafstand', 'Stad ontdekken', 'wat te doen in de stad', 'wat-te-doen-rond-het-station', 74, 3120, 96, 2210, 61, 7.4, 9.8, 188, [['wat te doen in de stad', 41, 1420, 7.4], ['bezienswaardigheden', 22, 980, 9.1], ['stad bezoeken met vrienden', 12, 410, 11.8]]],
  ['Hostel in de stad: wat kun je verwachten?', 'Overnachten', 'hostel in de stad', 'hostel-wat-kun-je-verwachten', 61, 2480, 71, 1530, 40, 8.9, 12.4, 140, [['hostel in de stad', 38, 1180, 8.9], ['hostel of hotel', 18, 760, 10.2], ['hostel privekamer', 11, 380, 12.7]]],
  ['Groepsaccommodatie: dorm, privekamer of het hele hostel?', 'Groepen', 'groepsaccommodatie', 'groepsaccommodatie-dorm-of-hele-hostel', 47, 1890, 52, 1010, 28, 9.6, 14.2, 101, [['groepsaccommodatie', 29, 940, 9.6], ['groepsverblijf huren', 14, 520, 12.0]]],
  ['Teamuitje met overnachting: zo plan je het', 'Zakelijk', 'teamuitje overnachting', 'teamuitje-met-overnachting', 33, 1260, 38, 640, 17, 10.8, 15.1, 77, [['teamuitje overnachting', 24, 700, 10.8], ['vergaderen en overnachten', 8, 260, 13.4]]],
  ['Fietsen en overnachten: tips voor onderweg', 'Fietsers', 'fietsen overnachten', 'fietsen-en-overnachten', 20, 640, 15, 0, 0, 14.5, null, 36, [['fietsen overnachten', 15, 410, 14.5]]],
  ['Met kinderen naar de stad: zo houd je het leuk en betaalbaar', 'Gezinnen', 'stad met kinderen', 'stad-met-kinderen', 9, 120, 2, 0, 0, null, null, 8, [['stad met kinderen', 2, 90, 17.2]]]
];

function overzichtRij() {
  const v = LIVE.reduce((t, b) => t + b[5], 0), c = LIVE.reduce((t, b) => t + b[6], 0);
  const vv = LIVE.reduce((t, b) => t + b[7], 0), cv = LIVE.reduce((t, b) => t + b[8], 0);
  return { client_name: NAAM, periode_type: '28d', periode_start: dag(VANDAAG, -28), periode_eind: dag(VANDAAG, -1), vertoningen: v, vertoningen_vorig: vv, clicks: c, clicks_vorig: cv, paginaweergaven: LIVE.reduce((t, b) => t + b[11], 0), blogs_gepubliceerd: LIVE.length, blogs_pipeline: 4, toelichting: '', bijgewerkt: VANDAAG + 'T05:10:00.000Z' };
}

function blogRijen() {
  return LIVE.map((b) => ({
    client_name: NAAM, periode_type: '28d', blog_pad: '/' + b[3] + '/', blog_url: SITE + '/' + b[3] + '/', titel: b[0], cluster: b[1], publicatiedatum: dag(VANDAAG, -b[4]),
    hoofdkeyword: b[2], hk_positie: b[9], hk_positie_vorig: b[10], hk_vertoningen: Math.round(b[5] * 0.45), vertoningen: b[5], vertoningen_vorig: b[7], clicks: b[6], clicks_vorig: b[8], paginaweergaven: b[11],
    zoekwoorden: JSON.stringify(b[12].map((z) => ({ q: z[0], c: z[1], i: z[2], p: z[3] })))
  }));
}

function wekenRijen() {
  const start = dag(VANDAAG, -7 * 12 - ((new Date(VANDAAG + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const klik = [4, 6, 9, 14, 19, 27, 35, 44, 58, 66, 78, 96];
  const vert = [210, 340, 520, 780, 1040, 1390, 1760, 2140, 2780, 3150, 3640, 4390];
  const nieuw = { 1: [LIVE[0]], 3: [LIVE[1]], 5: [LIVE[2]], 7: [LIVE[3]], 9: [LIVE[4]], 10: [LIVE[5]] };
  return klik.map((k, i) => ({ client_name: NAAM, week_start: dag(start, i * 7), week_eind: dag(start, i * 7 + 6), volledig: true, clicks: k, vertoningen: vert[i], nieuwe_blogs: JSON.stringify((nieuw[i] || []).map((b) => ({ titel: b[0], url: SITE + '/' + b[3] + '/' }))) }));
}

function conversieRijen() {
  return LIVE.map((b, i) => ({ client_name: NAAM, periode_type: '28d', blog_pad: '/' + b[3] + '/', sessies_google: Math.round(b[6] * 0.9), betrokken_seconden: 70 + i * 9, leads: [3, 2, 2, 1, 0, 0][i], doorkliks_contact: [9, 6, 5, 3, 1, 0][i], sessies_ai: [8, 5, 6, 2, 1, 0][i], leads_ai: [1, 0, 1, 0, 0, 0][i] }));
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
      for (const cl of ['kern', 'totaal']) rijen.push({ klant: NAAM, week_start: wk, platform: pf, cluster: cl, antwoorden: 24, genoemd: gen, geciteerd: cit, fouten: 0, bijgewerkt: wk + 'T08:00:00.000Z', eigen_urls: cl === 'totaal' ? JSON.stringify([{ naam: SITE + '/hostel-wat-kun-je-verwachten/', aantal: Math.max(1, cit) }, { naam: SITE + '/groepsaccommodatie-dorm-of-hele-hostel/', aantal: Math.max(0, cit - 1) }]) : '[]' });
      if (i === 7) {
        for (const [cl, f] of [['Overnachten', 0.5], ['Groepen', 0.3], ['Zakelijk', 0.15], ['Fietsers', 0.05]]) rijen.push({ klant: NAAM, week_start: wk, platform: pf, cluster: cl, antwoorden: 6, genoemd: Math.round(gen * f * 2), geciteerd: Math.round(cit * f * 2), fouten: 0, bijgewerkt: wk + 'T08:00:00.000Z', eigen_urls: '[]' });
      }
    }
  }
  return rijen;
}

function rapportRijen() {
  const maanden = [
    ['2026-10', '2026-11-04', 5120, 2860, 138, 71, 2, 'In oktober kwamen er twee blogs bij. Jullie werden bijna twee keer zo vaak getoond in Google en de eerste boekingen kwamen binnen via de blogs over overnachten.'],
    ['2026-09', '2026-10-04', 2860, 1010, 71, 22, 3, 'In september stonden de eerste blogs live. Google begon ze te ontdekken en de eerste bezoekers kwamen binnen.']
  ];
  return maanden.map(([m, aangemaakt, v, vv, c, cv, nieuw, alinea]) => ({
    client_name: NAAM, maand: m, aangemaakt: aangemaakt + 'T06:00:00.000Z', periode_start: m + '-01', periode_eind: m + '-30', bron: 'search_console', voortgang: '',
    totalen: JSON.stringify({ vertoningen: v, vertoningen_vorig: vv, clicks: c, clicks_vorig: cv }),
    blogs: JSON.stringify(LIVE.slice(0, 4).map((b) => ({ titel: b[0], url: SITE + '/' + b[3] + '/', vertoningen: Math.round(b[5] * 0.6), clicks: Math.round(b[6] * 0.6) }))),
    nieuwe_blogs: JSON.stringify(LIVE.slice(nieuw === 2 ? 4 : 0, nieuw === 2 ? 6 : 3).map((b) => ({ titel: b[0], url: SITE + '/' + b[3] + '/', datum: dag(VANDAAG, -b[4]) }))),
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
    { klant: NAAM, page_id: 'review-1', titel: 'Vriendenweekend in de stad: zo regel je een slaapplek voor de hele groep', modus: 'inkijk', status: 'gepland', klaar_op: dag(VANDAAG, -1) + 'T08:00:00.000Z', live_op: dag(VANDAAG, 1) + 'T11:00:00.000Z' },
    { klant: NAAM, page_id: 'review-2', titel: 'Het hele hostel boeken voor een bedrijf: hoe werkt dat?', modus: 'inkijk', status: 'gepland', klaar_op: dag(VANDAAG, 0) + 'T08:00:00.000Z', live_op: dag(VANDAAG, 2) + 'T11:00:00.000Z' }
  ];
}

// AI vragen en Google AI Overviews metingen (aparte tabel, een meting per vraag per week).
const PROMPTS = [
  ['k1', 'Waar kan ik goedkoop overnachten in de stad?', 'Overnachten'],
  ['k2', 'Is er een hostel in de stad?', 'Overnachten'],
  ['k3', 'Waar kan een groep van twintig mensen overnachten?', 'Groepen'],
  ['k4', 'Waar kan ik vergaderen en overnachten met een team?', 'Zakelijk'],
  ['k5', 'Waar kan ik veilig alleen overnachten als vrouw?', 'Gezinnen'],
  ['k6', 'Waar overnachten tijdens een fietstocht door de regio?', 'Fietsers']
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
      rijen.push({ klant: NAAM, prompt_id: id, datum, overzicht_getoond: toont, genoemd: noemt, geciteerd: cit, geciteerde_urls: cit ? SITE + '/' + LIVE[i % LIVE.length][3] + '/' : '', fout: '' });
    });
  }
  return rijen;
}

function items() {
  const mk = (id, titel, status, cluster, datum, kw, sec, extra = {}) => ({ id, titel, status, categorie: cluster, cta: '', seoTitle: titel, seoDescription: 'Lees wat je vooraf moet weten en hoe wij dit aanpakken.', publicatiedatum: datum, opmerkingenKlant: '', wordpressPostId: '', liveUrl: '', mainKeyword: kw, slug: '', secundaireKeywords: sec, zoekintentie: 'Commercieel', cluster, clicks30d: null, impressions30d: null, avgPosition30d: null, pageviews30d: null, strategieOnderbouwing: '', topKeywords30d: '', intentie: '', bestaandeUrl: '', laatstGewijzigd: VANDAAG + 'T07:00:00.000Z', ...extra });
  const lijst = [];
  LIVE.forEach((b, i) => lijst.push(mk('live-' + i, b[0], 'Gepubliceerd', b[1], dag(VANDAAG, -b[4]), b[2], '', { liveUrl: SITE + '/' + b[3] + '/' })));
  lijst.push(mk('review-1', 'Vriendenweekend in de stad: zo regel je een slaapplek voor de hele groep', 'Ter review', 'Groepen', dag(VANDAAG, 1), 'vriendenweekend', 'groep overnachten, slaapplek voor vrienden'));
  lijst.push(mk('review-2', 'Het hele hostel boeken voor een bedrijf: hoe werkt dat?', 'Ter review', 'Zakelijk', dag(VANDAAG, 3), 'hostel boeken bedrijf', 'bedrijfsuitje overnachting'));
  lijst.push(mk('gepland-1', 'Goedkoop overnachten: een hostelbed of een privekamer?', 'Gepland', 'Overnachten', dag(VANDAAG, 11), 'goedkoop overnachten', ''));
  lijst.push(mk('gepland-2', 'Overnachten voor een concert: wat moet je regelen?', 'Gepland', 'Stad ontdekken', dag(VANDAAG, 18), 'overnachten concert', ''));
  lijst.push(mk('gepland-3', 'Een dag in het park en de oude fabriek: een route voor gasten', 'Gepland', 'Stad ontdekken', dag(VANDAAG, 25), 'dag in de stad route', ''));
  return lijst;
}

const BLOG_TEKST = {
  'review-1': ['Een vriendenweekend begint met een slaapplek waar iedereen samen kan zijn. In deze blog lees je hoe je dat regelt en waar je op let.', 'Hoeveel bedden heb je nodig?', 'Tel eerst hoeveel mensen er meegaan en wie een eigen kamer wil. Een dorm past bij een grote groep, een privekamer bij stellen of mensen die rust zoeken.', 'Wat regel je vooraf?', 'Spreek aankomsttijd, ontbijt en eventuele afspraken voor het eten vooraf af. Zo begint het weekend zonder gedoe.', 'Dorm of privekamer?', 'Een dorm is voordelig en gezellig. Een privekamer geeft meer rust. Veel groepen combineren beide.']
};


// Kennisdocument en merkprofiel van de demoklant. Realistisch maar verzonnen: een hostel in een rijksmonument bij een station.
const KENNIS = `1. Over het bedrijf
- Voorbeeld Hostel zit in een voormalig bankgebouw uit 1903 (rijksmonument) op loopafstand van het station. De originele bankkluis en tralie deuren zijn te zien in de kelder.
- Geopend in 2017. Motto: comfy like a hotel, relaxed like a hostel.
- Receptie zondag tot woensdag 08:30 tot 20:30, donderdag tot zaterdag 08:30 tot 22:00. Inchecken vanaf 15:30, uitchecken vanaf 07:00.

2. Kamers
- 18 kamers: 7 hostelkamers, 8 privekamers, 2 Tiny Houses en 1 flexibele kamer.
- Hostelkamers zijn themakamers voor 7 tot 12 personen, waaronder een kamer alleen voor vrouwen en een familiekamer.
- Privekamers zijn voor 2 tot 5 personen. Beddengoed en handdoeken zijn inbegrepen.
- Voor iedereen: lift, woonkamer met vleugel en pooltafel, gratis wifi en lockers, bagageopslag tijdens openingstijden.

3. Prijzen (altijd met vanaf)
- Bed in een hostelkamer vanaf 36 euro.
- Privekamer met gedeelde badkamer vanaf 80 euro.
- Privekamer met badkamer vanaf 65 euro per persoon, minimaal 2 personen.

4. Groepen en bar
- Groepen tot 90 personen. Privegebruik van de bar voor feesten tot 75 personen, vergaderen en een eigen biertap.

5. Regels voor gebruik in blogs
- Maximaal twee praktische voorwaarden per blog.
- Geen datums van evenementen, geen concurrenten, geen partnernamen zonder akkoord.
- Prijzen alleen als vanafprijs en alleen als bevestigd.`;

const PROFIEL = `1. Over het bedrijf
Hostel en hotel in een rijksmonument uit 1903, op loopafstand van het station (website, kennisdocument).
Geopend in 2017, met 18 kamers (kennisdocument).
2. Doelgroep
Groepen en vriendengroepen in het weekend (kennisdocument).
Zakelijke gasten en teams, doordeweeks (kennisdocument).
Backpackers, fietsers, gezinnen en vrouwen die alleen reizen (kennisdocument).
3. Diensten en aanbod
Hostelkamers voor 7 tot 12 personen en privekamers voor 2 tot 5 personen (website).
Bar met tapbier, ontbijt en lunch, en een eigen biertap voor groepen (website).
4. Werkgebied en bereikbaarheid
Gelegen in het centrum, naast het station (website).
Parkeren op eigen terrein achter het hostel (website).
5. Schrijfstijl en termen
Persoonlijk, open, direct en behulpzaam, met een tikje eigenwijs (kennisdocument).
Je voor de lezer, wij of Hostel Roots voor het hostel (kennisdocument).
6. USP's
Ligging naast het station en in het centrum (kennisdocument).
Goede kwaliteit voor een betaalbare prijs (kennisdocument).
Sfeer en gastvrijheid van het team (kennisdocument).
7. Vakkennis
Een dorm past bij grote groepen, een privekamer bij stellen en gasten die rust zoeken (kennisdocument).
Groepen kunnen de bar privé gebruiken voor feesten tot 75 personen (kennisdocument).
8. Geverifieerde feiten en voorwaarden
Inchecken vanaf 15:30, uitchecken vanaf 07:00 (kennisdocument).
Prijzen vanaf 36 euro voor een bed (kennisdocument).
9. Niet beweren en verboden onderwerpen
Geen prijzen zonder vanaf, geen datums van evenementen en geen concurrenten.
Maximaal twee praktische voorwaarden per blog.
10. Concurrenten
Geen concurrenten noemen in blogs.`;

const SAMENVATTING = `Wie jullie zijn: Een hostel en hotel in een rijksmonument naast het station, met 18 kamers.
Voor wie jullie er zijn: Groepen, teams, backpackers, fietsers en gezinnen.
Wat jullie onderscheidt: Ligging, betaalbare kwaliteit en een gastvrij team.
Zo klinken jullie: Persoonlijk, open, direct en een tikje eigenwijs.
Waar we niet over schrijven: Datums van evenementen, concurrenten en prijzen zonder vanaf.`;

function kennisRij() { return { client_name: NAAM, kennisdocument: KENNIS, bron: 'Website en antwoorden van de eigenaar', laatst_bijgewerkt: dag(VANDAAG, -3) }; }
function profielRij() { return { id: 1, client_name: NAAM, status: 'bevestigd', concept: PROFIEL, samenvatting: SAMENVATTING, aangemaakt: dag(VANDAAG, -5) + 'T09:00:00.000Z', bron_paginas: 'https://voorbeeld-hostel.nl/ | https://voorbeeld-hostel.nl/kamers/ | https://voorbeeld-hostel.nl/groepen/' }; }


const beeldRijen = () => [
  ['Kamers', 'dormitory-6-bedden-ramen-licht.jpg', 'Zespersoonskamer met houten stapelbedden en veel daglicht'],
  ['Kamers', 'privekamer-tweepersoons-bed.jpg', 'Privékamer met tweepersoonsbed en kleurrijk kussen'],
  ['Gemeenschappelijke ruimtes', 'lounge-bank-planten.jpg', 'Lounge met brede bank en planten'],
  ['Gemeenschappelijke ruimtes', 'gezamenlijke-keuken-ontbijt.jpg', 'Gasten ontbijten aan de lange tafel in de keuken'],
  ['Omgeving', 'spoorzone-tilburg-avond.jpg', 'De Spoorzone in Tilburg in het avondlicht'],
  ['Omgeving', 'fietsen-bij-de-ingang.jpg', 'Gasten pakken een huurfiets bij de ingang'],
  ['Team en sfeer', 'receptie-welkom.jpg', 'Medewerker verwelkomt gasten bij de receptie']
].map(([m, b, a], i) => ({ client_name: NAAM, drive_file_id: 'demo' + i, drive_map: m, bestandsnaam: b, alt_tekst: a, toegevoegd: '2026-11-2' + (i % 9) + 'T10:00:00Z', bron: 'klant' }));

module.exports = {
  beeldRijen, kennisRij, profielRij, clientRij, autoPublicatieRijen, promptRijen, googleRijen, NAAM, SLUG, SITE, VANDAAG, items, blogRijen, overzichtRij, wekenRijen, conversieRijen, conversieTotalen, aiRijen, rapportRijen, BLOG_TEKST, LIVE };
