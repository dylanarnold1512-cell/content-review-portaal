// Stories-tabblad: de geplande dagelijkse stories per kanaal. De klant kan een foto of tekst wijzigen, een dag
// overslaan en een kanaal pauzeren. Doet de klant niets, dan plaatst n8n de story vanzelf.
(function () {
  const DAGEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const SEIZOEN = { winter: 'Winter', valentijn: 'Valentijnsdag', voorjaar: 'Voorjaar', pasen: 'Pasen', moederdag: 'Moederdag', zomer: 'Zomer', herfst: 'Herfst', allerheiligen: 'Allerheiligen', kerst: 'Kerst' };
  const STATUS = { gepland: ['Gepland', 'plan'], overgeslagen: ['Overgeslagen', 'let-op'], geplaatst: ['Geplaatst', 'goed'], bezig: ['Wordt geplaatst', 'plan'], deels: ['Deels geplaatst', 'let-op'], fout: ['Niet geplaatst', 'fout'] };

  function datumTekst(datum, vandaag) {
    const d = new Date(datum + 'T12:00:00Z');
    const verschil = Math.round((d - new Date(vandaag + 'T12:00:00Z')) / 86400000);
    const dag = verschil === 0 ? 'Vandaag' : (verschil === 1 ? 'Morgen' : DAGEN[d.getUTCDay()].replace(/^./, (c) => c.toUpperCase()));
    return { dag, datum: d.getUTCDate() + ' ' + MAANDEN[d.getUTCMonth()] };
  }

  function verdeel(stories, kanaal, vandaag) {
    const eigen = (stories || []).filter((s) => s.kanaal === kanaal);
    return { komend: eigen.filter((s) => s.datum >= vandaag), geweest: eigen.filter((s) => s.datum < vandaag && s.status !== 'gepland').reverse() };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { datumTekst, verdeel };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let clientId = '';
  let data = null;
  let kanaal = '';
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function api(pad, methode, body) {
    const res = await fetch('/api/' + encodeURIComponent(clientId) + pad, { method: methode || 'GET', headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const uit = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(uit.error || 'Er ging iets mis.');
    return uit;
  }

  const beeld = (s) => '/api/' + encodeURIComponent(clientId) + '/stories/' + encodeURIComponent(s.id) + '/beeld?v=' + encodeURIComponent(s.versie);

  function kaart(s) {
    const d = datumTekst(s.datum, data.vandaag);
    const st = STATUS[s.status] || [s.status, 'plan'];
    const knoppen = s.kanWijzigen
      ? (s.status === 'gepland' ? '<button type="button" class="p-knop" data-st-wijzig="' + esc(s.id) + '">Wijzigen</button><button type="button" class="st-link" data-st-sla="' + esc(s.id) + '">Overslaan</button>' : '<button type="button" class="p-knop" data-st-terug="' + esc(s.id) + '">Toch plaatsen</button>')
      : '';
    return '<li class="p-kaart st-kaart' + (s.status === 'overgeslagen' ? ' st-uit' : '') + '"><img class="st-beeld" loading="lazy" src="' + esc(beeld(s)) + '" alt="' + esc('Story met de tekst: ' + s.tekst) + '">'
      + '<div class="st-info"><div class="st-dag">' + esc(d.dag) + '<span>' + esc(d.datum) + '</span></div>'
      + '<div class="st-labels"><span class="st-label" data-toon="' + st[1] + '">' + esc(st[0]) + '</span>' + (SEIZOEN[s.seizoen] ? '<span class="st-label">' + SEIZOEN[s.seizoen] + '</span>' : '') + '</div>'
      + (knoppen ? '<div class="st-knoppen">' + knoppen + '</div>' : '') + '</div></li>';
  }

  function teken(melding) {
    const doel = el('storiesInhoud');
    if (!doel || !data) return;
    const k = data.kanalen.find((x) => x.id === kanaal) || data.kanalen[0];
    kanaal = k.id;
    const v = verdeel(data.stories, k.id, data.vandaag);
    const stand = !k.actief ? 'Dit kanaal staat nog niet aan. Er wordt niets geplaatst.' : (k.gepauzeerd ? 'Dit kanaal staat op pauze. Er wordt niets geplaatst.' : (k.testmodus ? 'Dit kanaal staat in de testfase. Er wordt nog niets geplaatst.' : 'We plaatsen elke dag rond 10.00 uur een story met ' + k.website + ' in beeld.'));
    doel.innerHTML = '<div class="st-balk"><div class="st-kanalen" role="group" aria-label="Kies een kanaal">' + data.kanalen.map((x) => '<button type="button" data-st-kanaal="' + esc(x.id) + '" aria-pressed="' + (x.id === k.id) + '">' + esc(x.naam) + '</button>').join('') + '</div>'
      + (k.actief ? '<button type="button" class="p-knop" data-st-pauze="' + (k.gepauzeerd ? '0' : '1') + '">' + (k.gepauzeerd ? 'Weer aanzetten' : 'Pauzeren') + '</button>' : '') + '</div>'
      + '<p class="st-stand">' + esc(stand) + '</p><p class="st-melding" role="status">' + esc(melding || '') + '</p>'
      + (v.komend.length ? '<ul class="st-raster">' + v.komend.map(kaart).join('') + '</ul>' : '<div class="p-kaart st-leeg"><strong>Er staan nog geen stories klaar</strong><p>Zodra er foto\'s in de beeldbank staan, plannen we elke dag een story in.</p></div>')
      + (v.geweest.length ? '<h2 class="st-kop">Afgelopen twee weken</h2><ul class="st-raster st-klein">' + v.geweest.map(kaart).join('') + '</ul>' : '');
  }

  async function laad(melding) {
    const doel = el('storiesInhoud');
    if (doel && !data) doel.innerHTML = '<p class="st-stand">Laden...</p>';
    try {
      data = await api('/stories');
      if (data.beschikbaar) teken(melding);
    } catch (err) {
      if (doel) doel.innerHTML = '<p class="st-stand">' + esc(err.message) + '</p>';
    }
  }

  async function bewaar(id, body, melding) {
    try { await api('/stories/' + encodeURIComponent(id), 'PUT', body); await laad(melding); } catch (err) { teken(err.message); }
  }

  function venster(s) {
    const oud = el('stVenster');
    if (oud) oud.remove();
    const d = document.createElement('dialog');
    d.id = 'stVenster';
    d.className = 'st-venster';
    d.setAttribute('aria-labelledby', 'stVensterTitel');
    d.innerHTML = '<form method="dialog"><h2 id="stVensterTitel">Story wijzigen</h2><label for="stTekst">Tekst in beeld</label><textarea id="stTekst" rows="2" maxlength="' + data.maxTekst + '"></textarea><p class="st-teller" id="stTeller"></p>'
      + '<p class="st-fotokop">Foto</p><div class="st-fotos" id="stFotos">Foto\'s laden...</div><p class="login-error" id="stFout" role="alert"></p>'
      + '<div class="st-voet"><button type="button" class="p-knop" data-st-dicht>Annuleren</button><button type="button" class="p-knop p-knop-hoofd" id="stBewaar">Opslaan</button></div></form>';
    document.body.appendChild(d);
    const tekst = d.querySelector('#stTekst');
    const tel = () => { d.querySelector('#stTeller').textContent = tekst.value.length + ' van ' + data.maxTekst + ' tekens'; };
    let gekozen = s.driveFileId;
    tekst.value = s.tekst;
    tel();
    tekst.addEventListener('input', tel);
    d.addEventListener('close', () => d.remove());
    d.querySelector('[data-st-dicht]').addEventListener('click', () => d.close());
    d.querySelector('#stFotos').addEventListener('click', (e) => {
      const b = e.target.closest('[data-st-foto]');
      if (!b) return;
      gekozen = b.dataset.stFoto;
      d.querySelectorAll('[data-st-foto]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    d.querySelector('#stBewaar').addEventListener('click', async (e) => {
      const body = {};
      if (tekst.value.trim() !== s.tekst) body.tekst = tekst.value;
      if (gekozen !== s.driveFileId) body.driveFileId = gekozen;
      if (!Object.keys(body).length) { d.close(); return; }
      e.target.disabled = true;
      try { await api('/stories/' + encodeURIComponent(s.id), 'PUT', body); d.close(); await laad('De story is aangepast.'); } catch (err) { d.querySelector('#stFout').textContent = err.message; e.target.disabled = false; }
    });
    d.showModal();
    api('/beeldbank').then((b) => {
      const fotos = b.afbeeldingen || [];
      d.querySelector('#stFotos').innerHTML = fotos.length ? fotos.filter((a) => a.driveFileId).map((a) => '<button type="button" data-st-foto="' + esc(a.driveFileId) + '" aria-pressed="' + (a.driveFileId === gekozen) + '"><img loading="lazy" src="/api/' + encodeURIComponent(clientId) + '/beeldbank/afbeelding/' + encodeURIComponent(a.driveFileId) + '" alt="' + esc(a.alt || a.bestandsnaam) + '"></button>').join('') : 'Er staan nog geen foto\'s in de beeldbank.';
    }).catch(() => { d.querySelector('#stFotos').textContent = 'De foto\'s laden even niet.'; });
  }

  document.addEventListener('click', async (e) => {
    const doel = e.target.closest('#storiesInhoud button');
    if (!doel || !data) return;
    const v = doel.dataset;
    if (v.stKanaal) { kanaal = v.stKanaal; teken(); return; }
    if (v.stWijzig) { venster(data.stories.find((s) => s.id === v.stWijzig)); return; }
    doel.disabled = true;
    if (v.stSla) return bewaar(v.stSla, { overslaan: true }, 'Deze dag slaan we over.');
    if (v.stTerug) return bewaar(v.stTerug, { overslaan: false }, 'De story staat weer gepland.');
    if (v.stPauze) {
      const aan = v.stPauze === '1';
      try { await api('/stories/kanaal/' + encodeURIComponent(kanaal) + '/pauze', 'PUT', { gepauzeerd: aan }); await laad(aan ? 'Het kanaal staat op pauze.' : 'Het kanaal staat weer aan.'); } catch (err) { teken(err.message); }
    }
  });

  window.checkStories = async function (id) {
    clientId = id;
    const knop = el('storiesTabBtn');
    try { data = await api('/stories'); if (knop) knop.classList.toggle('hidden', !data.beschikbaar); } catch (err) { if (knop) knop.classList.add('hidden'); }
  };
  window.loadStories = function () { laad(); };
})();
