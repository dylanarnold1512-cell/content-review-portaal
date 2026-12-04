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

  // Observaties en vragen van de agent voor de gekozen klant. Zonder gekozen klant: allemaal.
  function notitiesVoor(notities, klant) {
    return (notities || []).filter((n) => (!klant || n.klant === klant) && String(n.tekst || '').trim());
  }

  const model = { filterPunten, telTegels, klanten, notitiesVoor };
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const e = (t) => escapeHtmlAdmin(String(t === undefined || t === null ? '' : t));
  const STATUS_LABEL = { open: 'Open', gedaan: 'Gedaan', afgewezen: 'Afgewezen', verlopen: 'Verlopen' };
  const RAIL = { Hoog: 'gaa-rail-hoog', Middel: 'gaa-rail-middel', Laag: 'gaa-rail-laag' };
  const staat = { punten: null, notities: [], notitiesOpen: false, filter: { klant: '', status: 'open', prioriteit: '', soort: '', zoek: '' }, melding: '', open: {} };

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

  function notitiesHtml() {
    const lijst = notitiesVoor(staat.notities, staat.filter.klant);
    if (!lijst.length) return '';
    const blok = (n) => `<div class="gaa-notitie"><div class="gaa-detail-kop">${n.soort === 'vragen' ? 'Vragen van de agent' : 'Observaties van de agent'}${staat.filter.klant ? '' : ` (${e(n.klant)})`}</div><p class="gaa-cijfers">${e(n.tekst)}</p><div class="gaa-detail-voet"><span>Bijgewerkt ${e(datum(n.bijgewerkt))}</span></div></div>`;
    return `<div class="gaa-notities">
      <button type="button" class="gaa-knop" data-notities="1" aria-expanded="${staat.notitiesOpen ? 'true' : 'false'}">${staat.notitiesOpen ? 'Verberg' : 'Toon'} observaties en vragen van de agent</button>
      ${staat.notitiesOpen ? lijst.map(blok).join('') : ''}
    </div>`;
  }

  function teken() {
    const root = document.getElementById('viewGoogleadsagent');
    const gefilterd = filterPunten(staat.punten, staat.filter);
    root.innerHTML = `<div class="p-pagina gaa-pagina">
      <div class="p-ov-kop"><div><h1>Google Ads agent</h1><p>Actiepunten uit de cijfers van het account. Klik op de i voor de onderbouwing. Een afgewezen punt komt niet terug zonder nieuw bewijs.</p></div></div>
      ${staat.melding ? `<div class="admin-error">${e(staat.melding)}</div>` : ''}
      ${tegelsHtml()}
      ${notitiesHtml()}
      ${filterHtml()}
      <p class="gaa-aantal">${gefilterd.length} ${gefilterd.length === 1 ? 'punt' : 'punten'} getoond</p>
      ${gefilterd.length ? gefilterd.map(puntHtml).join('') : '<p class="gaa-leeg">Geen punten met deze filters.</p>'}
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
      staat.notities = data.notities || [];
      staat.melding = '';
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
