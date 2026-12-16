// Google Ads agent: de actiepunten uit het register (n8n Data Table agent_actiepunten).
// Gebruikt adminApi en escapeHtmlAdmin uit admin.js. Het filteren staat in een apart model zodat het te testen is.
(function () {
  function klanten(punten) {
    return [...new Set(punten.map((p) => p.klant).filter(Boolean))].sort();
  }

  // Filter op klant, status, prioriteit en soort. Standaard alleen open punten.
  function filterPunten(punten, f) {
    const zoek = String(f.zoek || '').trim().toLowerCase();
    return punten.filter((p) => {
      if (f.klant && p.klant !== f.klant) return false;
      if (f.status && p.status !== f.status) return false;
      if (f.prioriteit && p.prioriteit !== f.prioriteit) return false;
      if (f.soort && p.soort !== f.soort) return false;
      if (zoek && !`${p.waar} ${p.voorstel} ${p.waarom} ${p.soort}`.toLowerCase().includes(zoek)) return false;
      return true;
    });
  }

  // Tegels bovenaan, voor de gekozen klant: open per prioriteit en het aantal gedaan.
  function telTegels(punten, klant) {
    const van = punten.filter((p) => !klant || p.klant === klant);
    const open = van.filter((p) => p.status === 'open');
    return {
      open: open.length,
      hoog: open.filter((p) => p.prioriteit === 'Hoog').length,
      middel: open.filter((p) => p.prioriteit === 'Middel').length,
      laag: open.filter((p) => p.prioriteit === 'Laag').length,
      gedaan: van.filter((p) => p.status === 'gedaan').length
    };
  }

  // Observaties van de agent voor de gekozen klant. Zonder gekozen klant: allemaal.
  function observatiesVoor(notities, klant) {
    return ((notities && notities.observaties) || []).filter((n) => (!klant || n.klant === klant) && String(n.tekst || '').trim());
  }

  // Vragen die nog geen antwoord hebben, voor de gekozen klant.
  function openVragen(notities, klant) {
    const n = notities || {};
    const beantwoord = new Set((n.antwoorden || []).map((a) => `${a.klant}|${a.id}`));
    return (n.vragen || []).filter((v) => (!klant || v.klant === klant) && !beantwoord.has(`${v.klant}|${v.id}`));
  }

  // Rapporten voor de gekozen klant, nieuwste week eerst. Zonder gekozen klant: allemaal.
  function rapportenVoor(rapporten, klant) {
    return (rapporten || []).filter((r) => !klant || r.klant === klant)
      .sort((a, b) => String(b.weekTot).localeCompare(String(a.weekTot)) || String(a.klant).localeCompare(String(b.klant)));
  }

  const model = { filterPunten, telTegels, klanten, observatiesVoor, openVragen, rapportenVoor };
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const e = (t) => escapeHtmlAdmin(String(t === undefined || t === null ? '' : t));
  const STATUS_LABEL = { open: 'Open', gedaan: 'Gedaan', afgewezen: 'Afgewezen', verlopen: 'Verlopen' };
  const RAIL = { Hoog: 'gaa-rail-hoog', Middel: 'gaa-rail-middel', Laag: 'gaa-rail-laag' };
  const staat = { oudOpen: false, rapporten: [], rapportenAlles: false, punten: null, notities: { observaties: [], vragen: [], antwoorden: [] }, notitiesOpen: false, keuze: {}, filter: { klant: '', status: 'open', prioriteit: '', soort: '', zoek: '' }, melding: '', open: {} };

  function opties(lijst, gekozen, leeg) {
    return `<option value="">${e(leeg)}</option>` + lijst.map((w) => `<option value="${e(w)}" ${w === gekozen ? 'selected' : ''}>${e(w)}</option>`).join('');
  }

  function tegelsHtml() {
    const t = telTegels(staat.punten, staat.filter.klant);
    const f = staat.filter;
    const tegel = (sleutel, waarde, getal, label, klasse) => {
      const actief = f[sleutel] === waarde && (sleutel !== 'prioriteit' || f.status === 'open');
      return `<button type="button" class="gaa-tegel ${klasse} ${actief ? 'actief' : ''}" data-tegel="${sleutel}" data-waarde="${e(waarde)}" aria-pressed="${actief}"><span class="gaa-tegel-getal">${getal}</span><span class="gaa-tegel-label">${e(label)}</span></button>`;
    };
    return `<div class="gaa-tegels">
      ${tegel('status', 'open', t.open, 'Open punten', 'gaa-t-open')}
      ${tegel('prioriteit', 'Hoog', t.hoog, 'Hoge prioriteit', 'gaa-t-hoog')}
      ${tegel('prioriteit', 'Middel', t.middel, 'Middel', 'gaa-t-middel')}
      ${tegel('status', 'gedaan', t.gedaan, 'Gedaan', 'gaa-t-gedaan')}
    </div>`;
  }

  function filterHtml() {
    const f = staat.filter;
    const soorten = [...new Set(staat.punten.map((p) => p.soort).filter(Boolean))].sort();
    return `<div class="gaa-filters">
      <label class="gaa-filter"><span>Klant</span><select data-filter="klant">${opties(klanten(staat.punten), f.klant, 'Alle klanten')}</select></label>
      <label class="gaa-filter"><span>Status</span><select data-filter="status">${opties(Object.keys(STATUS_LABEL), f.status, 'Alle').replace(/>(open|gedaan|afgewezen|verlopen)</g, (m, w) => `>${STATUS_LABEL[w]}<`)}</select></label>
      <label class="gaa-filter"><span>Soort</span><select data-filter="soort">${opties(soorten, f.soort, 'Alle')}</select></label>
      <label class="gaa-filter gaa-zoek"><span>Zoeken</span><input type="search" id="gaaZoek" value="${e(f.zoek)}" placeholder="Zoek in waar, voorstel of reden"></label>
    </div>`;
  }

  function datum(iso) {
    return iso ? String(iso).slice(0, 10) : '';
  }

  function puntHtml(p) {
    const open = staat.open[p.sleutel];
    const acties = p.status === 'open'
      ? `<button type="button" class="gaa-knop gaa-knop-goed" data-actie="gedaan" data-sleutel="${e(p.sleutel)}">Gedaan</button>
         <button type="button" class="gaa-knop" data-actie="afgewezen" data-sleutel="${e(p.sleutel)}">Afwijzen</button>`
      : `<button type="button" class="gaa-knop" data-actie="open" data-sleutel="${e(p.sleutel)}">Heropenen</button>`;
    const detail = open ? `<div class="gaa-detail">
      <div class="gaa-detail-kop">Waarom</div><p>${e(p.waarom)}</p>
      ${p.cijfers ? `<div class="gaa-detail-kop">Cijfers</div><p class="gaa-cijfers">${e(p.cijfers)}</p>` : ''}
      ${p.afwijsreden ? `<div class="gaa-detail-kop">Reden van afwijzen</div><p>${e(p.afwijsreden)}</p>` : ''}
      <div class="gaa-detail-voet"><span>Eerst gezien ${e(datum(p.eerstGezien))}</span><span>Laatst gezien ${e(datum(p.laatstGezien))}</span><span>${p.keerGezien} keer gezien</span><span>Bron: ${e(p.detector || p.bron)}</span><span class="gaa-sleutel">${e(p.sleutel)}</span></div>
    </div>` : '';
    return `<article class="gaa-punt ${RAIL[p.prioriteit] || 'gaa-rail-laag'}">
      <div class="gaa-rij">
        <button type="button" class="gaa-i ${open ? 'actief' : ''}" data-open="${e(p.sleutel)}" aria-expanded="${open ? 'true' : 'false'}" title="Waarom en cijfers">i</button>
        <div class="gaa-tekst">
          <div class="gaa-titel">${e(p.voorstel)}</div>
          <div class="gaa-tags">
            <span class="gaa-tag gaa-tag-prio">${e(p.prioriteit || 'Geen prioriteit')}</span>
            <span class="gaa-tag">${e(p.soort)}</span>
            ${p.waar ? `<span class="gaa-tag gaa-tag-waar">${e(p.waar)}</span>` : ''}
            ${staat.filter.klant ? '' : `<span class="gaa-tag gaa-tag-klant">${e(p.klant)}</span>`}
            <span class="gaa-tag gaa-st-${e(p.status)}">${e(STATUS_LABEL[p.status] || p.status)}</span>
          </div>
        </div>
        <div class="gaa-acties">${acties}</div>
      </div>
      ${detail}
    </article>`;
  }

  function vragenHtml() {
    const lijst = openVragen(staat.notities, staat.filter.klant);
    if (!lijst.length) return '';
    const kaart = (v, i) => `<div class="gaa-vraag" data-vraag="${i}">
      <div class="gaa-vraag-tekst">${e(v.vraag)}${staat.filter.klant ? '' : ` <span class="gaa-tag gaa-tag-klant">${e(v.klant)}</span>`}</div>
      ${v.opties.length ? `<div class="gaa-opties">${v.opties.map((o, j) => `<label class="gaa-optie"><input type="radio" name="gaaV${i}" value="${e(o)}" ${staat.keuze[`${v.klant}|${v.id}`] === o ? 'checked' : ''}> ${e(o)}</label>`).join('')}</div>` : ''}
      <textarea class="gaa-antwoord" rows="2" placeholder="${v.opties.length ? 'Of schrijf je eigen antwoord' : 'Schrijf je antwoord'}"></textarea>
      <button type="button" class="gaa-knop gaa-knop-goed" data-beantwoord="${i}">Antwoord opslaan</button>
    </div>`;
    return `<div class="gaa-vragen"><h2>Vragen van de agent (${lijst.length})</h2><p class="gaa-uitleg">Jouw antwoord wordt klantkennis. De agent gebruikt het bij de volgende run en vraagt het niet opnieuw.</p>${lijst.map(kaart).join('')}</div>`;
  }

  function notitiesHtml() {
    const lijst = observatiesVoor(staat.notities, staat.filter.klant);
    if (!lijst.length) return '';
    const blok = (n) => `<div class="gaa-notitie"><div class="gaa-detail-kop">Observaties van de agent${staat.filter.klant ? '' : ` (${e(n.klant)})`}</div><p class="gaa-cijfers">${e(n.tekst)}</p><div class="gaa-detail-voet"><span>Bijgewerkt ${e(datum(n.bijgewerkt))}</span></div></div>`;
    return `<div class="gaa-notities">
      <button type="button" class="gaa-knop" data-notities="1" aria-expanded="${staat.notitiesOpen ? 'true' : 'false'}">${staat.notitiesOpen ? 'Verberg' : 'Toon'} observaties van de agent</button>
      ${staat.notitiesOpen ? lijst.map(blok).join('') : ''}
    </div>`;
  }

  const euroF = (n) => `€${new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 }).format(Math.abs(Math.round(Number(n) || 0)))}`;
  const roasF = (n) => new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
  function uitkomst(w) {
    const x = Math.round(Number(w) || 0);
    return x < 0 ? `<span class="gaa-slecht">verlies ${euroF(x)}</span>` : (x > 0 ? `<span class="gaa-goed">winst ${euroF(x)}</span>` : 'nul');
  }

  // Een oogopslag: per klant het laatste rapport. Eerst waar het misgaat (verlies, grootste bovenaan), dan wat nu moet.
  function overzichtHtml() {
    const alle = rapportenVoor(staat.rapporten, staat.filter.klant);
    const perKlant = [];
    const gezien = new Set();
    for (const r of alle) { if (!gezien.has(r.klant) && r.kort) { gezien.add(r.klant); perKlant.push(r); } }
    return perKlant.map((r) => {
      const k = r.kort;
      const camps = [...k.campagnes].sort((a, b) => (a.genoegData === b.genoegData ? a.winst - b.winst : (a.genoegData ? -1 : 1)));
      const rij = (c) => `<div class="gaa-ov-rij ${c.genoegData && c.winst < 0 ? 'gaa-ov-slecht' : ''}">
        <span class="gaa-ov-naam">${e(c.naam)}</span><span class="gaa-ov-getal">${euroF(c.kosten)}</span><span class="gaa-ov-getal">ROAS ${roasF(c.roas)}</span>
        <span class="gaa-ov-uit">${c.genoegData ? `${uitkomst(c.winst)}${c.periode === '12 weken' ? ' <span class="gaa-vaag">(12 wkn)</span>' : ''}` : '<span class="gaa-vaag">te weinig data</span>'}</span></div>`;
      const doe = k.doeNu.length ? `<ol class="gaa-doe">${k.doeNu.map((d) => `<li><strong>${e(d.opdracht)}</strong>${d.onderbouwing ? `<span>${e(d.onderbouwing)}</span>` : ''}${d.letOp ? `<span class="gaa-vaag">${e(d.letOp)}</span>` : ''}</li>`).join('')}</ol>` : '<p class="gaa-vaag">Geen actie nodig.</p>';
      return `<div class="gaa-ov">
        <div class="gaa-ov-kop"><div><div class="gaa-ov-klant">${e(r.klant)} · laatste 4 weken, tot ${e(datum(r.weekTot))}</div><div class="gaa-ov-groot">${uitkomst(k.account.winst)} <span class="gaa-vaag">ROAS ${roasF(k.account.roas)} bij omslag ${roasF(k.omslag)}</span></div></div>
          <div class="gaa-acties"><a class="gaa-knop gaa-knop-goed" href="/api/admin/google-ads-agent/rapporten/document?sleutel=${encodeURIComponent(r.sleutel)}" target="_blank" rel="noopener">Volledig rapport</a></div></div>
        <p class="gaa-ov-tekst">${e(k.conclusie)}</p>
        ${k.letOp ? '<p class="gaa-ov-waarsch">Let op: in dit rapport staan getallen die niet in de cijfers voorkomen. Open het rapport voor de controle.</p>' : ''}
        <div class="gaa-ov-kolommen">
          <div><h3>Waar het misgaat en loopt</h3>${camps.map(rij).join('')}</div>
          <div><h3>Doe nu</h3>${doe}</div>
        </div></div>`;
    }).join('');
  }

  function rapportenHtml() {
    const alle = rapportenVoor(staat.rapporten, staat.filter.klant);
    if (!alle.length) return '';
    const getoond = staat.rapportenAlles ? alle : alle.slice(0, 4);
    const url = (r, dl) => `/api/admin/google-ads-agent/rapporten/document?${dl ? 'download=1&' : ''}sleutel=${encodeURIComponent(r.sleutel)}`;
    const rij = (r) => `<div class="gaa-rapport">
      <div class="gaa-rapport-tekst"><div class="gaa-titel">${e(r.titel || 'Rapport')}</div><div class="gaa-tags"><span class="gaa-tag gaa-tag-klant">${e(r.klant)}</span><span class="gaa-tag">Week tot ${e(datum(r.weekTot))}</span><span class="gaa-tag">Gemaakt ${e(datum(r.gemaakt))}</span></div></div>
      <div class="gaa-acties"><a class="gaa-knop gaa-knop-goed" href="${e(url(r, false))}" target="_blank" rel="noopener">Openen</a><a class="gaa-knop" href="${e(url(r, true))}">Downloaden</a></div>
    </div>`;
    return `<div class="gaa-rapporten"><h2>Weekrapporten (${alle.length})</h2>
      <p class="gaa-uitleg">Elke maandag een rapport per klant: oordeel op vier weken, signalen van de laatste week en het effect van je wijzigingen. Openen en daar afdrukken geeft een PDF.</p>
      ${getoond.map(rij).join('')}
      ${alle.length > 4 ? `<button type="button" class="gaa-knop" data-alle-rapporten="1">${staat.rapportenAlles ? 'Toon minder' : `Toon alle ${alle.length} rapporten`}</button>` : ''}
    </div>`;
  }

  function filterKlantHtml() {
    const lijst = [...new Set([...klanten(staat.punten), ...staat.rapporten.map((r) => r.klant)].filter(Boolean))].sort();
    if (lijst.length < 2) return '';
    return `<div class="gaa-filters"><label class="gaa-filter"><span>Klant</span><select data-filter="klant">${opties(lijst, staat.filter.klant, 'Alle klanten')}</select></label></div>`;
  }

  function teken() {
    const root = document.getElementById('viewGoogleadsagent');
    const gefilterd = filterPunten(staat.punten, staat.filter);
    root.innerHTML = `<div class="p-pagina gaa-pagina">
      <div class="p-ov-kop"><div><h1>Google Ads agent</h1><p>Waar het misgaat en wat je nu doet, op basis van de laatste vier weken.</p></div></div>
      ${staat.melding ? `<div class="admin-error">${e(staat.melding)}</div>` : ''}
      ${filterKlantHtml()}
      ${overzichtHtml()}
      ${rapportenHtml()}
      <div class="gaa-oud">
        <button type="button" class="gaa-knop" data-oud="1" aria-expanded="${staat.oudOpen}">${staat.oudOpen ? 'Verberg' : 'Toon'} losse actiepunten (${telTegels(staat.punten, staat.filter.klant).open} open)</button>
        ${staat.oudOpen ? `${tegelsHtml()}${vragenHtml()}${notitiesHtml()}${filterHtml()}
        <p class="gaa-aantal">${gefilterd.length} ${gefilterd.length === 1 ? 'punt' : 'punten'} getoond</p>
        ${gefilterd.length ? gefilterd.map(puntHtml).join('') : '<p class="gaa-leeg">Geen punten met deze filters.</p>'}` : ''}
      </div>
    </div>`;
    bind(root);
  }

  async function zet(sleutel, status, afwijsreden) {
    const punt = staat.punten.find((p) => p.sleutel === sleutel);
    try {
      await adminApi('/google-ads-agent/status', { method: 'POST', body: JSON.stringify({ sleutel, status, afwijsreden }) });
      punt.status = status;
      punt.afwijsreden = status === 'afgewezen' ? afwijsreden : '';
      staat.melding = '';
    } catch (err) {
      staat.melding = err.message;
    }
    teken();
  }

  function bind(root) {
    root.querySelectorAll('[data-tegel]').forEach((b) => b.addEventListener('click', () => {
      const { tegel, waarde } = b.dataset;
      if (tegel === 'status') {
        staat.filter.status = staat.filter.status === waarde ? '' : waarde;
        staat.filter.prioriteit = '';
      } else {
        staat.filter.status = 'open';
        staat.filter.prioriteit = staat.filter.prioriteit === waarde ? '' : waarde;
      }
      teken();
    }));
    root.querySelectorAll('[data-beantwoord]').forEach((b) => b.addEventListener('click', async () => {
      const lijst = openVragen(staat.notities, staat.filter.klant);
      const v = lijst[Number(b.dataset.beantwoord)];
      const kaart = b.closest('.gaa-vraag');
      const gekozen = kaart.querySelector('input[type="radio"]:checked');
      const eigen = kaart.querySelector('textarea').value.trim();
      const antwoord = eigen || (gekozen ? gekozen.value : '');
      if (antwoord.length < 2) { staat.melding = 'Kies een optie of schrijf een antwoord.'; teken(); return; }
      try {
        await adminApi('/google-ads-agent/antwoord', { method: 'POST', body: JSON.stringify({ klant: v.klant, id: v.id, vraag: v.vraag, antwoord }) });
        staat.notities.antwoorden.push({ klant: v.klant, id: v.id });
        staat.melding = '';
      } catch (err) {
        staat.melding = err.message;
      }
      teken();
    }));
    root.querySelectorAll('[data-alle-rapporten]').forEach((b) => b.addEventListener('click', () => { staat.rapportenAlles = !staat.rapportenAlles; teken(); }));
    root.querySelectorAll('[data-oud]').forEach((b) => b.addEventListener('click', () => { staat.oudOpen = !staat.oudOpen; teken(); }));
    root.querySelectorAll('[data-notities]').forEach((b) => b.addEventListener('click', () => { staat.notitiesOpen = !staat.notitiesOpen; teken(); }));
    root.querySelectorAll('[data-filter]').forEach((s) => s.addEventListener('change', () => { staat.filter[s.dataset.filter] = s.value; teken(); }));
    const zoek = root.querySelector('#gaaZoek');
    if (zoek) zoek.addEventListener('input', () => {
      staat.filter.zoek = zoek.value;
      teken();
      const nieuw = document.getElementById('gaaZoek');
      nieuw.focus();
      nieuw.setSelectionRange(nieuw.value.length, nieuw.value.length);
    });
    root.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { staat.open[b.dataset.open] = !staat.open[b.dataset.open]; teken(); }));
    root.querySelectorAll('[data-actie]').forEach((b) => b.addEventListener('click', () => {
      const { actie, sleutel } = b.dataset;
      if (actie === 'afgewezen') {
        const reden = window.prompt('Waarom wijs je dit punt af? De agent onthoudt de reden en stelt het niet opnieuw voor.');
        if (reden === null) return;
        if (reden.trim().length < 5) { staat.melding = 'Geef een reden van minimaal een paar woorden.'; teken(); return; }
        zet(sleutel, 'afgewezen', reden.trim());
      } else {
        zet(sleutel, actie, '');
      }
    }));
  }

  window.renderGoogleAdsAgent = async function () {
    const root = document.getElementById('viewGoogleadsagent');
    if (!staat.punten) root.innerHTML = '<div class="p-pagina"><p class="gaa-leeg">Laden</p></div>';
    try {
      const data = await adminApi('/google-ads-agent');
      staat.punten = data.punten;
      staat.notities = data.notities || { observaties: [], vragen: [], antwoorden: [] };
      staat.melding = '';
      // De rapporten zijn een extra: ontbreekt de tabel of de koppeling, dan blijven de punten gewoon zichtbaar.
      try { staat.rapporten = (await adminApi('/google-ads-agent/rapporten')).rapporten || []; } catch (_) { /* negeren */ }
      // Eerste keer: kies de enige klant als er maar een is, zodat de tegels meteen kloppen.
      const k = klanten(staat.punten);
      if (!staat.filter.klant && k.length === 1) staat.filter.klant = k[0];
    } catch (err) {
      if (!staat.punten) { root.innerHTML = `<div class="p-pagina"><div class="admin-error">${e(err.message)}</div></div>`; return; }
      staat.melding = err.message;
    }
    teken();
  };
})();
