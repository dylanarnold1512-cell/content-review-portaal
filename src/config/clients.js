// Eén rij per klant. Nieuwe klant toevoegen = hier een object bijzetten,
// geen nieuwe code. Zie README voor wat elk veld betekent en hoe je het invult.
//
// notionTokenEnv verwijst naar een environment variable omdat elke Notion-
// werkruimte zijn eigen integratie-token heeft (een integratie kan niet over
// werkruimtes heen werken). Zet de echte waarde nooit hier in dit bestand.

const clients = [
  {
    id: 'basecamp-utrecht',
    naam: 'Basecamp Utrecht',
    notionTokenEnv: 'NOTION_TOKEN_BASECAMP',
    databaseId: '41d12e87-c0ac-4f4f-816f-bd2f65f9bb8b', // "Basecamp Utrecht - Content Planning"
    // reviewEnabled/performanceEnabled hieronder zijn alleen nog de fallback-
    // waarden voor als de "Portaal Instellingen"-database in Notion niet
    // bereikbaar is. In het dagelijks gebruik zet je deze aan/uit via het
    // adminpaneel op /admin — zie README, "Klantinstellingen aan/uit zetten".
    reviewEnabled: true,
    // Zelfde soort fallback: bepaalt of de klant de "Idee aandragen"-knop en
    // de automatische idee-verrijking (GPT + jouw goedkeuring) krijgt. Live
    // aan/uit zetten via /admin.
    ideaEnrichmentEnabled: true,
    loginPasswordEnv: 'PORTAL_PASSWORD_BASECAMP',
    // Database met de dagelijkse aggregate prestatie-snapshot (Search Console +
    // GA4), gevuld door een losse n8n-workflow. Leeg laten bij een klant zonder
    // prestatie-koppeling — het portaal toont dan simpelweg geen Prestaties-blok.
    performanceLogDatabaseId: '93a731433ea6446fb31a6ba4ba9dc9cb',
    // Fallback-waarde (zie opmerking bij reviewEnabled hierboven). Pas 'm live
    // aan op /admin — pas aanzetten zodra er minstens ~1 maand aan data in de
    // Prestatie Log staat, anders ziet de klant vooral nullen.
    performanceEnabled: false,
    // Nieuwe Prestaties-weergave (data uit de n8n Prestatie Sync v2). Zet op
    // true zodra de sync draait en de cijfers zijn nagelopen.
    performanceV2: true,
    // Merkprofiel-tabblad (klantprofiel als kaarten). Pas op true zetten zodra het
    // profiel is vastgesteld en het tabblad is nagelopen.
    merkprofiel: false,
    merkprofielNaarKennisdocument: false,
    // AI zichtbaarheid-tabblad (data uit de n8n AI Meting). Live aan/uit via /admin.
    aiZichtbaarheid: false,
    // Namen van de Notion-properties zoals ze in deze database heten.
    // Per klant configureerbaar, want niet elke database zal exact dezelfde
    // kolomnamen gebruiken.
    fields: {
      title: 'Titel',
      status: 'Status',
      category: 'Categorie',
      cta: 'CTA',
      seoTitle: 'SEO Meta Title',
      seoDescription: 'SEO Meta Description',
      publishDate: 'Publicatiedatum',
      customerNotes: 'Opmerkingen klant',
      wordpressPostId: 'WordPress Post ID',
      liveUrl: 'Live URL',
      mainKeyword: 'Hoofdkeyword',
      // Alleen gebruikt voor de idee-verrijking (admin-kant) — niet getoond
      // aan de klant, alleen relevant zodra Status = Idee.
      slug: 'Slug',
      secondaryKeywords: 'Secundaire keywords',
      searchIntent: 'Zoekintentie',
      cluster: 'Cluster',
      clicks30d: 'Clicks (30d)',
      impressions30d: 'Vertoningen (30d)',
      avgPosition30d: 'Gem. positie (30d)',
      pageviews30d: 'Paginaweergaven (30d)',
      // Onderbouwing die de AI meegeeft bij het genereren van een topic: welk
      // cluster achterloopt, en/of het zoekvolume en de moeilijkheidsscore van
      // het gekozen hoofdkeyword. Gevuld door de maandelijkse n8n-workflow,
      // getoond op de Blogs-tab in het "Contentstrategie"-blok.
      strategyRationale: 'Onderbouwing',
      // Top 5 zoekwoorden (30d) waar deze blog op scoort in Search Console,
      // één regel per zoekwoord met positie/clicks/vertoningen. Gevuld door
      // de dagelijkse n8n-sync, getoond per blog op de Prestaties-tab.
      topKeywords30d: 'Top zoekwoorden (30d)',
      intent: 'Intentie',
      existingUrl: 'Bestaande URL'
    },
    // Statuswaarden zoals ze echt in Notion staan (bevestigd op 24-08-2026).
    statusValues: {
      review: 'Ter review',
      approved: 'Goedgekeurd',
      rejected: 'Afgewezen',
      published: 'Gepubliceerd',
      idea: 'Idee',
      planned: 'Gepland',
      generating: 'In generatie'
    }
  },
  {
    id: 'ppe',
    naam: 'PPExport',
    // De clusters in de AI meting zijn hier talen (markten), geen onderwerpen.
    aiClusterSoort: 'markt',
    notionTokenEnv: 'NOTION_TOKEN_PPE',
    performanceV2: true,
    databaseId: 'e85219a5-27a4-44f8-8651-4ef6b957658e', // "PPE Commercial Content Database"
    // reviewEnabled hieronder is alleen nog de fallback-waarde voor als de
    // "Portaal Instellingen"-database in Notion niet bereikbaar is. Sta uit
    // tot de nieuwe n8n-workflows ("PPE - SEO - Blog Automation" concept +
    // "PPE - Publicatie Sync") getest en geactiveerd zijn — pas daarna zelf
    // aanzetten via /admin. Dylan is de reviewer (logt in met
    // PORTAL_PASSWORD_PPE), net als bij Basecamp Utrecht: goedkeuren zet
    // de blog direct live, geen tussenstap.
    reviewEnabled: false,
    ideaEnrichmentEnabled: false,
    loginPasswordEnv: 'PORTAL_PASSWORD_PPE',
    fields: {
      title: 'Titel',
      status: 'Status',
      category: 'Categorie',
      cta: 'CTA',
      seoTitle: 'SEO Meta Title',
      seoDescription: 'SEO Meta Description',
      publishDate: 'Publicatiedatum',
      customerNotes: 'Opmerkingen',
      wordpressPostId: 'WordPress Post ID',
      liveUrl: 'URL',
      mainKeyword: 'Hoofdkeyword',
      // Zonder slug kan een idee niet worden goedgekeurd (zie decideIdeaProposal).
      slug: 'Slug'
    },
    // De blogworkflow van PPExport pakt alleen "In generatie" op, niet "Gepland".
    ideaApprovedStatus: 'In generatie',
    // PPExport heeft geen idee verrijking in n8n. Zoekwoorden en slug van een nieuw idee vul je zelf in Notion in.
    ideasWithoutEnrichment: true,
    // Statuswaarden zoals ze echt in Notion staan (bijgewerkt op 25-08-2026:
    // "Review" hernoemd naar "Ter review", "Goedgekeurd"/"Afgewezen" toegevoegd).
    statusValues: {
      review: 'Ter review',
      approved: 'Goedgekeurd',
      rejected: 'Afgewezen',
      published: 'Gepubliceerd',
      idea: 'Idee',
      planned: 'Gepland',
      generating: 'In generatie'
    }
  },
  {
    id: 'trockenblumengrosshandel',
    naam: 'Trockenblumengrosshandel',
    notionTokenEnv: 'NOTION_TOKEN_TBG',
    performanceV2: true,
    databaseId: '3e75becfdb7245fabaf3207a751c326d', // "Trockenblumengrosshandel Content Planning"
    // Shared klant, testfase op 25-08-2026. Dylan is de reviewer (logt in met
    // PORTAL_PASSWORD_TBG) tot de eerste blog gecontroleerd is, daarna gaat
    // de reviewlink naar de klant via notification_email in de Clients tabel.
    reviewEnabled: true,
    ideaEnrichmentEnabled: false,
    loginPasswordEnv: 'PORTAL_PASSWORD_TBG',
    fields: {
      title: 'Titel',
      status: 'Status',
      category: 'Cluster',
      publishDate: 'Publicatiedatum',
      customerNotes: 'Opmerkingen',
      wordpressPostId: 'WP post ID',
      liveUrl: 'Live URL',
      mainKeyword: 'Hoofdkeyword',
      secondaryKeywords: 'Secundaire keywords',
      searchIntent: 'Zoekintentie',
      cluster: 'Cluster',
      seoTitle: 'SEO Meta Title',
      seoDescription: 'SEO Meta Description',
      slug: 'Slug'
    },
    // Statuswaarden zoals ze in de Trockenblumengrosshandel Notion database staan.
    statusValues: {
      review: 'Ter review',
      approved: 'Goedgekeurd',
      rejected: 'Afgewezen',
      published: 'Gepubliceerd',
      idea: 'Idee',
      planned: 'Gepland',
      generating: 'In generatie'
    }
  },
  {
    id: 'hirs-installaties',
    naam: 'Hirs Installaties',
    producten: 'Beide',
    notionTokenEnv: 'NOTION_TOKEN_HIRS',
    performanceV2: true,
    databaseId: '62a42a66f0af4a28919a65359ce77dbd', // "Hirs Installaties Content Planning"
    // Shared klant met Blogr. en Pagr., onboarding gestart op 13-10-2026. Dylan is de reviewer (logt in met
    // PORTAL_PASSWORD_HIRS) tot de eerste blog gecontroleerd is, daarna krijgt Nick de reviewlink via
    // notification_email in de Clients tabel.
    reviewEnabled: true,
    ideaEnrichmentEnabled: false,
    loginPasswordEnv: 'PORTAL_PASSWORD_HIRS',
    fields: {
      title: 'Titel',
      status: 'Status',
      category: 'Cluster',
      publishDate: 'Publicatiedatum',
      customerNotes: 'Opmerkingen',
      wordpressPostId: 'WP post ID',
      liveUrl: 'Live URL',
      mainKeyword: 'Hoofdkeyword',
      secondaryKeywords: 'Secundaire keywords',
      searchIntent: 'Zoekintentie',
      cluster: 'Cluster',
      seoTitle: 'SEO Meta Title',
      seoDescription: 'SEO Meta Description',
      slug: 'Slug'
    },
    statusValues: {
      review: 'Ter review',
      approved: 'Goedgekeurd',
      rejected: 'Afgewezen',
      published: 'Gepubliceerd',
      idea: 'Idee',
      planned: 'Gepland',
      generating: 'In generatie'
    }
  },
  {
    id: 'schuijt-klussenbedrijf',
    naam: 'Schuijt Klussenbedrijf',
    producten: 'Blogr.',
    notionTokenEnv: 'NOTION_TOKEN_SCHUIJT',
    performanceV2: true,
    databaseId: '630fe108db4e4f329c2d7441fff7f568', // "Schuijt Klussenbedrijf Content Planning"
    // Shared klant met Blogr., website in Sanity (geen WordPress). Dylan is de reviewer (logt in met
    // PORTAL_PASSWORD_SCHUIJT) tot de eerste blog gecontroleerd is, daarna krijgt Leon de reviewlink via
    // notification_email in de Clients tabel.
    reviewEnabled: true,
    ideaEnrichmentEnabled: false,
    loginPasswordEnv: 'PORTAL_PASSWORD_SCHUIJT',
    fields: {
      title: 'Titel',
      status: 'Status',
      category: 'Cluster',
      publishDate: 'Publicatiedatum',
      customerNotes: 'Opmerkingen',
      wordpressPostId: 'WP post ID',
      liveUrl: 'Live URL',
      mainKeyword: 'Hoofdkeyword',
      secondaryKeywords: 'Secundaire keywords',
      searchIntent: 'Zoekintentie',
      cluster: 'Cluster',
      seoTitle: 'SEO Meta Title',
      seoDescription: 'SEO Meta Description',
      slug: 'Slug'
    },
    statusValues: {
      review: 'Ter review',
      approved: 'Goedgekeurd',
      rejected: 'Afgewezen',
      published: 'Gepubliceerd',
      idea: 'Idee',
      planned: 'Gepland',
      generating: 'In generatie'
    }
  },
  // Klanten met alleen Pagr. (landingspagina's): geen Notion blogdatabase. Ze zien in het portaal alleen het onderdeel
  // Landingspagina's. Het product staat in Portaal Instellingen (veld Producten), producten hieronder is de terugval.
  // Inloggen kan pas nadat PORTAL_PASSWORD_MACBOUW en PORTAL_PASSWORD_ROOTS op Render staan.
  {
    id: 'macbouw',
    naam: 'MAC Bouw',
    producten: 'Pagr.',
    loginPasswordEnv: 'PORTAL_PASSWORD_MACBOUW',
    reviewEnabled: false,
    performanceEnabled: false,
    ideaEnrichmentEnabled: false
  },
  {
    id: 'roots',
    naam: 'Hostel Roots',
    producten: 'Beide',
    notionTokenEnv: 'NOTION_TOKEN_ROOTS',
    performanceV2: true,
    databaseId: '425de069ee18816ea38fe30a9d5ef2d9', // "Hostel Roots Content Planning"
    // Shared klant met Blogr. en Pagr., onboarding Blogr. gestart op 27-11-2026. Dylan is de reviewer (logt in met
    // PORTAL_PASSWORD_ROOTS) tot de eerste blog gecontroleerd is, daarna krijgt Marion de reviewlink via
    // notification_email in de Clients tabel.
    reviewEnabled: true,
    ideaEnrichmentEnabled: false,
    loginPasswordEnv: 'PORTAL_PASSWORD_ROOTS',
    fields: {
      title: 'Titel',
      status: 'Status',
      category: 'Cluster',
      publishDate: 'Publicatiedatum',
      customerNotes: 'Opmerkingen',
      wordpressPostId: 'WP post ID',
      liveUrl: 'Live URL',
      mainKeyword: 'Hoofdkeyword',
      secondaryKeywords: 'Secundaire keywords',
      searchIntent: 'Zoekintentie',
      cluster: 'Cluster',
      seoTitle: 'SEO Meta Title',
      seoDescription: 'SEO Meta Description',
      slug: 'Slug'
    },
    statusValues: {
      review: 'Ter review',
      approved: 'Goedgekeurd',
      rejected: 'Afgewezen',
      published: 'Gepubliceerd',
      idea: 'Idee',
      planned: 'Gepland',
      generating: 'In generatie'
    }
  },
  {
    id: 'certo-kyc',
    naam: 'Certo KYC',
    producten: 'Blogr.',
    notionTokenEnv: 'NOTION_TOKEN_CERTO',
    performanceV2: true,
    databaseId: '42fde069ee1881b2b487c88f4c6ee7c2', // "Certo KYC Content Planning"
    // Shared klant met Blogr., website in Sanity (geen WordPress). Dylan is de reviewer (logt in met
    // PORTAL_PASSWORD_CERTO) tot de eerste blog gecontroleerd is, daarna krijgt Romano de reviewlink via
    // notification_email in de Clients tabel.
    reviewEnabled: true,
    ideaEnrichmentEnabled: false,
    loginPasswordEnv: 'PORTAL_PASSWORD_CERTO',
    // Voorbeelden in de Bloggenerator en de Beeldbank, passend bij Certo KYC (zie src/config/voorbeelden.js).
    voorbeelden: {
      titel: 'Bijvoorbeeld: Wanneer ben je als coworkingspace domicilieverlener volgens de Wwft?',
      zoekwoord: 'Bijvoorbeeld: domicilieverlening wwft',
      vraagTitels: {
        wat: 'Welke vraag of situatie komt aan bod?',
        wanneer: 'Sinds wanneer geldt dit, of vanaf wanneer?',
        waar: 'Voor welke vorm van dienstverlening geldt het?',
        prijs: 'Wat kost het, of wat kost niets doen?',
        voor: 'Voor welke operators is dit relevant?',
        bijzonder: 'Wat gaat er in de praktijk vaak mis?'
      },
      vragen: {
        wat: 'Bijvoorbeeld: Operators vragen wanneer een virtual office onder de Wwft valt en wat ze dan moeten vastleggen bij een nieuwe klant.',
        wanneer: 'Bijvoorbeeld: De Wwft geldt al. De AMLR geldt vanaf 10 juli 2027. Vanaf dan gelden extra eisen aan de dossiervorming.',
        waar: 'Bijvoorbeeld: Voor coworkingspaces, serviced offices en virtual offices die een adres beschikbaar stellen voor inschrijving.',
        prijs: 'Bijvoorbeeld: Een boete kan oplopen tot honderdduizenden euro. De gratis KYC-check van Certo KYC kost niets.',
        voor: 'Bijvoorbeeld: Voor eigenaren en compliance medewerkers van coworkingspaces en kantoorverhuurders.',
        bijzonder: 'Bijvoorbeeld: Het dossier is vaak onvolledig, bijvoorbeeld zonder bewijs van het adres of zonder UBO-beoordeling.'
      },
      beeldbank: 'Optioneel: wat staat er op de afbeeldingen? Bijvoorbeeld: werkplek in een coworkingspace, een dossier op een laptop'
    },
    fields: {
      title: 'Titel',
      status: 'Status',
      category: 'Cluster',
      publishDate: 'Publicatiedatum',
      customerNotes: 'Opmerkingen',
      wordpressPostId: 'WP post ID',
      liveUrl: 'Live URL',
      mainKeyword: 'Hoofdkeyword',
      secondaryKeywords: 'Secundaire keywords',
      searchIntent: 'Zoekintentie',
      cluster: 'Cluster',
      seoTitle: 'SEO Meta Title',
      seoDescription: 'SEO Meta Description',
      slug: 'Slug'
    },
    statusValues: {
      review: 'Ter review',
      approved: 'Goedgekeurd',
      rejected: 'Afgewezen',
      published: 'Gepubliceerd',
      idea: 'Idee',
      planned: 'Gepland',
      generating: 'In generatie'
    }
  }
];

function getClient(clientId) {
  const client = clients.find((c) => c.id === clientId);
  if (!client) throw new Error(`Onbekende klant: ${clientId}`);
  return client;
}

function listClients() {
  return clients.map((c) => ({ id: c.id, naam: c.naam, reviewEnabled: c.reviewEnabled }));
}

module.exports = { clients, getClient, listClients };
