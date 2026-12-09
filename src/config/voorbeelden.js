// Voorbeeldteksten in het portaal, per klant. Ze staan in het veld "voorbeelden" van de klant in clients.js.
// Heeft een klant dat veld niet, dan gelden de neutrale voorbeelden hieronder. Die noemen geen branche,
// zodat een klant nooit een voorbeeld van een andere klant ziet.
//
// Opbouw van voorbeelden in clients.js:
//   titel:    voorbeeld bij stap 1 van de bloggenerator
//   zoekwoord: voorbeeld bij stap 3
//   vragen:   per vraag een voorbeeldantwoord (sleutels: wat, wanneer, waar, prijs, voor, bijzonder)
//   beeldbank: voorbeeld bij het omschrijvingsveld van de beeldbank
//   vraagTitels: optioneel, eigen kop per vraag (zelfde sleutels), bijvoorbeeld "Welk probleem lost het op?"
//   vraagUitleg: optioneel, eigen uitleg per vraag

const STANDAARD = {
  titel: 'Bijvoorbeeld: een vraag die klanten vaak stellen, een nieuwe dienst of een actie',
  zoekwoord: 'Bijvoorbeeld: waar je klanten in Google op zoeken',
  vragen: {
    wat: 'Bijvoorbeeld: Wij introduceren een nieuwe dienst en leggen uit wat die inhoudt.',
    wanneer: 'Bijvoorbeeld: Vanaf 1 maart. Aanmelden kan tot en met 15 februari.',
    waar: 'Bijvoorbeeld: Bij ons op kantoor of online.',
    prijs: 'Bijvoorbeeld: Vanaf 100 euro per maand. Een intake is gratis.',
    voor: 'Bijvoorbeeld: Voor bedrijven die dit zelf willen regelen.',
    bijzonder: 'Bijvoorbeeld: Wij doen dit al jaren en kennen de valkuilen.'
  },
  beeldbank: 'Optioneel: wat staat er op de afbeeldingen? Bijvoorbeeld: ons team op kantoor'
};

function voorbeeldenVoor(config) {
  const eigen = (config && config.voorbeelden) || {};
  return {
    titel: eigen.titel || STANDAARD.titel,
    zoekwoord: eigen.zoekwoord || STANDAARD.zoekwoord,
    vragen: { ...STANDAARD.vragen, ...(eigen.vragen || {}) },
    vraagTitels: eigen.vraagTitels || {},
    vraagUitleg: eigen.vraagUitleg || {},
    beeldbank: eigen.beeldbank || STANDAARD.beeldbank
  };
}

module.exports = { STANDAARD, voorbeeldenVoor };
