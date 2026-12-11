// Eigen foto uploaden bij een eigen blog (Bloggenerator). De browser verkleint de foto (zoals in de beeldbank).
// Eerst gaat de foto naar de beeldbank van de klant, zodat hij later ook te kiezen is en een goede alt tekst krijgt.
// Daarna wordt dezelfde foto direct als uitgelichte afbeelding bij de blog gezet.
// Lukt de beeldbank niet (n8n onbereikbaar of fout), dan krijgt de blog de foto toch, met de blogtitel als alt tekst.
const beeldbank = require('./beeldbank');
const blogTekst = require('./blogTekst');

function controleer(invoer) {
  const mime = String((invoer || {}).mime || '').toLowerCase();
  const data = String((invoer || {}).dataBase64 || '').replace(/^data:[^,]*,/, '');
  if (!beeldbank.TOEGESTANE_TYPES.includes(mime)) return { fout: 'Alleen JPG, PNG of WebP is toegestaan.' };
  if (data.length < 100) return { fout: 'De foto is leeg.' };
  if (data.length > beeldbank.MAX_BASE64) return { fout: 'De foto is te groot, ook na verkleinen.' };
  return { mime, data };
}

async function uploadBijBlog(klantNaam, wpPostId, blogTitel, invoer, deps = {}) {
  const stuur = deps.stuurAfbeelding || beeldbank.stuurAfbeelding;
  const zet = deps.fotoZet || blogTekst.fotoZet;
  const c = controleer(invoer);
  if (c.fout) return { ok: false, status: 400, error: c.fout };
  const titel = String(blogTitel || '').trim();
  const basis = {
    dataBase64: c.data,
    mime: c.mime,
    bestandsnaam: String(invoer.bestandsnaam || '').slice(0, 120),
    breedte: Number(invoer.breedte) || 0,
    hoogte: Number(invoer.hoogte) || 0,
    hint: titel ? ('Foto bij de blog: ' + titel).slice(0, 200) : ''
  };

  let bb = null;
  try {
    bb = await stuur(klantNaam, basis);
    // Weet het systeem niet zeker in welke map de foto hoort, dan nemen we de voorgestelde map.
    if (bb && bb.status === 'onzeker' && bb.voorstelMap) bb = await stuur(klantNaam, { ...basis, mapNaam: bb.voorstelMap });
  } catch (err) {
    bb = { status: 'fout', melding: err.message };
  }
  const inBeeldbank = !!bb && (bb.status === 'geplaatst' || bb.status === 'duplicaat');
  const alt = String((bb && bb.status === 'geplaatst' && bb.alt) || titel || 'Foto bij de blog').slice(0, 250);
  const bestandsnaam = (bb && bb.status === 'geplaatst' && bb.bestandsnaam) || basis.bestandsnaam || 'blogfoto.jpg';

  const uit = await zet(klantNaam, wpPostId, { dataBase64: c.data, mime: c.mime, bestandsnaam, alt });
  return { ok: true, url: (uit && uit.url) || '', alt: (uit && uit.alt) || alt, inBeeldbank };
}

module.exports = { uploadBijBlog, controleer };
