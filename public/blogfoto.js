// De uitgelichte foto bij een blog. Elke klant ziet welke foto bij de blog hoort. Bij een eigen idee dat nog niet
// live staat kan de klant een andere foto kiezen uit de eigen beeldbank (src/services/blogTekst.js).
(function () {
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
        ${foto.kanWijzigen ? `<button class="btn bf-knop" id="bfKies" type="button">${foto.url ? 'Andere foto kiezen' : 'Foto kiezen'}</button>` : ''}
      </div></div><div id="bfKeuze"></div>`;
    const kies = document.getElementById('bfKies');
    if (kies) kies.addEventListener('click', () => openKeuze(blok, foto, item, api, pad, clientId));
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
        const uit = await api(pad + '/foto', { method: 'PUT', body: JSON.stringify({ driveFileId: b.dataset.id }) });
        teken(blok, { url: uit.url, alt: uit.alt, kanWijzigen: true }, item, api, pad, clientId);
      } catch (err) {
        fout.textContent = err.message; fout.hidden = false;
        doel.querySelectorAll('.bf-keuze').forEach((x) => { x.disabled = false; });
        b.classList.remove('bezig');
      }
    }));
  }

  window.BlogFoto = { toon };
})();
