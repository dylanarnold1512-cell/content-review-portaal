// Eén rij per klant. Nieuwe klant toevoegen = hier een object bijzetten,
// geen nieuwe code. Zie README voor wat elk veld betekent en hoe je het invult.
//
// notionTokenEnv verwijst naar een environment variable omdat elke Notion-
// werkruimte zijn eigen integratie-token heeft (een integratie kan niet over
// werkruimtes heen werken). Zet de echte waarde nooit hier in dit bestand.

const clients = [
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
