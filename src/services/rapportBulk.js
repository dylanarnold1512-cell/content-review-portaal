// Alle klanten van een organisatie in een keer starten. Het portaal maakt eerst de Render service wakker
// (die slaapt na een tijd, en dan geeft het maken van het Word bestand een 503) en start daarna de klanten
// een voor een, met een pauze ertussen. Elke start gaat via dezelfde functie als het gewone scherm,
// dus met dezelfde controles en dezelfde registratie in Rapport Starts.

const rapportStart = require('./rapportStart');
const { ORGANISATIES } = require('../config/rapportStart');

const MAX_KLANTEN = 60;
const MAX_BEWAARD = 20;
const jobs = new Map();
let actief = null;

const renderUrl = () => (process.env.RAPPORTAGE_SERVICE_URL || 'https://rapportage-service.onrender.com').replace(/\/+$/, '');
const pauzeMs = () => { const n = Number(process.env.RAPPORT_BULK_PAUZE_MS); return Number.isFinite(n) && n >= 0 ? n : 20000; };
const slaap = (ms) => new Promise((klaar) => setTimeout(klaar, ms));

// Render laten opstarten. Een slapende service geeft eerst een fout of een trage reactie.
async function maakRenderWakker(opties) {
  const o = { pogingen: 12, wacht: 10000, ...(opties || {}) };
  for (let i = 0; i < o.pogingen; i++) {
    try {
      const res = await fetch(`${renderUrl()}/health`, { headers: { Accept: 'application/json' } });
      if (res.ok) return true;
    } catch (err) { /* nog niet wakker */ }
    if (i < o.pogingen - 1) await (o.slaap || slaap)(o.wacht);
  }
  return false;
}

function nieuweJob(org, maand, jaar, rijen) {
  const id = `bulk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id, organisatie: org.id, naam: org.naam, maand, jaar, toegestaan: rijen.map((r) => r.klant), gestart: new Date().toISOString(),
    status: 'bezig', fase: org.id === 'excel' ? 'starten' : 'render', fout: null,
    items: rijen.map((r) => ({ klant: r.klant, status: 'wacht', fout: null, velden: r.velden || {} }))
  };
}

async function draai(job, deps) {
  const d = { start: rapportStart.start, wakker: maakRenderWakker, slaap, pauze: pauzeMs(), ...(deps || {}) };
  try {
    if (job.fase === 'render') {
      const wakker = await d.wakker();
      if (!wakker) {
        job.status = 'fout';
        job.fout = 'De Render service reageert niet. Er is niets gestart. Probeer het over een paar minuten opnieuw.';
        return;
      }
      job.fase = 'starten';
    }
    for (let i = 0; i < job.items.length; i++) {
      const item = job.items[i];
      item.status = 'bezig';
      try {
        await d.start({ organisatieId: job.organisatie, klant: item.klant, maand: job.maand, jaar: job.jaar, velden: item.velden, notities: '', toegestaneKlanten: job.toegestaan });
        item.status = 'gestart';
      } catch (err) {
        item.status = 'fout';
        item.fout = err.message;
      }
      if (i < job.items.length - 1) await d.slaap(d.pauze);
    }
    job.status = job.items.some((x) => x.status === 'fout') ? 'klaar met fouten' : 'klaar';
    job.fase = 'klaar';
  } catch (err) {
    job.status = 'fout';
    job.fout = err.message;
  } finally {
    job.klaarOp = new Date().toISOString();
    if (actief === job.id) actief = null;
  }
}

// rijen: [{ klant, velden: { label: waarde } }]. Geeft meteen de job terug, de voortgang volgt via getJob.
function startBulk({ organisatieId, maand, jaar, rijen, toegestaneKlanten }, deps) {
  const org = ORGANISATIES.find((o) => o.id === organisatieId);
  if (!org) throw new Error('Onbekende organisatie.');
  if (actief) throw new Error('Er loopt al een start voor meerdere klanten. Wacht tot die klaar is.');
  const m = Number(maand);
  const j = Number(jaar);
  if (!(m >= 1 && m <= 12) || !(j >= 2024 && j <= 2100)) throw new Error('Kies een maand en jaar.');
  const lijst = Array.isArray(rijen) ? rijen : [];
  if (!lijst.length) throw new Error('Kies minstens een klant.');
  if (lijst.length > MAX_KLANTEN) throw new Error(`Maximaal ${MAX_KLANTEN} klanten per keer.`);
  const toegestaan = Array.isArray(toegestaneKlanten) && toegestaneKlanten.length ? toegestaneKlanten : org.klanten;
  const gezien = new Set();
  lijst.forEach((r) => {
    if (!r || !toegestaan.includes(r.klant)) throw new Error(`Onbekende klant bij ${org.naam}: ${r && r.klant}`);
    if (gezien.has(r.klant)) throw new Error(`${r.klant} staat dubbel in de lijst.`);
    gezien.add(r.klant);
  });
  const job = nieuweJob(org, m, j, lijst);
  jobs.set(job.id, job);
  while (jobs.size > MAX_BEWAARD) jobs.delete(jobs.keys().next().value);
  actief = job.id;
  // Op de achtergrond. Fouten komen in de job terecht, niet in de aanvraag.
  const klaar = draai(job, deps);
  return { job: getJob(job.id), klaar };
}

function getJob(id) {
  const j = jobs.get(id);
  if (!j) return null;
  const { items, ...rest } = j;
  return { ...rest, items: items.map((x) => ({ klant: x.klant, status: x.status, fout: x.fout, aantalVelden: Object.values(x.velden).filter((w) => String(w).trim() !== '').length })) };
}

function actieveJob() { return actief ? getJob(actief) : null; }

function resetVoorTest() { jobs.clear(); actief = null; }

module.exports = { startBulk, getJob, actieveJob, maakRenderWakker, resetVoorTest };
