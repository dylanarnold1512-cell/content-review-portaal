// De klant past de tekst van zijn eigen ideeblog aan, direct in het portaal. De server haalt de echte tekst uit
// het WordPress concept en zet de aanpassing daar ook weer terug (src/services/blogTekst.js).
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function toon(item, api, pad, naOpslaan) {
    const blok = document.getElementById('tekstBlok');
    if (!blok || !item.kanTekstAanpassen) return;
    blok.innerHTML = `<div class="bt-balk"><span class="bt-uitleg">Dit is jouw idee. Je kunt de geschreven tekst hier zelf aanpassen.</span><button class="btn bt-knop" id="btStart" type="button">Tekst aanpassen</button></div>`;
    document.getElementById('btStart').addEventListener('click', () => open(item, api, pad, naOpslaan, blok));
  }

  async function open(item, api, pad, naOpslaan, blok) {
    blok.innerHTML = `<div class="bt-editor"><p class="bt-uitleg">Tekst laden...</p></div>`;
    let data;
    try { data = await api(pad + '/tekst'); } catch (err) {
      blok.innerHTML = `<div class="bt-editor"><p class="bt-fout">${esc(err.message)}</p></div>`;
      return;
    }
    const contentEl = document.querySelector('.content-body');
    if (contentEl) contentEl.style.display = 'none';
    blok.innerHTML = `
      <div class="bt-editor">
        <label class="bt-label" for="btTitel">Titel</label>
        <input class="bt-titel" id="btTitel" type="text" maxlength="120" value="${esc(data.titel)}">
        <label class="bt-label">Tekst</label>
        <div class="bt-gereedschap">
          <button type="button" class="bt-gb" data-cmd="bold"><strong>V</strong></button>
          <button type="button" class="bt-gb" data-cmd="italic"><em>C</em></button>
          <button type="button" class="bt-gb" data-cmd="formatBlock" data-waarde="h2">Kop</button>
          <button type="button" class="bt-gb" data-cmd="formatBlock" data-waarde="p">Tekst</button>
          <button type="button" class="bt-gb" data-cmd="insertUnorderedList">Lijst</button>
        </div>
        <div class="bt-tekst content-body" id="btTekst" contenteditable="true">${data.html}</div>
        <p class="bt-fout" id="btFout" hidden></p>
        <div class="bt-acties">
          <button class="btn btn-approve" id="btOpslaan" type="button">Opslaan</button>
          <button class="btn" id="btAnnuleer" type="button">Annuleren</button>
        </div>
        ${/data-vast=/.test(data.html) ? '<p class="bt-uitleg">De grijze blokken zijn vaste onderdelen van je website, zoals het contactblok. Die blijven precies zoals ze zijn.</p>' : ''}
        <p class="bt-uitleg">Je aanpassing wordt direct in je blog gezet. Daarna kun je de blog goedkeuren.</p>
      </div>`;
    const tekst = document.getElementById('btTekst');
    const fout = document.getElementById('btFout');
    blok.querySelectorAll('.bt-gb').forEach((b) => b.addEventListener('mousedown', (e) => {
      e.preventDefault();
      document.execCommand(b.dataset.cmd, false, b.dataset.waarde || null);
    }));
    tekst.addEventListener('paste', (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData('text/plain');
      document.execCommand('insertText', false, t);
    });
    document.getElementById('btAnnuleer').addEventListener('click', () => {
      if (contentEl) contentEl.style.display = '';
      toon(item, api, pad, naOpslaan);
    });
    const opslaan = document.getElementById('btOpslaan');
    opslaan.addEventListener('click', async () => {
      opslaan.disabled = true; fout.hidden = true;
      try {
        await api(pad + '/tekst', { method: 'PUT', body: JSON.stringify({ titel: document.getElementById('btTitel').value, html: tekst.innerHTML }) });
        naOpslaan();
      } catch (err) {
        fout.textContent = err.message; fout.hidden = false; opslaan.disabled = false;
      }
    });
  }

  window.BlogTekst = { toon };
})();
