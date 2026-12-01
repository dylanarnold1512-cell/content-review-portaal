// Paid Ads > Rapportages in een keer: alle klanten van een organisatie met hun handmatige cijfers in een scherm,
// daarna een start voor allemaal. Het gewone scherm (rapport-start.js) blijft ongewijzigd.
// Gebruikt adminApi en escapeHtmlAdmin uit admin.js.
(function () {
  const e = (t) => escapeHtmlAdmin(String(t === undefined || t === null ? '' : t));
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const STATUS = { wacht: ['Wacht', 'p-pil-neutraal'], bezig: ['Bezig', 'p-pil-let-op'], gestart: ['Gestart', 'p-pil-goed'], fout: ['Fout', 'p-pil-fout'] };
  const staat = { config: null, meldingen: [], org: '', maand: 0, jaar: 0, rijen: {}, open: {}, job: null, timer: null, bezig: false, melding: null };

  const sleutel = () => `rapportBulk:${staat.org}:${staat.jaar}-${staat.maand}`;

  function bewaar() {
    try { window.localStorage.setItem(sleutel(), JSON.stringify(staat.rijen)); } catch (err) { /* opslaan lukt niet, dan blijft het in het geheugen */ }
  }
  function laad() {
    staat.rijen = {};
    try { const t = window.localStorage.getItem(sleutel()); if (t) staat.rijen = JSON.parse(t) || {}; } catch (err) { staat.rijen = {}; }
    const org = huidigeOrg();
    org.klanten.forEach((k) => { if (!staat.rijen[k]) staat.rijen[k] = { mee: true, velden: {} }; });
    // Veld hernoemd in het n8n formulier: al ingevulde cijfers verhuizen mee naar de nieuwe naam.
    org.velden.forEach((v) => (v.eerder || []).forEach((oud) => {
      Object.values(staat.rijen).forEach((r) => {
        if (r && r.velden && r.velden[oud] !== undefined) {
          if (String(r.velden[v.label] || '').trim() === '') r.velden[v.label] = r.velden[oud];
          delete r.velden[oud];
        }
      });
    }));
    bewaar();
  }

  function vorigeMaand() {
    const d = new Date();
    const v = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    return { maand: v.getMonth() + 1, jaar: v.getFullYear() };
  }
  function huidigeOrg() { return staat.config.find((o) => o.id === staat.org) || staat.config[0]; }
  const veldenVan = (org, klant) => org.velden.filter((v) => !v.klanten || v.klanten.includes(klant));
  const aantalIngevuld = (klant) => Object.values((staat.rijen[klant] || {}).velden || {}).filter((w) => String(w).trim() !== '').length;
  const lopend = () => Boolean(staat.job && staat.job.status === 'bezig');

  function rijHtml(org, klant) {
    const r = staat.rijen[klant];
    const velden = veldenVan(org, klant);
    const ingevuld = aantalIngevuld(klant);
    const item = staat.job && staat.job.organisatie === org.id ? staat.job.items.find((x) => x.klant === klant) : null;
    const st = item ? (STATUS[item.status] || STATUS.wacht) : null;
    const groepen = [];
    velden.forEach((v) => { let g = groepen.find((x) => x.naam === v.groep); if (!g) { g = { naam: v.groep, velden: [] }; groepen.push(g); } g.velden.push(v); });
    return `<div class="rb-rij${r.mee ? '' : ' rb-uit'}" data-klant="${e(klant)}">
      <div class="rb-kop">
        <label class="rb-mee"><input type="checkbox" data-mee="${e(klant)}"${r.mee ? ' checked' : ''}${lopend() ? ' disabled' : ''}> <strong>${e(klant)}</strong></label>
        <span class="rb-info">${velden.length ? (ingevuld ? `${ingevuld} ${ingevuld === 1 ? 'veld' : 'velden'} ingevuld` : 'alles automatisch') : 'alles automatisch'}</span>
        ${st ? `<span class="p-pil ${st[1]}">${e(st[0])}</span>` : ''}
        ${velden.length ? `<button type="button" class="rb-open" data-open="${e(klant)}">${staat.open[klant] ? 'Sluiten' : 'Cijfers invullen'}</button>` : ''}
      </div>
      ${item && item.fout ? `<p class="rs-fout">${e(item.fout)}</p>` : ''}
      ${staat.open[klant] && velden.length ? groepen.map((g) => `<div class="rs-groep"><h4>${e(g.naam)}</h4><div class="rs-velden">${g.velden.map((v) => `<label class="rs-veld"><span>${e(v.label)}</span><input type="text" inputmode="decimal" data-klant="${e(klant)}" data-label="${e(v.label)}" value="${e(r.velden[v.label] || '')}"${lopend() ? ' disabled' : ''}></label>`).join('')}</div></div>`).join('') : ''}
    </div>`;
  }

  function voortgangHtml() {
    const j = staat.job;
    if (!j) return '';
    const klaar = j.items.filter((x) => x.status === 'gestart' || x.status === 'fout').length;
    let tekst;
    if (j.status === 'fout') tekst = j.fout;
    else if (j.fase === 'render' && j.status === 'bezig') tekst = 'Render wordt wakker gemaakt. Dit kan tot twee minuten duren. Daarna start het portaal de klanten.';
    else if (j.status === 'bezig') tekst = `${klaar} van ${j.items.length} klanten gestart. Tussen klanten zit een pauze, zodat de Word bestanden niet allemaal tegelijk worden gemaakt.`;
    else if (j.status === 'klaar') tekst = `Alle ${j.items.length} klanten zijn gestart. De rapporten komen in Drive zodra n8n klaar is, meestal binnen een paar minuten per klant.`;
    else tekst = `${klaar} van ${j.items.length} klanten verwerkt, maar niet alles lukte. Zie de fouten hieronder. De rest is wel gestart.`;
    return `<p class="${j.status === 'fout' || j.status === 'klaar met fouten' ? 'rs-fout' : 'rs-ok'}" role="status">${e(tekst)}</p>`;
  }

  function teken() {
    const root = document.getElementById('viewRapportbulk');
    const org = huidigeOrg();
    const jaren = [];
    const nu = new Date().getFullYear();
    for (let j = nu; j >= nu - 2; j--) jaren.push(j);
    const mee = org.klanten.filter((k) => staat.rijen[k] && staat.rijen[k].mee).length;
    root.innerHTML = `<div class="p-pagina">
      <div class="p-ov-kop"><div><h1>Rapportages in een keer</h1><p>Vul de cijfers voor alle klanten in een scherm in en start ze samen. Leeg betekent automatisch uit de API. Vink een klant uit als je nog op cijfers wacht.</p></div></div>
      <div class="rs-tabs" role="tablist">${staat.config.map((o) => `<button type="button" role="tab" class="rs-tab${o.id === org.id ? ' actief' : ''}" data-org="${e(o.id)}" aria-selected="${o.id === org.id}"${lopend() ? ' disabled' : ''}>${e(o.naam)}</button>`).join('')}</div>
      <div class="rs-kaart rb-kaart">
        <div class="rs-rij">
          <label class="rs-veld"><span>Organisatie</span><input type="text" value="${e(org.naam)}" disabled></label>
          <label class="rs-veld"><span>Maand</span><select id="rbMaand"${lopend() ? ' disabled' : ''}>${MAANDEN.map((m, i) => `<option value="${i + 1}"${i + 1 === staat.maand ? ' selected' : ''}>${e(m)}</option>`).join('')}</select></label>
          <label class="rs-veld"><span>Jaar</span><select id="rbJaar"${lopend() ? ' disabled' : ''}>${jaren.map((j) => `<option value="${j}"${j === staat.jaar ? ' selected' : ''}>${j}</option>`).join('')}</select></label>
        </div>
        ${staat.meldingen.filter((t) => t.startsWith(org.naam + ':')).map((t) => `<p class="rs-fout" role="alert">${e(t)}</p>`).join('')}
        <p class="rs-hint">Ingevulde cijfers blijven bewaard in deze browser, per organisatie en maand. Er wordt pas iets gestart als je op de knop drukt.</p>
        <div class="rb-lijst">${org.klanten.map((k) => rijHtml(org, k)).join('')}</div>
        <div class="rs-acties">
          <button type="button" id="rbStart" class="primary"${staat.bezig || lopend() || !mee ? ' disabled' : ''}>${lopend() ? 'Bezig met starten' : `Start ${mee} ${mee === 1 ? 'klant' : 'klanten'}`}</button>
          <button type="button" id="rbAlles"${lopend() ? ' disabled' : ''}>Alles aan of uit</button>
        </div>
        ${staat.melding ? `<p class="${staat.melding.fout ? 'rs-fout' : 'rs-ok'}" role="status">${e(staat.melding.tekst)}</p>` : ''}
        ${voortgangHtml()}
      </div>
    </div>`;
    bind(root);
  }

  function bind(root) {
    root.querySelectorAll('[data-org]').forEach((b) => b.addEventListener('click', () => { staat.org = b.dataset.org; staat.job = null; staat.melding = null; staat.open = {}; laad(); teken(); }));
    const m = root.querySelector('#rbMaand');
    if (m) m.addEventListener('change', () => { staat.maand = Number(m.value); staat.job = null; staat.open = {}; laad(); teken(); });
    const j = root.querySelector('#rbJaar');
    if (j) j.addEventListener('change', () => { staat.jaar = Number(j.value); staat.job = null; staat.open = {}; laad(); teken(); });
    root.querySelectorAll('[data-mee]').forEach((c) => c.addEventListener('change', () => { staat.rijen[c.dataset.mee].mee = c.checked; bewaar(); teken(); }));
    root.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { staat.open[b.dataset.open] = !staat.open[b.dataset.open]; teken(); }));
    root.querySelectorAll('input[data-label]').forEach((i) => i.addEventListener('input', () => {
      staat.rijen[i.dataset.klant].velden[i.dataset.label] = i.value;
      bewaar();
      const rij = root.querySelector(`.rb-rij[data-klant="${CSS.escape(i.dataset.klant)}"] .rb-info`);
      if (rij) { const n = aantalIngevuld(i.dataset.klant); rij.textContent = n ? `${n} ${n === 1 ? 'veld' : 'velden'} ingevuld` : 'alles automatisch'; }
    }));
    const alles = root.querySelector('#rbAlles');
    if (alles) alles.addEventListener('click', () => { const org = huidigeOrg(); const aan = !org.klanten.every((k) => staat.rijen[k].mee); org.klanten.forEach((k) => { staat.rijen[k].mee = aan; }); bewaar(); teken(); });
    const start = root.querySelector('#rbStart');
    if (start) start.addEventListener('click', () => verstuur());
  }

  async function verstuur() {
    const org = huidigeOrg();
    const gekozen = org.klanten.filter((k) => staat.rijen[k].mee);
    const metCijfers = gekozen.filter((k) => aantalIngevuld(k) > 0).length;
    const vraag = `${gekozen.length} klanten van ${org.naam} starten voor ${MAANDEN[staat.maand - 1]} ${staat.jaar}, waarvan ${metCijfers} met handmatige cijfers? Het portaal maakt eerst Render wakker en start ze daarna een voor een.`;
    if (!window.confirm(vraag)) return;
    staat.bezig = true; staat.melding = null; teken();
    try {
      const rijen = gekozen.map((k) => ({ klant: k, velden: Object.fromEntries(Object.entries(staat.rijen[k].velden).filter(([, w]) => String(w).trim() !== '')) }));
      staat.job = (await adminApi('/rapport-bulk', { method: 'POST', body: JSON.stringify({ organisatieId: org.id, maand: staat.maand, jaar: staat.jaar, rijen }) })).job;
      volg();
    } catch (err) {
      staat.melding = { fout: true, tekst: err.message };
    }
    staat.bezig = false;
    teken();
  }

  function volg() {
    clearTimeout(staat.timer);
    staat.timer = setTimeout(async () => {
      if (!staat.job) return;
      try {
        staat.job = (await adminApi(`/rapport-bulk/${encodeURIComponent(staat.job.id)}`)).job;
      } catch (err) {
        staat.melding = { fout: true, tekst: err.message };
        staat.job = null;
        teken();
        return;
      }
      const root = document.getElementById('viewRapportbulk');
      if (root && !root.classList.contains('hidden')) teken();
      if (staat.job && staat.job.status === 'bezig') volg();
    }, 3000);
  }

  window.renderRapportBulk = async function () {
    const root = document.getElementById('viewRapportbulk');
    if (!staat.config) {
      root.innerHTML = '<div class="p-pagina"><p class="rs-hint">Laden</p></div>';
      try {
        const c = await adminApi('/rapport-bulk/config');
        staat.config = c.organisaties;
        staat.meldingen = c.meldingen || [];
      } catch (err) {
        root.innerHTML = `<div class="p-pagina"><p class="rs-fout">${e(err.message)}</p></div>`;
        return;
      }
      const m = vorigeMaand();
      staat.org = staat.config[0].id; staat.maand = m.maand; staat.jaar = m.jaar;
      laad();
      try {
        const actief = (await adminApi('/rapport-bulk/actief')).job;
        if (actief) { staat.job = actief; staat.org = actief.organisatie; staat.maand = actief.maand; staat.jaar = actief.jaar; laad(); volg(); }
      } catch (err) { /* geen lopende start */ }
    }
    teken();
  };
})();
