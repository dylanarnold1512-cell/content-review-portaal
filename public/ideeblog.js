// Bloggenerator-tabblad: de klant schrijft zelf een extra blog. Alle regels worden op de server gecontroleerd,
// dit script toont alleen de agenda, de meldingen en verstuurt het idee.
(function () {
  let clientId = '';
  let dagen = [];
  const MIN_WOORDEN = 20;
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const DAGEN = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];

  async function api(pad, opties) {
    const res = await fetch('/api/' + clientId + pad, opties);
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.blokkades) throw new Error(data.error || 'Er ging iets mis.');
    return data;
  }
  function post(pad, body) {
    return api(pad, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  function datumNl(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? Number(m[3]) + ' ' + MAANDEN[Number(m[2]) - 1] + ' ' + m[1] : '';
  }
  function telWoorden(t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; }
  function invoer() {
    return { titel: el('ibTitel').value.trim(), feiten: el('ibFeiten').value.trim(), hoofdkeyword: el('ibZoekwoord').value.trim(), gewenstDatum: el('ibDatum').value };
  }

  function tekenAgenda() {
    const wrap = el('ibAgenda');
    if (!dagen.length) { wrap.innerHTML = ''; return; }
    const gekozen = el('ibDatum').value;
    const eerste = new Date(dagen[0].datum + 'T12:00:00Z');
    const lead = (eerste.getUTCDay() + 6) % 7;
    let html = DAGEN.map((d) => '<span class="ib-kop">' + d + '</span>').join('');
    html += '<span></span>'.repeat(lead);
    let maand = -1;
    dagen.forEach((d) => {
      const dt = new Date(d.datum + 'T12:00:00Z');
      const dagNr = dt.getUTCDate();
      const label = dagNr === 1 || maand === -1 ? '<span class="ib-maand">' + MAANDEN[dt.getUTCMonth()] + '</span>' : '';
      maand = dt.getUTCMonth();
      const cls = 'ib-dag ' + (d.vrij ? 'ib-vrij' : 'ib-bezet') + (d.datum === gekozen ? ' ib-gekozen' : '');
      html += label + '<button type="button" class="' + cls + '" data-datum="' + d.datum + '"' + (d.vrij ? '' : ' disabled') + ' title="' + esc(redenTekst(d)) + '">' + dagNr + '</button>';
    });
    wrap.innerHTML = html;
    wrap.querySelectorAll('button.ib-vrij').forEach((b) => b.addEventListener('click', () => kies(b.dataset.datum)));
  }
  function redenTekst(d) {
    if (d.vrij) return 'Vrij';
    return { te_vroeg: 'Te vroeg, de blog moet eerst geschreven worden', zelfde_dag: 'Er staat al een blog', te_dichtbij: 'Te dicht bij een andere blog', week_vol: 'Deze week zit vol' }[d.reden] || 'Niet beschikbaar';
  }
  function kies(datum) {
    el('ibDatum').value = datum;
    el('ibGekozen').textContent = 'Gekozen: ' + datumNl(datum);
    tekenAgenda();
    zetKnop(false);
  }
  function zetKnop(aan) { el('ibVerstuur').disabled = !aan; }

  function toonMeldingen(uitkomst) {
    const box = el('ibMeldingen');
    const delen = [];
    (uitkomst.blokkades || []).forEach((b) => delen.push('<p class="ib-fout">' + esc(b.melding) + '</p>'));
    (uitkomst.waarschuwingen || []).forEach((w) => delen.push('<p class="ib-let-op">' + esc(w.melding) + '</p>'));
    if (uitkomst.ok && !(uitkomst.waarschuwingen || []).length) delen.push('<p class="ib-goed">Dit kan. Klik op Schrijf mijn blog.</p>');
    box.innerHTML = delen.join('');
  }

  async function controleer() {
    const knop = el('ibControleer');
    knop.disabled = true;
    try {
      const uitkomst = await post('/ideeblog/controle', invoer());
      toonMeldingen(uitkomst);
      zetKnop(Boolean(uitkomst.ok));
      return uitkomst;
    } catch (err) {
      el('ibMeldingen').innerHTML = '<p class="ib-fout">' + esc(err.message) + '</p>';
      return null;
    } finally { knop.disabled = false; }
  }

  async function verstuur() {
    const knop = el('ibVerstuur');
    knop.disabled = true;
    knop.textContent = 'Bezig...';
    try {
      const uitkomst = await post('/ideeblog', invoer());
      if (!uitkomst.ok) { toonMeldingen(uitkomst); knop.textContent = 'Schrijf mijn blog'; return; }
      const klaar = el('ibKlaar');
      klaar.classList.remove('hidden');
      klaar.textContent = 'Gelukt. Wij schrijven je blog op ' + datumNl(uitkomst.datum) + '. Je krijgt een mail zodra hij klaar staat voor je controle. Je ziet hem dan bij Blogs.';
      ['ibTitel', 'ibFeiten', 'ibZoekwoord', 'ibDatum'].forEach((id) => { el(id).value = ''; });
      el('ibMeldingen').innerHTML = '';
      el('ibGekozen').textContent = '';
      knop.textContent = 'Schrijf mijn blog';
      await laad();
    } catch (err) {
      el('ibMeldingen').innerHTML = '<p class="ib-fout">' + esc(err.message) + '</p>';
      knop.textContent = 'Schrijf mijn blog';
      knop.disabled = false;
    }
  }

  async function laad() {
    try {
      const data = await api('/ideeblog/dagen');
      dagen = data.dagen || [];
      const i = data.instellingen || {};
      el('ibTegoed').textContent = 'Je kunt ' + (i.ideeenPerWeek || 1) + ' eigen blog per week laten schrijven.';
      tekenAgenda();
    } catch (err) {
      el('ibAgenda').innerHTML = '<p class="ib-fout">' + esc(err.message) + '</p>';
    }
  }

  function koppel() {
    if (el('ibControleer').dataset.gekoppeld) return;
    el('ibControleer').dataset.gekoppeld = '1';
    el('ibControleer').addEventListener('click', controleer);
    el('ibVerstuur').addEventListener('click', verstuur);
    el('ibFeiten').addEventListener('input', () => {
      const n = telWoorden(el('ibFeiten').value);
      el('ibWoorden').textContent = n < MIN_WOORDEN ? n + ' woorden. Geef minstens ' + MIN_WOORDEN + ' woorden aan feiten, anders kunnen wij er geen goede blog van maken.' : n + ' woorden. Goed.';
      zetKnop(false);
    });
    ['ibTitel', 'ibZoekwoord'].forEach((id) => el(id).addEventListener('input', () => zetKnop(false)));
  }

  window.loadIdeeblog = function (id) {
    clientId = id;
    koppel();
    laad();
  };
})();
