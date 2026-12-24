// De uitgelichte foto bij een blog. Elke klant ziet welke foto bij de blog hoort en kan hem wisselen zolang de blog
// niet live is: uit de eigen beeldbank, een gecontroleerde stockfoto of een eigen upload (src/routes/api.js).
(function () {
  const MAX_BREEDTE = 1600;
  const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function toon(item, api, pad, clientId) {
    const blok = document.getElementById('fotoBlok');
    if (!blok || !item.wordpressPostId) return;
    let foto;
    try { foto = await api(pad + '/foto'); } catch (err) { return; }
    if (!document.getElementById('fotoBlok') || !foto || (!foto.url && !foto.kanWijzigen)) return;
    teken(blok, foto, item, api, pad, clientId);
  }

  function teken(blok, foto, item, api, pad, clientId) {
    blok.innerHTML = `<div class="bf-kaart">
      ${foto.url ? `<img class="bf-img" src="${esc(foto.url)}" alt="${esc(foto.alt)}">` : ''}
      <div class="bf-tekst"><span class="seo-label">Foto bij deze blog</span>
        <p class="bf-alt">${foto.url ? esc(foto.alt || 'Zonder beschrijving') : 'Er staat nog geen foto bij deze blog. Kies er een, anders kan de blog niet live.'}</p>
        ${foto.kanWijzigen ? `<div class="bf-knoppen">${foto.beeldbank ? '<button class="btn bf-knop" id="bfKies" type="button">Uit jullie beeldbank</button>' : ''}
        <button class="btn bf-knop" id="bfStock" type="button">Stockfoto zoeken</button>
        <button class="btn bf-knop" id="bfUpload" type="button">Eigen foto uploaden</button>
        <input type="file" id="bfBestand" accept="image/jpeg,image/png,image/webp" hidden></div>` : ''}
      </div></div><div id="bfKeuze"></div>`;
    const kies = document.getElementById('bfKies');
    if (kies) kies.addEventListener('click', () => openKeuze(blok, foto, item, api, pad, clientId));
    const stock = document.getElementById('bfStock');
    if (stock) stock.addEventListener('click', () => openStock(blok, item, api, pad, clientId));
    const upload = document.getElementById('bfUpload');
    const bestand = document.getElementById('bfBestand');
    if (upload && bestand) {
      upload.addEventListener('click', () => bestand.click());
      bestand.addEventListener('change', () => { if (bestand.files && bestand.files[0]) uploadFoto(bestand.files[0], blok, item, api, pad, clientId); });
    }
  }

  // Verkleint een bestand naar maximaal MAX_BREEDTE pixels breed, net als in de beeldbank. WebP waar het kan, anders JPG.
  async function verklein(bestand) {
    const bitmap = await createImageBitmap(bestand, { imageOrientation: 'from-image' });
    const schaal = Math.min(1, MAX_BREEDTE / bitmap.width);
    const breedte = Math.max(1, Math.round(bitmap.width * schaal));
    const hoogte = Math.max(1, Math.round(bitmap.height * schaal));
    const canvas = document.createElement('canvas');
    canvas.width = breedte;
    canvas.height = hoogte;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, breedte, hoogte);
    if (bitmap.close) bitmap.close();
    let blob = await new Promise((ok) => canvas.toBlob(ok, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    const dataBase64 = await new Promise((ok, fout) => {
      const lezer = new FileReader();
      lezer.onload = () => ok(String(lezer.result).split(',')[1] || '');
      lezer.onerror = () => fout(new Error('Lezen mislukt'));
      lezer.readAsDataURL(blob);
    });
    return { dataBase64, mime: blob.type, breedte, hoogte };
  }

  async function uploadFoto(bestand, blok, item, api, pad, clientId) {
    const doel = document.getElementById('bfKeuze');
    if (!TYPES.includes(String(bestand.type).toLowerCase())) {
      doel.innerHTML = '<p class="bf-fout">Alleen JPG, PNG of WebP is toegestaan.</p>';
      return;
    }
    const knoppen = blok.querySelectorAll('.bf-knop');
    knoppen.forEach((k) => { k.disabled = true; });
    doel.innerHTML = '<p class="bf-uitleg">Foto uploaden... Dit kan een halve minuut duren.</p>';
    try {
      const klein = await verklein(bestand);
      const naam = String(bestand.name || 'blogfoto').replace(/\.[^.]+$/, '') + (klein.mime === 'image/webp' ? '.webp' : '.jpg');
      const uit = await api(pad + '/foto/upload', { method: 'POST', body: JSON.stringify({ ...klein, bestandsnaam: naam }) });
      await toon(item, api, pad, clientId);
      document.getElementById('bfKeuze').innerHTML = '<p class="bf-uitleg">' + (uit.inBeeldbank
        ? 'Klaar. De blog heeft je foto en hij staat ook in jullie beeldbank.'
        : 'Klaar. De blog heeft je foto. Hij staat (nog) niet in jullie beeldbank.') + '</p>';
    } catch (err) {
      knoppen.forEach((k) => { k.disabled = false; });
      doel.innerHTML = '<p class="bf-fout">' + esc(err.message || 'Uploaden is niet gelukt.') + '</p>';
    }
  }

  async function openKeuze(blok, foto, item, api, pad, clientId) {
    const doel = document.getElementById('bfKeuze');
    doel.innerHTML = '<p class="bf-uitleg">Foto\'s laden...</p>';
    let lijst = [];
    try { lijst = (await api('/' + clientId + '/beeldbank')).afbeeldingen || []; } catch (err) { lijst = []; }
    if (!lijst.length) { doel.innerHTML = '<p class="bf-uitleg">Er staan nog geen foto\'s in jullie beeldbank. Je kunt er foto\'s aan toevoegen bij Beeldbank.</p>'; return; }
    doel.innerHTML = '<p class="bf-uitleg">Kies een foto uit jullie beeldbank. De blog krijgt direct deze foto.</p><div class="bf-raster">' +
      lijst.map((a) => `<button type="button" class="bf-keuze" data-id="${esc(a.driveFileId)}" title="${esc(a.alt || a.bestandsnaam)}"><img loading="lazy" src="/api/${encodeURIComponent(clientId)}/beeldbank/afbeelding/${encodeURIComponent(a.driveFileId)}" alt="${esc(a.alt)}"></button>`).join('') +
      '</div><p class="bf-fout" id="bfFout" hidden></p><div class="bf-acties"><button class="btn" id="bfSluit" type="button">Annuleren</button></div>';
    document.getElementById('bfSluit').addEventListener('click', () => { doel.innerHTML = ''; });
    doel.querySelectorAll('.bf-keuze').forEach((b) => b.addEventListener('click', async () => {
      const fout = document.getElementById('bfFout');
      fout.hidden = true;
      doel.querySelectorAll('.bf-keuze').forEach((x) => { x.disabled = true; });
      b.classList.add('bezig');
      try {
        await api(pad + '/foto', { method: 'PUT', body: JSON.stringify({ driveFileId: b.dataset.id }) });
        await toon(item, api, pad, clientId);
      } catch (err) {
        fout.textContent = err.message; fout.hidden = false;
        doel.querySelectorAll('.bf-keuze').forEach((x) => { x.disabled = false; });
        b.classList.remove('bezig');
      }
    }));
  }

  async function openStock(blok, item, api, pad, clientId) {
    const doel = document.getElementById('bfKeuze');
    const knoppen = blok.querySelectorAll('.bf-knop');
    knoppen.forEach((k) => { k.disabled = true; });
    doel.innerHTML = '<p class="bf-uitleg">Stockfoto\'s zoeken en controleren... Dit kan een halve minuut duren.</p>';
    let fotos;
    try { fotos = (await api(pad + '/foto/stock')).fotos || []; } catch (err) {
      knoppen.forEach((k) => { k.disabled = false; });
      doel.innerHTML = '<p class="bf-fout">' + esc(err.message || 'Zoeken is niet gelukt.') + '</p>';
      return;
    }
    knoppen.forEach((k) => { k.disabled = false; });
    if (!fotos.length) { doel.innerHTML = '<p class="bf-uitleg">Geen passende stockfoto gevonden. Upload gerust een eigen foto.</p>'; return; }
    doel.innerHTML = '<p class="bf-uitleg">Kies een stockfoto. De blog krijgt direct deze foto.</p><div class="bf-raster">' +
      fotos.map((a, i) => `<button type="button" class="bf-keuze" data-i="${i}" title="${esc(a.alt)}"><img loading="lazy" src="${esc(a.preview)}" alt="${esc(a.alt)}"></button>`).join('') +
      '</div><p class="bf-fout" id="bfFout" hidden></p><div class="bf-acties"><button class="btn" id="bfSluit" type="button">Annuleren</button></div>';
    document.getElementById('bfSluit').addEventListener('click', () => { doel.innerHTML = ''; });
    doel.querySelectorAll('.bf-keuze').forEach((b) => b.addEventListener('click', async () => {
      const fout = document.getElementById('bfFout');
      fout.hidden = true;
      doel.querySelectorAll('.bf-keuze').forEach((x) => { x.disabled = true; });
      b.classList.add('bezig');
      const f = fotos[Number(b.dataset.i)];
      try {
        await api(pad + '/foto/stock', { method: 'PUT', body: JSON.stringify({ url: f.url, alt: f.alt }) });
        await toon(item, api, pad, clientId);
      } catch (err) {
        fout.textContent = err.message; fout.hidden = false;
        doel.querySelectorAll('.bf-keuze').forEach((x) => { x.disabled = false; });
        b.classList.remove('bezig');
      }
    }));
  }

  window.BlogFoto = { toon };
})();
