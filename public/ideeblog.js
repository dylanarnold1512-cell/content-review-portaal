// Bloggenerator-tabblad: de klant schrijft zelf een extra blog, in vijf stappen. Alle regels worden op de server
// gecontroleerd, dit script toont de stappen, de agenda en de meldingen en verstuurt het idee.
(function () {
  let clientId = '';
  let dagen = [];
  let instellingen = {};
  let voorbeelden = null; // per klant, van de server
  let tegoed = null; // { perWeek, gebruikt, over, magNu, reden, openTitel, volgendeWeek } van de server
  let laadFout = '';
  let controle = null; // uitkomst van de servercontrole bij stap 5, null = bezig of nog niet gedaan
  let bezig = false;
  const MIN_WOORDEN = 20;
  const MIN_TITEL = 5;
  const GOED_WOORDEN = 60; // hieronder wordt de blog kort, daarboven is er genoeg om echt iets mee te schrijven
  // Vragen in stap 2. De antwoorden worden met hun vraag samengevoegd tot een feitentekst voor de schrijver.
  const VRAGEN = [
    ['wat', 'Wat gebeurt er?', 'Wat is het, in je eigen woorden.', '', 3, true],
    ['wanneer', 'Wanneer is het?', 'Data en tijden. Ook tot wanneer het kan.', '', 2, true],
    ['waar', 'Waar is het?', 'Adres of plek. Is het bij jullie, schrijf dat dan kort op.', '', 2, false],
    ['prijs', 'Wat kost het?', 'Prijzen of een indicatie. Is het gratis, zeg dat dan.', '', 2, false],
    ['voor', 'Voor wie is het?', 'Wie mag of moet komen.', '', 2, false],
    ['bijzonder', 'Wat maakt het bijzonder?', 'Waarom komt iemand juist bij jullie?', '', 2, false],
    ['extra', 'Nog iets wat erin moet?', 'Een detail, een actie, iets wat klanten vaak vragen.', '', 2, false]
  ];  const NAMEN = ['Onderwerp', 'Feiten', 'Zoekwoord', 'Datum', 'Controle'];
  const leegIdee = () => ({ stap: 1, titel: '', feiten: '', velden: {}, zoekwoord: '', datum: '', klaar: false, klaarDatum: '' });
  const st = leegIdee();
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const DAGKOP = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
  const DAGNAMEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
  const TIPS = [
    ['Hou het concreet', 'Een titel met een plaats, een product of een moment werkt het best. Denk aan een vraag die klanten vaak stellen, een nieuwe dienst of een actie.'],
    ['Jouw feiten leiden', 'Alles wat je hier opschrijft komt in de blog. Wij verzinnen niets bij. Hoe meer details, hoe sterker en eigener de tekst.'],
    ['Overslaan mag', 'Denk aan wat een klant in Google zou typen. Twijfel je, laat het leeg. Wij kiezen dan een zoekwoord met zoekvolume.'],
    ['Waarom niet elke dag?', 'Blogs krijgen ruimte tussen elkaar, zodat ze elkaar niet verdringen in Google. Groene dagen zijn dagen waarop dat past.'],
    ['Nog aanpassen kan nu', 'Na het versturen schrijven wij de blog op de gekozen dag. Wil je daarna iets wijzigen, dan doe je dat tijdens de controle.']
  ];

  async function api(pad, opties) {
    const res = await fetch('/api/' + clientId + pad, opties);
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.blokkades) throw new Error(data.error || 'Er ging iets mis.');
    return data;
  }
  function post(pad, body) {
    return api(pad, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  function datumDelen(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return null;
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
    return { jaar: Number(m[1]), maand: Number(m[2]) - 1, dag: Number(m[3]), weekdag: dt.getUTCDay() };
  }
  function datumLang(iso) {
    const d = datumDelen(iso);
    return d ? DAGNAMEN[d.weekdag] + ' ' + d.dag + ' ' + MAANDEN[d.maand] : '';
  }
  function telWoorden(t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; }
  function aantalFeiten() { return Object.values(st.velden || {}).reduce((som, w) => som + telWoorden(w), 0); }
  function vraagTitel(v) { return (voorbeelden && voorbeelden.vraagTitels && voorbeelden.vraagTitels[v[0]]) || v[1]; }
  function vraagUitleg(v) { return (voorbeelden && voorbeelden.vraagUitleg && voorbeelden.vraagUitleg[v[0]]) || v[2]; }
  function vraagVoorbeeld(v) { return (voorbeelden && voorbeelden.vragen && voorbeelden.vragen[v[0]]) || ''; }
  function samenstel() {
    return VRAGEN.map((v) => ({ v, w: String((st.velden || {})[v[0]] || '').trim() })).filter((x) => x.w).map((x) => vraagTitel(x.v).replace(/\?$/, '') + ': ' + x.w).join('\n');
  }
  function invoer() {
    return { titel: st.titel.trim(), feiten: st.feiten.trim(), hoofdkeyword: st.zoekwoord.trim(), gewenstDatum: st.datum };
  }
  function magVerder() {
    if (st.stap === 1) return st.titel.trim().length >= MIN_TITEL;
    if (st.stap === 2) return Boolean(String((st.velden || {}).wat || '').trim() && String((st.velden || {}).wanneer || '').trim()) && aantalFeiten() >= MIN_WOORDEN;
    if (st.stap === 4) return Boolean(st.datum);
    return true;
  }
  function tegoedTekst() {
    const per = (tegoed && tegoed.perWeek) || instellingen.ideeenPerWeek || 1;
    const basis = 'Je kunt ' + per + ' eigen blog' + (per === 1 ? '' : 's') + ' per week laten schrijven.';
    if (!tegoed) return basis;
    if (tegoed.reden === 'nog_open') return 'Je hebt nog een blog die op jouw beoordeling wacht. Daarna kun je weer een nieuwe aanvragen.';
    if (tegoed.over === 0) return 'Deze week is je tegoed op. Vanaf ' + datumLang(tegoed.volgendeWeek) + ' kan weer een nieuwe.';
    return basis + ' Deze week kun je er nog ' + tegoed.over + ' laten schrijven.';
  }
  function tegoedChip() {
    if (!tegoed) return '';
    const tekst = tegoed.reden === 'nog_open' ? 'Eerst je open blog beoordelen' : tegoed.over === 0 ? 'Tegoed deze week is op' : 'Nog ' + tegoed.over + (tegoed.over === 1 ? ' blog' : ' blogs') + ' deze week';
    return '<span class="p-ov-chip"><i class="p-ov-punt"' + (tegoed.magNu ? '' : ' style="background:var(--p-let-op, #c98a00)"') + '></i>' + esc(tekst) + '</span>';
  }
  // Staat het tegoed op nul, dan zegt dit het meteen en niet pas na het invullen van het hele formulier.
  function tekenGeblokkeerd() {
    if (!tegoed || tegoed.magNu) return '';
    const titel = tegoed.reden === 'nog_open' ? 'Eerst je open blog beoordelen' : 'Je tegoed voor deze week is op';
    const tekst = tegoed.reden === 'nog_open'
      ? 'Er wacht nog een eigen blog op jouw beoordeling' + (tegoed.openTitel ? ': "' + tegoed.openTitel + '"' : '') + '. Keur die eerst goed of geef feedback bij Blogs. Daarna kun je een nieuwe aanvragen.'
      : 'Je kunt ' + tegoed.perWeek + ' eigen blog' + (tegoed.perWeek === 1 ? '' : 's') + ' per week laten schrijven. Vanaf ' + datumLang(tegoed.volgendeWeek) + ' kun je weer een nieuwe aanvragen.';
    return '<section class="ib-klaar-kaart"><div><h2>' + esc(titel) + '</h2><p>' + esc(tekst) + '</p></div>' +
      '<div class="ib-acties" style="justify-content:flex-start"><button type="button" class="ib-hoofd" id="ibNaarBlogs">Naar Blogs</button></div></section>';
  }

  function tekenStappen() {
    const items = NAMEN.map((naam, i) => {
      const nr = i + 1;
      const klaar = nr < st.stap;
      const actief = nr === st.stap;
      const cls = 'ib-stap-knop' + (klaar ? ' klaar' : '') + (actief ? ' actief' : '');
      return '<li><button type="button" class="' + cls + '" data-ga="' + nr + '"' + (klaar ? '' : ' tabindex="-1"') + ' aria-label="Stap ' + nr + ', ' + naam + '"' + (actief ? ' aria-current="step"' : '') + '><span class="ib-cirkel">' + (klaar ? '✓' : nr) + '</span><span>' + naam + '</span></button>' + (nr < 5 ? '<span class="ib-streep"></span>' : '') + '</li>';
    }).join('');
    return '<ol class="ib-stappen">' + items + '</ol>';
  }

  function vandaagDatum() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }); }
  function agendaUitleg() {
    const v = vandaagDatum();
    const dv = dagen.find((d) => d.datum === v);
    let t = '<p class="ib-uitleg ib-agenda-uitleg">Grijze dagen zijn niet beschikbaar. Er staat dan al een blog, of er zit te weinig ruimte tussen twee blogs. We verspreiden je blogs bewust, want dat werkt beter in Google.</p>';
    if (dv && !dv.vrij) t += '<p class="ib-uitleg ib-agenda-uitleg">Vandaag kan niet: ' + esc(redenTekst(dv).toLowerCase()) + '.</p>';
    return t;
  }
  function redenTekst(d) {
    if (d.vrij) return 'Vrij';
    return { te_vroeg: 'Te vroeg, de blog moet eerst geschreven worden', zelfde_dag: 'Er staat al een blog', te_dichtbij: 'Te dicht bij een andere blog', week_vol: 'Deze week zit vol' }[d.reden] || 'Niet beschikbaar';
  }
  function tekenAgenda() {
    if (laadFout) return '<p class="ib-melding fout">' + esc(laadFout) + '</p>';
    if (!dagen.length) return '<p class="ib-melding neutraal">De agenda wordt geladen.</p>';
    const perMaand = [];
    dagen.forEach((d) => {
      const dl = datumDelen(d.datum);
      if (!dl) return;
      const sleutel = dl.jaar + '-' + dl.maand;
      let groep = perMaand[perMaand.length - 1];
      if (!groep || groep.sleutel !== sleutel) { groep = { sleutel, jaar: dl.jaar, maand: dl.maand, eerste: dl.weekdag, dagen: [] }; perMaand.push(groep); }
      groep.dagen.push({ d, dl });
    });
    return perMaand.map((g) => {
      const lead = (g.eerste + 6) % 7;
      let html = '<div class="ib-maandnaam">' + MAANDEN[g.maand] + ' ' + g.jaar + '</div><div class="ib-agenda">';
      html += DAGKOP.map((k) => '<span class="ib-kop">' + k + '</span>').join('');
      html += '<span class="ib-leeg"></span>'.repeat(lead);
      g.dagen.forEach(({ d, dl }) => {
        const gekozen = d.datum === st.datum;
        const cls = 'ib-dag ' + (d.vrij ? 'ib-vrij' : 'ib-bezet') + (gekozen ? ' ib-gekozen' : '');
        const aria = DAGNAMEN[dl.weekdag] + ' ' + dl.dag + ' ' + MAANDEN[dl.maand] + (d.vrij ? '' : ', ' + redenTekst(d).toLowerCase());
        html += '<button type="button" class="' + cls + '" data-datum="' + esc(d.datum) + '"' + (d.vrij ? '' : ' disabled') + ' aria-label="' + esc(aria) + '" aria-pressed="' + gekozen + '" title="' + esc(redenTekst(d)) + '">' + dl.dag + '</button>';
      });
      return html + '</div>';
    }).join('');
  }

  function tekenControle() {
    if (!controle) return '<div class="ib-melding neutraal"><p>Even controleren of dit kan.</p></div>';
    const fouten = (controle.blokkades || []).map((b) => '<p>' + esc(b.melding) + '</p>');
    if (fouten.length) return '<div class="ib-melding fout">' + fouten.join('') + '</div>';
    const wl = (controle.waarschuwingen || []).map((w) => '<p>' + esc(w.melding) + '</p>');
    if (wl.length) return '<div class="ib-melding let-op">' + wl.join('') + '</div>';
    return '<div class="ib-melding goed"><p>We hebben je idee gecontroleerd. Dit kan.</p></div>';
  }

  function stapInhoud() {
    if (st.stap === 1) {
      return '<div class="ib-stapnr">Stap 1 van 5</div><h2>Waar gaat de blog over?</h2>' +
        '<label class="ib-uitleg" for="ibTitel">Een korte titel of onderwerp is genoeg.</label>' +
        '<input id="ibTitel" type="text" class="ib-veld" maxlength="200" value="' + esc(st.titel) + '" placeholder="' + esc((voorbeelden && voorbeelden.titel) || '') + '">';
    }
    if (st.stap === 2) {
      const velden = VRAGEN.map((v) => '<div class="ib-vraag"><label class="ib-vraag-label" for="ibF_' + v[0] + '">' + esc(vraagTitel(v)) + (v[5] ? '' : ' <span class="ib-opt">optioneel</span>') + '</label>' +
        '<span class="ib-uitleg">' + esc(vraagUitleg(v)) + '</span>' +
        '<textarea id="ibF_' + v[0] + '" data-veld="' + v[0] + '" class="ib-veld ib-veld-kort" rows="' + v[4] + '" maxlength="1500" placeholder="' + esc(vraagVoorbeeld(v)) + '">' + esc((st.velden || {})[v[0]] || '') + '</textarea></div>').join('');
      return '<div class="ib-stapnr">Stap 2 van 5</div><h2>Wat moet erin staan?</h2>' +
        '<p class="ib-uitleg">Wij schrijven alleen wat jij hier opschrijft en verzinnen niets bij. Hoe meer je invult, hoe sterker de blog wordt. Alleen de eerste twee vragen zijn verplicht.</p>' +
        velden + '<div><div class="ib-balk"><div id="ibBalk"></div></div><div class="ib-teller" id="ibTeller"></div></div>';
    }
    if (st.stap === 3) {
      return '<div class="ib-stapnr">Stap 3 van 5, optioneel</div><h2>Waar zouden mensen op zoeken?</h2>' +
        '<label class="ib-uitleg" for="ibZoekwoord">Dit helpt de blog gevonden te worden in Google. Weet je het niet? Laat het leeg, dan kiezen wij.</label>' +
        '<input id="ibZoekwoord" type="text" class="ib-veld" maxlength="100" value="' + esc(st.zoekwoord) + '" placeholder="' + esc((voorbeelden && voorbeelden.zoekwoord) || '') + '">';
    }
    if (st.stap === 4) {
      return '<div class="ib-stapnr">Stap 4 van 5</div><h2>Op welke dag schrijven wij de blog?</h2>' +
        '<p class="ib-uitleg">Kies een groene dag. Kies je vandaag, dan schrijven we hem meteen. Kies je een andere dag, dan schrijven we hem die ochtend. Daarna krijg je een mail om hem te controleren. Keur je hem goed, dan gaat hij de volgende ochtend om 11.00 uur live.</p>' +
        tekenAgenda() + agendaUitleg() +
        '<div class="ib-legenda"><span><i class="l-vrij"></i>Vrij</span><span><i class="l-bezet"></i>Niet beschikbaar</span><span><i class="l-gekozen"></i>Jouw keuze</span></div>';
    }
    const n = aantalFeiten();
    const kort = st.feiten.length > 140 ? st.feiten.slice(0, 140) + '...' : st.feiten;
    const rij = (label, waarde, naar) => '<div class="ib-ov-rij"><div><div class="ib-ov-label">' + label + '</div><div class="ib-ov-waarde">' + esc(waarde) + '</div></div><button type="button" class="ib-aanpas" data-ga="' + naar + '">Aanpassen</button></div>';
    return '<div class="ib-stapnr">Stap 5 van 5</div><h2>Klopt dit allemaal?</h2>' +
      '<div class="ib-overzicht">' + rij('Onderwerp', st.titel, 1) + rij('Jouw feiten, ' + n + ' woorden', kort, 2) + rij('Zoekwoord', st.zoekwoord.trim() || 'Geen, wij kiezen', 3) + rij('Wij schrijven op', datumLang(st.datum), 4) + '</div>' +
      tekenControle();
  }

  function tekenWizard() {
    const tip = TIPS[st.stap - 1];
    const laatste = st.stap === 5;
    const volgendeTekst = st.stap === 3 && !st.zoekwoord.trim() ? 'Overslaan' : 'Volgende';
    const knop = laatste
      ? '<button type="button" class="ib-hoofd" id="ibVerstuur"' + (controle && controle.ok && !bezig ? '' : ' disabled') + '>' + (bezig ? 'Bezig...' : 'Schrijf mijn blog') + '</button>'
      : '<button type="button" class="ib-hoofd" id="ibVolgende"' + (magVerder() ? '' : ' disabled') + '>' + volgendeTekst + '</button>';
    return tekenStappen() +
      '<div class="ib-rij"><section class="ib-kaart">' + stapInhoud() +
      '<div class="ib-acties"><button type="button" class="ib-terug' + (st.stap > 1 ? '' : ' verborgen') + '" id="ibTerug">Vorige</button>' + knop + '</div></section>' +
      '<aside class="ib-zij"><div class="ib-zij-kaart"><div class="ib-zij-kop ai">Tip bij deze stap</div><div class="ib-zij-titel">' + tip[0] + '</div><div class="ib-zij-tekst">' + tip[1] + '</div></div>' +
      '<div class="ib-zij-kaart"><div class="ib-zij-kop">Jouw tegoed</div><div class="ib-zij-tekst" id="ibTegoed">' + esc(tegoedTekst()) + '</div></div></aside></div>';
  }

  function tekenKlaar() {
    const dl = datumLang(st.klaarDatum);
    const vandaag = st.klaarDatum === vandaagDatum();
    const kolom = (nr, kleur, achter, lijn) => '<div class="ib-tijd-kolom"><span class="ib-tijd-nr" style="background:' + achter + ';color:' + kleur + '">' + nr + '</span>' + (lijn ? '<span class="ib-tijd-lijn"></span>' : '') + '</div>';
    return '<section class="ib-klaar-kaart"><div class="ib-klaar-kop"><div class="ib-vink"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></div>' +
      '<div><h2>Gelukt, je idee is binnen</h2><p>' + (vandaag ? 'We schrijven je blog nu.' : 'We schrijven je blog op ' + esc(dl) + '.') + '</p></div></div>' +
      '<div><div class="ib-verder-kop">Zo gaat het verder</div>' +
      '<div class="ib-tijdlijn">' + kolom(1, 'var(--p-goed)', 'var(--p-goed-zacht)', true) + '<div class="ib-tijd-tekst"><b>Wij schrijven je blog</b><span>' + (vandaag ? 'Dat gebeurt nu, op basis van jouw feiten. Het duurt even. Daarna kun je hem direct lezen, aanpassen en goedkeuren.' : 'Op ' + esc(dl) + ', in de ochtend, op basis van jouw feiten. Daarna kun je hem direct lezen, aanpassen en goedkeuren.') + '</span></div></div>' +
      '<div class="ib-tijdlijn">' + kolom(2, 'var(--p-let-op)', 'var(--p-let-op-zacht)', true) + '<div class="ib-tijd-tekst"><b>Jij controleert en past aan</b><span>Zodra hij klaar is krijg je een mail met een knop naar je blog. Je leest hem direct in het portaal, bij Blogs. Wil je iets wijzigen? Pas de tekst aan met de knop Tekst aanpassen en kies zo nodig een andere foto uit jullie beeldbank, of upload je eigen foto met Eigen foto uploaden.</span></div></div>' +
      '<div class="ib-tijdlijn">' + kolom(3, 'var(--p-plan)', 'var(--p-plan-zacht)', false) + '<div class="ib-tijd-tekst"><b>Je keurt goed en hij gaat live</b><span>Klopt alles, keur hem dan goed. De blog staat de eerstvolgende ochtend om 11.00 uur op je website. Je vindt hem altijd terug bij Mijn ideeën.</span></div></div></div>' +
      '<div class="ib-acties" style="justify-content:flex-start"><button type="button" class="ib-hoofd" id="ibNaarBlogs">Naar Blogs</button><button type="button" class="ib-licht" id="ibOpnieuw">Nog een idee invullen</button></div>' +
      '<div class="ib-voet">Een volgende eigen blog kan weer vanaf volgende week.</div></section>';
  }

  function werkBij() {
    const k = el('ibVolgende');
    if (k) k.disabled = !magVerder();
    const t = el('ibTeller');
    if (t) {
      const n = aantalFeiten();
      t.textContent = n === 0 ? 'Begin met de eerste vraag. Je hebt minstens ' + MIN_WOORDEN + ' woorden nodig.' : n < MIN_WOORDEN ? n + ' woorden. Nog ' + (MIN_WOORDEN - n) + ' te gaan om verder te kunnen.' : n < GOED_WOORDEN ? n + ' woorden. Dat kan, maar de blog wordt dan kort. Vul gerust meer aan, bijvoorbeeld waar het is, wat het kost en wat het bijzonder maakt.' : n + ' woorden. Goed, hier kunnen we een sterke blog van maken.';
      t.classList.toggle('goed', n >= GOED_WOORDEN);
      const b = el('ibBalk');
      b.style.width = Math.min(100, Math.round((n / GOED_WOORDEN) * 100)) + '%';
      b.classList.toggle('vol', n >= GOED_WOORDEN);
    }
  }

  function koppel() {
    const root = el('ibRoot');
    root.querySelectorAll('[data-ga]').forEach((b) => b.addEventListener('click', () => { const nr = Number(b.dataset.ga); if (nr < st.stap) naarStap(nr); }));
    root.querySelectorAll('button.ib-vrij').forEach((b) => b.addEventListener('click', () => { st.datum = b.dataset.datum; teken(); }));
    const veld = (id, sleutel) => { const e = el(id); if (e) e.addEventListener('input', () => { st[sleutel] = e.value; werkBij(); }); };
    veld('ibTitel', 'titel'); veld('ibZoekwoord', 'zoekwoord');
    root.querySelectorAll('[data-veld]').forEach((e) => e.addEventListener('input', () => { st.velden[e.dataset.veld] = e.value; st.feiten = samenstel(); werkBij(); }));
    const volgende = el('ibVolgende');
    if (volgende) volgende.addEventListener('click', () => { if (magVerder()) naarStap(st.stap + 1); });
    const terug = el('ibTerug');
    if (terug) terug.addEventListener('click', () => { if (st.stap > 1) naarStap(st.stap - 1); });
    const verstuurKnop = el('ibVerstuur');
    if (verstuurKnop) verstuurKnop.addEventListener('click', verstuur);
    const naarBlogs = el('ibNaarBlogs');
    if (naarBlogs) naarBlogs.addEventListener('click', () => { const t = document.querySelector('[data-tab="blogs"]'); if (t) t.click(); });
    const opnieuw = el('ibOpnieuw');
    if (opnieuw) opnieuw.addEventListener('click', () => { Object.assign(st, leegIdee()); controle = null; teken(); laad(); });
    werkBij();
  }

  function teken(focus) {
    el('ibRoot').innerHTML = st.klaar ? tekenKlaar() : (tekenGeblokkeerd() || tekenWizard());
    lijnUit();
    koppel();
    if (focus === false || st.klaar || (tegoed && !tegoed.magNu)) return;
    const veld = el('ibTitel') || el('ibF_wat') || el('ibZoekwoord');
    if (veld) { veld.focus(); const l = veld.value.length; if (veld.setSelectionRange) veld.setSelectionRange(l, l); }
  }

  async function naarStap(nr) {
    st.stap = nr;
    controle = null;
    teken();
    if (nr === 5) {
      try { controle = await post('/ideeblog/controle', invoer()); }
      catch (err) { controle = { ok: false, blokkades: [{ melding: err.message }] }; }
      if (st.stap === 5 && !st.klaar) teken(false);
    }
  }

  async function verstuur() {
    if (bezig || !controle || !controle.ok) return;
    bezig = true;
    teken(false);
    try {
      const uitkomst = await post('/ideeblog', invoer());
      if (!uitkomst.ok) { controle = uitkomst; bezig = false; teken(false); return; }
      laadMijn();
      st.klaar = true;
      st.klaarDatum = uitkomst.datum || st.datum;
      bezig = false;
      teken();
    } catch (err) {
      controle = { ok: false, blokkades: [{ melding: err.message }] };
      bezig = false;
      teken(false);
    }
  }

  async function laad() {
    try {
      const data = await api('/ideeblog/dagen');
      dagen = data.dagen || [];
      instellingen = data.instellingen || {};
      voorbeelden = data.voorbeelden || voorbeelden;
      tegoed = data.tegoed || null;
      laadFout = '';
    } catch (err) {
      laadFout = err.message;
    }
    const chip = el('ibTegoedChip');
    if (chip) chip.innerHTML = tegoedChip();
    if (st.klaar) return;
    if (tegoed && !tegoed.magNu) teken(false);
    else if (st.stap === 4) teken(false);
    else { const t = el('ibTegoed'); if (t) t.textContent = tegoedTekst(); }
  }


  // Mijn ideeën: eigen ideeblogs. Wat nog op Gepland staat kan de klant wijzigen of intrekken.
  let mijn = [];
  let mijnFout = '';
  let bewerk = ''; // id van het idee dat nu wordt bewerkt
  let intrek = ''; // id waarvoor om bevestiging wordt gevraagd
  const STATUS_TEKST = { Gepland: 'Gepland', 'In generatie': 'Wordt geschreven', 'Ter review': 'Wacht op jouw controle', Goedgekeurd: 'Goedgekeurd', Afgewezen: 'Wordt aangepast', Gepubliceerd: 'Live', Fout: 'Gaat niet goed, wij kijken mee' };
  const MIJN_TOON = { Gepland: 'plan', 'In generatie': 'plan', 'Ter review': 'let-op', Goedgekeurd: 'goed', Afgewezen: 'fout', Gepubliceerd: 'goed', Fout: 'fout' };
  function mijnDatumBlok(iso) {
    const d = datumDelen(iso);
    if (!d) return '<div class="p-ov-datum"><b>–</b><span>&nbsp;</span></div>';
    return '<div class="p-ov-datum"><b>' + d.dag + '</b><span>' + esc(MAANDEN[d.maand].slice(0, 3)) + '</span></div>';
  }
  // Is de blog geschreven, dan gaat de klant met een knop rechtstreeks naar de blog: lezen, tekst aanpassen of goedkeuren.
  function blogLink(i) {
    const tekst = { 'Ter review': 'Lezen en aanpassen', Goedgekeurd: 'Bekijk blog', Gepubliceerd: 'Bekijk blog', Afgewezen: 'Bekijk blog' }[i.status];
    if (!tekst) return '';
    const hoofd = i.status === 'Ter review' ? ' ib-klein-hoofd' : '';
    return '<a class="ib-klein ib-klein-link' + hoofd + '" href="/' + encodeURIComponent(clientId) + '/' + encodeURIComponent(i.id) + '#blogs">' + tekst + '</a>';
  }
  function mijnRij(i) {
    const status = STATUS_TEKST[i.status] || i.status;
    const pil = '<span class="p-pil p-pil-' + (MIJN_TOON[i.status] || 'neutraal') + '">' + esc(status) + '</span>';
    const dag = i.datum ? '<span class="p-ov-tag">Schrijfdag: ' + esc(datumLang(i.datum)) + '</span>' : '';
    let acties = '';
    if (i.kanWijzigen) {
      acties = '<button type="button" class="ib-klein" data-mijn="wijzig" data-id="' + esc(i.id) + '">Wijzigen</button>' +
        '<button type="button" class="ib-klein ib-klein-gevaar" data-mijn="intrek" data-id="' + esc(i.id) + '">Intrekken</button>';
    }
    let uitklap = '';
    if (bewerk === i.id) {
      uitklap = '<div class="ib-mijn-paneel">' +
        '<label class="ib-mijn-label" for="ibMijnTitel">Waar gaat de blog over?</label>' +
        '<input type="text" class="ib-veld" id="ibMijnTitel" value="' + esc(i.titel) + '">' +
        '<label class="ib-mijn-label" for="ibMijnFeiten">Wat moet erin staan?</label>' +
        '<textarea class="ib-veld" id="ibMijnFeiten" rows="7">' + esc(i.feiten) + '</textarea>' +
        '<div id="ibMijnFout" class="ib-melding fout" hidden></div>' +
        '<div class="ib-mijn-knoppen"><button type="button" class="ib-hoofd" data-mijn="opslaan">Opslaan</button><button type="button" class="ib-licht" data-mijn="annuleer">Annuleren</button></div></div>';
    } else if (intrek === i.id) {
      uitklap = '<div class="ib-mijn-paneel ib-mijn-bevestig"><span>Zeker weten? De blog wordt dan niet geschreven.</span>' +
        '<div class="ib-mijn-knoppen"><button type="button" class="ib-klein ib-klein-gevaar" data-mijn="intrek-ja" data-id="' + esc(i.id) + '">Ja, intrekken</button><button type="button" class="ib-klein" data-mijn="intrek-nee">Nee, laten staan</button></div></div>';
    }
    return '<div class="ib-mijn-item' + (bewerk === i.id || intrek === i.id ? ' open' : '') + '" data-id="' + esc(i.id) + '">' +
      '<div class="ib-mijn-rij">' + mijnDatumBlok(i.datum) +
      '<div class="p-bl-rij-tekst"><div class="p-bl-rij-titel">' + esc(i.titel) + '</div><div class="p-ov-rij-meta">' + pil + dag + '</div></div>' +
      '<div class="ib-mijn-acties">' + blogLink(i) + acties + '</div></div>' + uitklap + '</div>';
  }
  // De titel van Mijn ideeën staat op de hoogte van de stappenbalk, de eerste kaart op de hoogte van de kaart van de wizard.
  function lijnUit() {
    const kop = document.querySelector('#ibMijn .ib-mijn-kop');
    if (!kop) return;
    const root = el('ibRoot');
    const stappen = root && root.querySelector('.ib-stappen');
    const kaart = stappen && stappen.nextElementSibling;
    if (!kaart || window.innerWidth <= 1100) { kop.style.minHeight = ''; kop.style.marginBottom = ''; return; }
    kop.style.minHeight = Math.round(kaart.getBoundingClientRect().top - root.getBoundingClientRect().top) + 'px';
    kop.style.marginBottom = '0';
    kop.style.alignItems = 'center';
  }
  function tekenMijn() {
    const doel = el('ibMijn');
    if (!doel) return;
    if (mijnFout) { doel.innerHTML = '<div class="ib-melding fout">' + esc(mijnFout) + '</div>'; return; }
    if (!mijn.length) { doel.innerHTML = ''; return; }
    doel.innerHTML = '<div class="ib-mijn-kop"><h3>Mijn ideeën</h3><span>' + mijn.length + (mijn.length === 1 ? ' idee' : ' ideeën') + '</span></div>' +
      '<div class="p-bl-lijst ib-mijn-lijst">' + mijn.map(mijnRij).join('') + '</div>';
    doel.querySelectorAll('[data-mijn]').forEach((b) => b.addEventListener('click', () => mijnActie(b.dataset.mijn, b.dataset.id)));
    lijnUit();
  }
  async function laadMijn() {
    try { mijn = (await api('/ideeblog/mijn')).ideeen || []; mijnFout = ''; } catch (err) { mijn = []; mijnFout = ''; }
    tekenMijn();
  }
  async function mijnActie(wat, id) {
    if (wat === 'wijzig') { bewerk = id; intrek = ''; tekenMijn(); return; }
    if (wat === 'annuleer') { bewerk = ''; tekenMijn(); return; }
    if (wat === 'intrek') { intrek = id; bewerk = ''; tekenMijn(); return; }
    if (wat === 'intrek-nee') { intrek = ''; tekenMijn(); return; }
    try {
      if (wat === 'intrek-ja') {
        await api('/ideeblog/' + encodeURIComponent(id), { method: 'DELETE' });
        intrek = '';
        if (st.klaar) { Object.assign(st, leegIdee()); controle = null; teken(); }
      } else if (wat === 'opslaan') {
        const rij = el('ibMijnTitel').closest('[data-id]');
        await api('/ideeblog/' + encodeURIComponent(rij.dataset.id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titel: el('ibMijnTitel').value, feiten: el('ibMijnFeiten').value }) });
        bewerk = '';
      }
    } catch (err) {
      const f = el('ibMijnFout');
      if (f) { f.textContent = err.message; f.hidden = false; } else mijnFout = err.message;
      tekenMijn();
      return;
    }
    await laadMijn();
    laad();
  }

  // Dezelfde opzet als AI zichtbaarheid: gradient achtergrond, een gewone kop en de inhoud als hoofdstuk.
  function bouwPagina() {
    const wortel = el('ideeblogInhoud');
    const V = window.PortaalVerhaal;
    if (!wortel || !V || el('ibRoot')) return;
    const tab = el('ideeblogTab');
    if (tab) tab.classList.add('v-tab');
    const kop = V.kop({ titel: 'Bloggenerator', tekst: 'Schrijf zelf een extra blog, naast de blogs die wij al plannen. Jouw feiten staan centraal en wij verzinnen niets bij.', acties: '<span id="ibTegoedChip"></span>' });
    wortel.innerHTML = V.wereld({ kop, hoofdstukken: V.hoofdstuk({ nr: 1, eyebrow: 'Jouw eigen blog', titel: 'In vijf stappen een blog laten schrijven', inhoud: '<div class="ib-hoofdrij"><div id="ibRoot" class="ib-root"></div><aside id="ibMijn" class="ib-mijn-kolom"></aside></div>' }) });
    if (V.activeer) V.activeer(wortel.querySelector('[data-v-wereld]'));
    window.addEventListener('resize', lijnUit);
  }

  // Het label Nieuw bij het tabblad verdwijnt zodra de klant het tabblad heeft geopend. Per browser en per klant, alleen een gemak.
  function gezienSleutel(id) { return 'ib_gezien_' + id; }
  function nieuwLabelBijwerken(id) {
    const label = el('ideeblogNieuw');
    if (!label) return;
    let gezien = false;
    try { gezien = window.localStorage.getItem(gezienSleutel(id)) === '1'; } catch (e) { gezien = false; }
    label.classList.toggle('hidden', gezien);
  }
  window.ideeblogNieuwLabel = nieuwLabelBijwerken;

  window.loadIdeeblog = function (id) {
    if (clientId !== id) { clientId = id; Object.assign(st, leegIdee()); controle = null; }
    try { window.localStorage.setItem(gezienSleutel(id), '1'); } catch (e) { /* geen opslag, geen probleem */ }
    nieuwLabelBijwerken(id);
    bouwPagina();
    if (el('ibRoot') && !el('ibRoot').children.length) teken(false);
    laad();
    laadMijn();
  };
})();
