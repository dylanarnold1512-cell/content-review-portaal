// Feedbackgeheugen: opmerkingen die een klant bij het afwijzen van een blog schrijft,
// komen letterlijk in een apart adviesblok onderaan het Kennisdocument. De schrijver
// leest het Kennisdocument bij elke blog, dus hij houdt er rekening mee zonder dat een
// workflow is aangepast. Het blok is advies: het Kennisdocument en de geverifieerde
// feiten gaan altijd voor. Er is geen AI bij betrokken, de tekst blijft zoals de klant
// hem schreef.
//
// Een blok bestaat uit de kop, een korte uitleg en maximaal vijf regels, direct achter
// elkaar. Een lege regel sluit het blok. Zo blijft tekst die er later onder wordt gezet
// (zoals extra schrijfregels uit de leerlus) buiten het blok.

const kennisdocument = require('./kennisdocument');

const KOP = 'Feedback van de klant (advies, niet verplicht)';
const UITLEG = 'Dit zijn opmerkingen die de klant eerder gaf op andere blogs. Pas ze alleen toe als ze passen bij het onderwerp van deze blog. Het kennisdocument en de geverifieerde feiten gaan altijd voor. Neem geen feiten uit deze opmerkingen over.';
const MAX_PUNTEN = 5;
const MAX_TEKST = 600;
const MAX_TITEL = 120;

function schoon(tekst) {
  return String(tekst || '').replace(/\s+/g, ' ').trim();
}

function datumNl(datum) {
  const d = datum instanceof Date ? datum : new Date(datum || Date.now());
  return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' });
}

// Eén regel in het blok: datum, blogtitel en de feedback zoals de klant hem schreef.
function maakRegel({ titel, feedback, datum }) {
  let tekst = schoon(feedback);
  if (!tekst) return '';
  if (tekst.length > MAX_TEKST) tekst = tekst.slice(0, MAX_TEKST - 3).trimEnd() + '...';
  const naam = schoon(titel).replace(/"/g, '').slice(0, MAX_TITEL);
  const bron = naam ? `blog "${naam}"` : 'een eerdere blog';
  return `${datumNl(datum)}, ${bron}: ${tekst}`;
}

// Zoekt het blok in de tekst. Geeft de regels met feedback terug en waar het blok staat.
function leesBlok(tekst) {
  const regels = String(tekst || '').split('\n');
  const start = regels.findIndex((r) => r.trim() === KOP);
  if (start === -1) return { gevonden: false, regels: [], start: -1, eind: -1 };
  let eind = start + 1;
  while (eind < regels.length && regels[eind].trim() !== '') eind += 1;
  const punten = regels.slice(start + 1, eind).filter((r) => r.trim() && r.trim() !== UITLEG);
  return { gevonden: true, regels: punten, start, eind };
}

// De losse feedbackregels die nu in de tekst staan, nieuwste eerst.
function haalPunten(tekst) {
  return leesBlok(tekst).regels;
}

function bouwBlok(punten) {
  return [KOP, UITLEG, ...punten].join('\n');
}

// Zet het blok met deze punten onderaan de tekst en haalt een eerder blok weg.
// Geen punten betekent dat het blok helemaal verdwijnt.
function zetBlok(tekst, punten) {
  const huidig = String(tekst || '');
  const info = leesBlok(huidig);
  let rest = huidig;
  if (info.gevonden) {
    const regels = huidig.split('\n');
    regels.splice(info.start, info.eind - info.start);
    rest = regels.join('\n');
  }
  rest = rest.replace(/\s+$/, '');
  if (!punten.length) return rest + '\n';
  return `${rest}\n\n${bouwBlok(punten.slice(0, MAX_PUNTEN))}\n`;
}

// Nieuwe feedback bovenaan, de oudste valt weg zodra er meer dan vijf zijn.
function voegPuntToe(tekst, punt) {
  if (!punt) return String(tekst || '');
  const bestaand = haalPunten(tekst);
  const inhoud = (r) => r.replace(/^[^,]+, /, '');
  if (bestaand.some((r) => inhoud(r) === inhoud(punt))) return String(tekst || '');
  return zetBlok(tekst, [punt, ...bestaand]);
}

// Voor het afwijzen: zet de feedback van de klant in het Kennisdocument. Zonder bestaand
// Kennisdocument gebeurt er niets, want dan zou dit blok het hele document worden.
async function onthoudFeedback(clientNaam, { titel, feedback, datum }) {
  const punt = maakRegel({ titel, feedback, datum });
  if (!punt) return { opgeslagen: false, reden: 'leeg' };
  const huidig = await kennisdocument.getKennisdocument(clientNaam);
  if (!huidig.tekst || !huidig.tekst.trim()) return { opgeslagen: false, reden: 'geen kennisdocument' };
  const nieuw = voegPuntToe(huidig.tekst, punt);
  if (nieuw === huidig.tekst) return { opgeslagen: false, reden: 'staat er al' };
  await kennisdocument.saveKennisdocument(clientNaam, nieuw, huidig.bron || undefined);
  return { opgeslagen: true };
}

module.exports = {
  KOP,
  UITLEG,
  MAX_PUNTEN,
  MAX_TEKST,
  maakRegel,
  haalPunten,
  zetBlok,
  voegPuntToe,
  onthoudFeedback
};
