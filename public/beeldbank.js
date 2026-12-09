// Beeldbank-tabblad: afbeeldingen aanleveren. De browser verkleint elke afbeelding (maximaal 1600 pixels breed,
// WebP) en stuurt hem naar het portaal. Het systeem bepaalt zelf de map, bestandsnaam en alt tekst.
// Is het systeem er niet zeker van, dan kiest de gebruiker hier een map.
(function () {
  const MAX_BREEDTE = 1600;
  const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  let clientId = '';
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function apiBb(pad, opties) {
    const res = await fetch('/api' + pad, opties || { headers: { 'Content-Type': 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.melding || 'Er ging iets mis.');
    return data;
  }

  // Verkleint een bestand naar maximaal MAX_BREEDTE pixels breed. WebP waar de browser dat kan, anders JPG.
  async function verklein(bestand) {
    const bitmap = await createImageBitmap(bestand, { imageOrientation: 'from-image' });
    const schaal = Math.min(1, MAX_BREEDTE / bitmap.width);
    const breedte = Math.max(1, Math.round(bitmap.width * schaal));
    const hoogte = Math.max(1, Math.round(bitmap.height * schaal));
    const canvas = document.createElement('canvas');
    canvas.width = breedte;
    canvas.height = hoogte;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, breedte, hoogte);
    if (bitmap.close) bitmap.close();
    let blob = await new Promise((ok) => canvas.toBlob(ok, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    const dataBase64 = await new Promise((ok, fout) => {
      const lezer = new FileReader();
      lezer.onload = () => ok(String(lezer.result).split(',')[1] || '');
      lezer.onerror = () => fout(new Error('Lezen mislukt'));
      lezer.readAsDataURL(blob);
    });
    return { dataBase64, mime: blob.type, breedte, hoogte, bytes: blob.size };
  }

  function rijHtml(r) {
    let status = '';
    if (r.fase === 'bezig') status = '<span class="bb-status bb-bezig">Bezig met verkleinen en indelen...</span>';
    else if (r.fase === 'geplaatst') status = '<span class="bb-status bb-goed">Geplaatst in map "' + esc(r.map) + '"' + (r.nieuweMap ? ' (nieuwe map)' : '') + '</span><div class="bb-sub">' + esc(r.naam) + '<br>' + esc(r.alt) + '</div>';
    else if (r.fase === 'duplicaat') status = '<span class="bb-status bb-let-op">Deze afbeelding staat er al.</span>';
    else if (r.fase === 'fout') status = '<span class="bb-status bb-fout">' + esc(r.melding) + '</span>';
    else if (r.fase === 'onzeker') {
      const opties = (r.bestaandeMappen || []).map((m) => '<option value="' + esc(m) + '"' + (m === r.voorstelMap ? ' selected' : '') + '>' + esc(m) + '</option>').join('');
      status = '<span class="bb-status bb-let-op">Kies zelf een map</span>'
        + '<div class="bb-kies"><select data-bb-map>' + '<option value="">Kies een bestaande map</option>' + opties + '</select>'
        + '<input type="text" data-bb-nieuw maxlength="40" placeholder="of typ een nieuwe mapnaam" value="' + esc(r.bestaandeMappen && r.bestaandeMappen.includes(r.voorstelMap) ? '' : (r.voorstelMap || '')) + '">'
        + '<button type="button" class="p-knop p-knop-hoofd" data-bb-plaats="' + r.id + '">Plaatsen</button></div>';
    }
    return '<li class="bb-rij" data-id="' + r.id + '"><div class="bb-naam">' + esc(r.bestand) + '</div><div class="bb-info">' + status + '</div></li>';
  }

  const rijen = [];
  let teller = 0;
  function teken() {
    const lijst = el('bbVoortgang');
    if (!lijst) return;
    lijst.innerHTML = rijen.map(rijHtml).join('');
    lijst.classList.toggle('hidden', !rijen.length);
  }

  async function verstuur(r, mapNaam) {
    r.fase = 'bezig';
    teken();
    try {
      const hint = (el('bbHint') && el('bbHint').value || '').trim();
      const antwoord = await apiBb('/' + clientId + '/beeldbank/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...r.payload, hint, mapNaam: mapNaam || '' })
      });
      if (antwoord.status === 'geplaatst') {
        Object.assign(r, { fase: 'geplaatst', map: antwoord.map, naam: antwoord.bestandsnaam, alt: antwoord.alt, nieuweMap: antwoord.nieuweMap });
        r.payload = null;
        laadLijst();
      } else if (antwoord.status === 'duplicaat') {
        Object.assign(r, { fase: 'duplicaat' });
        r.payload = null;
      } else if (antwoord.status === 'onzeker') {
        Object.assign(r, { fase: 'onzeker', voorstelMap: antwoord.voorstelMap, bestaandeMappen: antwoord.bestaandeMappen || [] });
      } else {
        Object.assign(r, { fase: 'fout', melding: antwoord.melding || 'Plaatsen is niet gelukt.' });
        r.payload = null;
      }
    } catch (err) {
      Object.assign(r, { fase: 'fout', melding: err.message });
      r.payload = null;
    }
    teken();
  }

  async function verwerkBestanden(bestanden) {
    for (const bestand of Array.from(bestanden)) {
      const r = { id: ++teller, bestand: bestand.name, fase: 'bezig' };
      rijen.unshift(r);
      teken();
      if (!TYPES.includes(bestand.type)) {
        Object.assign(r, { fase: 'fout', melding: 'Alleen JPG, PNG of WebP kan.' });
        teken();
        continue;
      }
      try {
        const v = await verklein(bestand);
        r.payload = { dataBase64: v.dataBase64, mime: v.mime, breedte: v.breedte, hoogte: v.hoogte, bestandsnaam: bestand.name };
      } catch (err) {
        Object.assign(r, { fase: 'fout', melding: 'Deze afbeelding kon niet gelezen worden.' });
        teken();
        continue;
      }
      await verstuur(r, '');
    }
  }

  let huidigeLijst = [];

  function tekenLijst(afbeeldingen) {
    huidigeLijst = afbeeldingen;
    const lijst = el('bbLijst');
    if (!lijst) return;
    if (!afbeeldingen.length) {
      lijst.innerHTML = '<tr><td colspan="4" class="kd-leeg">Er staan nog geen afbeeldingen in de beeldbank.</td></tr>';
      return;
    }
    lijst.innerHTML = afbeeldingen.map((a) => '<tr><td>' + esc(a.map) + '</td><td>' + (a.driveFileId ? '<span class="bb-bestand" tabindex="0" data-bb-voorbeeld="' + esc(a.driveFileId) + '">' + esc(a.bestandsnaam) + '</span>' : esc(a.bestandsnaam)) + '</td><td>' + esc(a.alt) + '</td><td class="bb-acties">'
      + (a.driveFileId ? '<button type="button" class="mp-link bb-verwijder" data-bb-verwijder="' + esc(a.driveFileId) + '">Verwijderen</button>' : '')
      + '</td></tr>').join('');
  }

  // Twee stappen: eerst "Zeker weten?", dan pas verwijderen. De afbeelding gaat naar de Drive prullenbak,
  // dus een vergissing is daar nog terug te halen.
  async function verwijder(knop) {
    const id = knop.dataset.bbVerwijder;
    if (!id) return;
    if (knop.dataset.bbZeker !== '1') {
      knop.dataset.bbZeker = '1';
      knop.textContent = 'Zeker weten?';
      setTimeout(() => { if (knop.isConnected) { knop.dataset.bbZeker = ''; knop.textContent = 'Verwijderen'; } }, 5000);
      return;
    }
    knop.disabled = true;
    knop.textContent = 'Bezig...';
    try {
      const antwoord = await apiBb('/' + clientId + '/beeldbank/verwijder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ driveFileId: id }) });
      if (antwoord.status === 'verwijderd' || antwoord.status === 'niet_gevonden') {
        tekenLijst(huidigeLijst.filter((a) => a.driveFileId !== id));
      } else {
        throw new Error(antwoord.melding || 'Verwijderen lukte niet.');
      }
    } catch (err) {
      knop.disabled = false;
      knop.textContent = 'Lukte niet, probeer het later opnieuw';
      knop.dataset.bbZeker = '';
      knop.title = err.message;
    }
  }

  // Voorbeeld bij hoveren (of tikken op een telefoon): een zwevend venster met de afbeelding. De afbeelding
  // wordt pas opgehaald als iemand erop wijst en blijft daarna in de cache van de browser.
  let voorbeeld = null;
  function voorbeeldBox() {
    if (voorbeeld) return voorbeeld;
    voorbeeld = document.createElement('div');
    voorbeeld.className = 'bb-voorbeeld hidden';
    voorbeeld.innerHTML = '<img alt="" /><div class="bb-voorbeeld-tekst"></div>';
    document.body.appendChild(voorbeeld);
    return voorbeeld;
  }
  function toonVoorbeeld(doel) {
    const id = doel && doel.dataset.bbVoorbeeld;
    if (!id) return;
    const box = voorbeeldBox();
    const img = box.querySelector('img');
    const tekst = box.querySelector('.bb-voorbeeld-tekst');
    const a = huidigeLijst.find((x) => x.driveFileId === id) || {};
    tekst.textContent = 'Laden...';
    img.onload = () => { tekst.textContent = a.alt || ''; };
    img.onerror = () => { tekst.textContent = 'Geen voorbeeld beschikbaar.'; img.removeAttribute('src'); };
    img.alt = a.alt || a.bestandsnaam || '';
    img.src = '/api/' + encodeURIComponent(clientId) + '/beeldbank/afbeelding/' + encodeURIComponent(id);
    box.classList.remove('hidden');
    const r = doel.getBoundingClientRect();
    const breedte = 340;
    const links = Math.max(8, Math.min(window.innerWidth - breedte - 8, r.left));
    let boven = r.bottom + 8;
    if (boven + 320 > window.innerHeight) boven = Math.max(8, r.top - 328);
    box.style.left = links + 'px';
    box.style.top = boven + 'px';
  }
  function verbergVoorbeeld() { if (voorbeeld) voorbeeld.classList.add('hidden'); }

  async function laadLijst() {
    try {
      const data = await apiBb('/' + clientId + '/beeldbank');
      tekenLijst(data.afbeeldingen || []);
      const hint = el('bbHint');
      if (hint && data.voorbeeldHint) hint.placeholder = data.voorbeeldHint;
    } catch (err) {
      const lijst = el('bbLijst');
      if (lijst) lijst.innerHTML = '<tr><td colspan="4" class="kd-leeg">De lijst laadt even niet.</td></tr>';
      return;
    }
    // Daarna op de achtergrond regels weghalen waarvan het bestand al uit Drive is verdwenen.
    try {
      const op = await apiBb('/' + clientId + '/beeldbank/opschonen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (op && op.verwijderd > 0) {
        const data = await apiBb('/' + clientId + '/beeldbank');
        tekenLijst(data.afbeeldingen || []);
      }
    } catch (err) { /* opschonen is een extraatje, de lijst blijft staan */ }
  }

  function koppel() {
    const tabel = el('bbLijst');
    if (tabel && !tabel.dataset.gekoppeld) {
      tabel.dataset.gekoppeld = '1';
      tabel.addEventListener('click', (e) => {
        const knop = e.target.closest('[data-bb-verwijder]');
        if (knop) { verwijder(knop); return; }
        const bestand = e.target.closest('[data-bb-voorbeeld]');
        if (bestand) toonVoorbeeld(bestand);
      });
      tabel.addEventListener('mouseover', (e) => { const b = e.target.closest('[data-bb-voorbeeld]'); if (b) toonVoorbeeld(b); });
      tabel.addEventListener('mouseout', (e) => { if (e.target.closest('[data-bb-voorbeeld]')) verbergVoorbeeld(); });
      tabel.addEventListener('focusin', (e) => { const b = e.target.closest('[data-bb-voorbeeld]'); if (b) toonVoorbeeld(b); });
      tabel.addEventListener('focusout', verbergVoorbeeld);
      document.addEventListener('click', (e) => { if (!e.target.closest('[data-bb-voorbeeld]')) verbergVoorbeeld(); });
    }
    const invoer = el('bbBestand');
    if (invoer && !invoer.dataset.gekoppeld) {
      invoer.dataset.gekoppeld = '1';
      invoer.addEventListener('change', () => { if (invoer.files && invoer.files.length) verwerkBestanden(invoer.files); invoer.value = ''; });
    }
    const zone = el('bbDropzone');
    if (zone && !zone.dataset.gekoppeld) {
      zone.dataset.gekoppeld = '1';
      ['dragenter', 'dragover'].forEach((n) => zone.addEventListener(n, (e) => { e.preventDefault(); zone.classList.add('sleep'); }));
      ['dragleave', 'drop'].forEach((n) => zone.addEventListener(n, (e) => { e.preventDefault(); zone.classList.remove('sleep'); }));
      zone.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length) verwerkBestanden(e.dataTransfer.files); });
    }
    const voortgang = el('bbVoortgang');
    if (voortgang && !voortgang.dataset.gekoppeld) {
      voortgang.dataset.gekoppeld = '1';
      voortgang.addEventListener('click', (e) => {
        const knop = e.target.closest('[data-bb-plaats]');
        if (!knop) return;
        const r = rijen.find((x) => String(x.id) === knop.dataset.bbPlaats);
        const rij = knop.closest('.bb-rij');
        if (!r || !rij || !r.payload) return;
        const gekozen = (rij.querySelector('[data-bb-nieuw]').value || '').trim() || rij.querySelector('[data-bb-map]').value;
        if (!gekozen) return;
        verstuur(r, gekozen);
      });
    }
  }

  async function controleer(id) {
    clientId = id;
    const knop = el('beeldbankTabBtn');
    try {
      const data = await apiBb('/' + clientId + '/beeldbank');
      if (knop) knop.classList.toggle('hidden', !data.beschikbaar);
    } catch (err) {
      if (knop) knop.classList.add('hidden');
    }
  }

  window.checkBeeldbank = controleer;
  window.loadBeeldbank = function () { koppel(); laadLijst(); };
})();
