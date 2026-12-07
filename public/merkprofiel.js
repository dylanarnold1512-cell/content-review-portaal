// Merkprofiel-tabblad: toont het klantprofiel als tien opvouwbare onderdelen met
// de herkomst per feit, en laat de klant per onderdeel bevestigen, een feit
// uitsluiten, aanpassen of een opmerking plaatsen. Standaard staat alles dicht en
// zie je alleen wat nog aandacht nodig heeft. Data en logica staan in
// src/services/merkprofiel.js.
(function () {
  let profiel = null;
  let clientId = '';
  let termenOpen = false;
  let filter = null; // 'todo' | 'bevestigd' | 'alles', wordt bij de eerste keer bepaald
  const open = new Set(); // nummers van uitgeklapte onderdelen
  const keuzeOpen = new Set(); // id's van tegenstrijdigheden waarvan de keuzes getoond worden
  let keuzeMelding = '';
  let keuzeBlokOpen = true;

  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function apiMp(pad, opties) {
    const res = await fetch('/api' + pad, { headers: { 'Content-Type': 'application/json' }, ...opties });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Er ging iets mis.');
    return data;
  }

  function datumLang(iso) {
    if (!iso) return '';
    const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function herkomstLabel(h) {
    if (h.kennisdocument && h.website) return '<span class="mp-bron mp-bron-beide">eigen document en website</span>';
    if (h.kennisdocument) return '<span class="mp-bron mp-bron-pdf">eigen document</span>';
    if (h.pdf && h.website) return '<span class="mp-bron mp-bron-beide">eigen document en website</span>';
    if (h.pdf) return '<span class="mp-bron mp-bron-pdf">eigen document</span>';
    if (h.website) return '<span class="mp-bron mp-bron-web">gevonden op je website</span>';
    return '';
  }

  // Het blok bovenaan: het merk in vijf regels. Elk antwoord pas je los aan en sla je los op.
  // De limieten staan ook op de server (MAX_KORT_ANTWOORD en MAX_OPMERKING in services/merkprofiel.js).
  const MAX_KORT = 600;
  const MAX_OPM = 1000;
  let kortRegelOpen = -1;
  function samenvattingHtml() {
    const sv = profiel.samenvatting;
    if (!sv) return '';
    const regels = sv.regels.map((r, i) => {
      if (i === kortRegelOpen) {
        return `<div class="mp-kort-regel"><div class="mp-kort-label">${esc(r.label)}</div><div class="mp-kort-waarde">
          <textarea class="mp-kort-tekst" rows="4" maxlength="${MAX_KORT}" aria-label="${esc(r.label)}">${esc(r.tekst)}</textarea>
          <div class="mp-teller" data-teller>${r.tekst.length} van ${MAX_KORT} tekens</div>
          <div class="mp-kort-acties"><button type="button" class="btn-save-sm" data-actie="kort-regel-opslaan" data-index="${i}">Opslaan</button>
          <button type="button" class="mp-link" data-actie="kort-regel-annuleer">Annuleren</button></div>
        </div></div>`;
      }
      return `<div class="mp-kort-regel"><div class="mp-kort-label">${esc(r.label)}</div><div class="mp-kort-waarde">${esc(r.tekst)} <button type="button" class="mp-link" data-actie="kort-regel-aanpassen" data-index="${i}">Aanpassen</button></div></div>`;
    }).join('');
    const stand = sv.bevestigd
      ? `<span class="mp-bron mp-bron-ok">${sv.aangepast ? 'door jou aangepast' : 'door jou bevestigd'}</span>`
      : '<span class="mp-bron mp-bron-open">graag even bevestigen</span>';
    const knoppen = `${sv.bevestigd ? '' : '<button type="button" class="btn-save-sm" data-actie="kort-klopt">Dit klopt</button>'}`
      + `${sv.bevestigd && !sv.aangepast ? '<button type="button" class="mp-link" data-actie="kort-terugzetten">Bevestiging intrekken</button>' : ''}`
      + `${sv.aangepast ? '<button type="button" class="mp-link" data-actie="kort-terug">Terug naar ons voorstel</button>' : ''}`;
    return `<div class="mp-kort" id="mpKort">
      <div class="mp-kort-kop"><h3>In het kort</h3>${stand}</div>
      <p class="mp-uitleg">Dit is het beeld dat wij van jullie merk hebben. Onze blogs zijn hierop gebaseerd. Pas een antwoord aan met Aanpassen, het wordt direct los opgeslagen.</p>
      ${regels}
      ${knoppen ? `<div class="mp-kort-acties">${knoppen}</div>` : ''}
    </div>`;
  }

  // Wat er in een onderdeel nog aandacht nodig heeft.
  function sectieStand(s) {
    const aanvullen = s.feiten.filter((f) => f.open && f.status !== 'klopt').length;
    const aangepast = s.feiten.filter((f) => f.status === 'aangepast').length;
    const uitgesloten = s.feiten.filter((f) => f.status === 'niet_gebruiken').length;
    let soort = 'controleren';
    if (s.bevestigd) soort = 'bevestigd';
    else if (aanvullen) soort = 'aanvullen';
    return { soort, aanvullen, aangepast, uitgesloten };
  }

  function chipHtml(stand) {
    if (stand.soort === 'bevestigd') return '<span class="mp-chip mp-chip-ok">Bevestigd</span>';
    if (stand.soort === 'aanvullen') return `<span class="mp-chip mp-chip-aanvullen">Aanvullen (${stand.aanvullen})</span>`;
    return '<span class="mp-chip mp-chip-controleren">Door ons ingevuld</span>';
  }

  function feitHtml(f) {
    const uitgesloten = f.status === 'niet_gebruiken';
    const bevestigd = f.status === 'klopt';
    const aangepast = f.status === 'aangepast';
    const label = herkomstLabel(f.herkomst);
    const intern = f.intern ? '<span class="mp-bron mp-bron-intern">intern, niet in blogs</span>' : '';
    const openLabel = f.open ? '<span class="mp-bron mp-bron-open">aan te vullen</span>' : '';
    const opmerking = f.opmerking ? `<div class="mp-opmerking">Jouw opmerking: ${esc(f.opmerking)}</div>` : '';
    const was = aangepast && f.origineel ? `<div class="mp-opmerking">Eerder stond hier: ${esc(f.origineel)}</div>` : '';
    return `<li class="mp-feit${uitgesloten ? ' mp-uitgesloten' : ''}${f.open && !aangepast ? ' mp-feit-open' : ''}" data-id="${esc(f.id)}">
      <div class="mp-feit-tekst">${esc(f.tekst)}</div>
      <div class="mp-feit-meta">${label}${intern}${openLabel}${bevestigd ? '<span class="mp-bron mp-bron-ok">door jou bevestigd</span>' : ''}${aangepast ? '<span class="mp-bron mp-bron-ok">door jou aangepast</span>' : ''}${uitgesloten ? '<span class="mp-bron mp-bron-uit">weggelaten</span>' : ''}</div>
      ${was}${opmerking}
      <div class="mp-feit-acties">
        ${f.beschermd ? '' : `<button type="button" class="mp-link" data-actie="uitsluiten">${uitgesloten ? 'Toch gebruiken' : 'Weglaten'}</button>`}
        ${f.beschermd ? '' : `<button type="button" class="mp-link" data-actie="aanpassen">${f.open && !aangepast ? 'Invullen' : 'Aanpassen'}</button>`}
        <button type="button" class="mp-link" data-actie="opmerking">Opmerking</button>
      </div>
      <div class="mp-aanpas-form hidden"><textarea class="mp-aanpas-tekst" rows="3" maxlength="${MAX_OPM}" placeholder="${f.open ? 'Vul hier in wat wel klopt.' : 'Schrijf hier de juiste tekst.'}">${f.open ? '' : esc(f.tekst)}</textarea>
        <button type="button" class="btn-save-sm" data-actie="aanpassen-opslaan">Opslaan</button>${aangepast ? '<button type="button" class="mp-link" data-actie="aanpassen-terug">Terug naar origineel</button>' : ''}</div>
      <div class="mp-opm-form hidden"><textarea class="mp-opm-tekst" rows="2" maxlength="${MAX_OPM}" placeholder="Wat klopt er niet, of wat mogen we weten?">${esc(f.opmerking)}</textarea>
        <button type="button" class="btn-save-sm" data-actie="opmerking-opslaan">Opslaan</button></div>
    </li>`;
  }

  function fragment(s) {
    const f = (s.feiten || []).find((x) => x && x.tekst && x.status !== 'niet_gebruiken');
    if (!f) return '';
    const t = String(f.tekst).replace(/\s+/g, ' ').trim();
    return t.length > 110 ? t.slice(0, 107).trimEnd() + '...' : t;
  }

  function samenvatting(s, stand) {
    const delen = [s.feiten.length === 1 ? '1 gegeven' : `${s.feiten.length} gegevens`];
    if (stand.aangepast) delen.push(`${stand.aangepast} aangepast`);
    if (stand.uitgesloten) delen.push(`${stand.uitgesloten} weggelaten`);
    return delen.join(' · ');
  }

  function sectieHtml(s) {
    const stand = sectieStand(s);
    const isOpen = open.has(s.nr);
    let huidigeSubkop = null;
    let lijst = '<ul class="mp-feiten">';
    s.feiten.filter((f) => !f.tegenstrijdig).forEach((f) => {
      if (f.subkop && f.subkop !== huidigeSubkop) {
        lijst += `</ul><div class="mp-subkop">${esc(f.subkop)}</div><ul class="mp-feiten">`;
      }
      huidigeSubkop = f.subkop;
      lijst += feitHtml(f);
    });
    lijst += '</ul>';
    const klopt = s.bevestigd
      ? `<span class="mp-sectie-ok">Bevestigd${s.bevestigdOp ? ' op ' + esc(datumLang(s.bevestigdOp)) : ''}</span><button type="button" class="mp-link" data-actie="sectie-terug">Ongedaan maken</button>`
      : '<button type="button" class="btn-save-sm" data-actie="sectie-klopt">Dit klopt allemaal</button>';
    const concurrent = s.nr === 10 ? '<p class="mp-uitleg">Welke bedrijven zie jij als concurrent? Wij stellen er drie tot vijf voor en meten die later in AI antwoorden. Reageer via een opmerking.</p>' : '';
    return `<section class="mp-kaart mp-kaart-${stand.soort}${isOpen ? ' mp-uitgeklapt' : ''}" data-sectie="${s.nr}">
      <button type="button" class="mp-kaart-kop" data-actie="toggle" aria-expanded="${isOpen}">
        <span class="mp-nr">${s.nr}</span>
        <span class="mp-kop-tekst"><span class="mp-kop-titel">${esc(s.titel)}</span><span class="mp-kop-sub">${esc(fragment(s))}</span><span class="mp-kop-meta">${esc(samenvatting(s, stand))}</span></span>
        ${chipHtml(stand)}
        <span class="mp-pijl" aria-hidden="true"></span>
      </button>
      <div class="mp-kaart-body${isOpen ? '' : ' hidden'}">
        ${concurrent}${lijst}
        <div class="mp-sectie-voet">${klopt}</div>
      </div>
    </section>`;
  }

  // Melding bovenaan: website en eigen document spreken elkaar tegen. De klant kiest
  // wat leidend is. Zolang er geen keuze is, noemen onze blogs dit punt niet.
  function tegenstrijdigHtml() {
    const lijst = profiel.tegenstrijdigheden || [];
    if (!lijst.length) return '';
    const open = lijst.filter((t) => !t.besluit || keuzeOpen.has(t.id));
    const klaar = lijst.filter((t) => t.besluit && !keuzeOpen.has(t.id));
    const aantalOpen = lijst.filter((t) => !t.besluit).length;
    const kaartHtml = (t) => {
      const advies = t.advies || {};
      const stand = t.besluit === 'gekozen'
        ? `<div class="mp-opmerking">Jullie keuze: ${esc(t.keuzeTekst)}</div>`
        : (t.besluit === 'niet_noemen' ? '<div class="mp-opmerking">Jullie keuze: dit punt niet noemen in blogs.</div>' : '');
      const opties = (t.opties || []).map((o) => `<button type="button" class="btn-save-sm" data-actie="keuze" data-id="${esc(t.id)}" data-sleutel="${esc(o.sleutel)}">${esc(o.label)}: ${esc(o.waarde)}${advies.sleutel === o.sleutel ? ' (ons advies)' : ''}</button>`).join(' ');
      const adviesRegel = advies.reden ? `<div class="mp-opmerking">Ons advies: ${esc(advies.reden)}</div>` : '';
      const vorm = `<div class="mp-feit-acties">${opties}
          <button type="button" class="mp-link" data-actie="keuze-niet" data-id="${esc(t.id)}">Liever niet noemen in blogs${advies.sleutel === 'niet' ? ' (ons advies)' : ''}</button>
          <button type="button" class="mp-link" data-actie="keuze-eigen" data-id="${esc(t.id)}">Zelf invullen</button></div>
        <div class="mp-aanpas-form hidden" data-eigen="${esc(t.id)}"><textarea class="mp-aanpas-tekst" rows="2" maxlength="${MAX_OPM}" placeholder="Schrijf hier wat wel klopt."></textarea>
          <button type="button" class="btn-save-sm" data-actie="keuze-eigen-opslaan" data-id="${esc(t.id)}">Opslaan</button></div>`;
      const verschil = t.onderwerp
        ? `<strong>${esc(t.onderwerp.charAt(0).toUpperCase() + t.onderwerp.slice(1))}:</strong> de website noemt ${esc(t.website)}, jullie eigen document noemt ${esc(t.document)}.`
        : esc(t.tekst);
      return `<li class="mp-feit mp-feit-open" data-tegenstrijd="${esc(t.id)}"><div class="mp-feit-tekst">${verschil}</div>${stand}${adviesRegel}${vorm}</li>`;
    };
    const klaarHtml = klaar.length
      ? `<ul class="mp-feiten mp-keuze-klaar">${klaar.map((t) => {
          const tekst = t.besluit === 'gekozen' ? esc(t.keuzeTekst) : `${esc(t.onderwerp || t.tekst)}: niet noemen in blogs`;
          return `<li class="mp-feit"><div class="mp-feit-tekst">${tekst}</div><div class="mp-feit-acties"><button type="button" class="mp-link" data-actie="keuze-wijzig" data-id="${esc(t.id)}">Keuze wijzigen</button></div></li>`;
        }).join('')}</ul>`
      : '';
    const uitleg = aantalOpen
      ? '<p class="mp-uitleg">Op deze punten spreken de website en jullie eigen document elkaar tegen. Kies wat leidend is. Zodra je kiest, nemen wij dat direct over in de informatie voor jullie blogs. Tot die tijd noemen we deze punten niet.</p>'
      : '<p class="mp-uitleg">Op deze punten sprak de website jullie eigen document tegen. Jullie hebben overal een keuze gemaakt. Wil je er een wijzigen, dan kan dat hier.</p>';
    const meld = keuzeMelding ? `<p class="mp-uitleg"><strong>${esc(keuzeMelding)}</strong></p>` : '';
    const lijstHtml = open.length ? `<ul class="mp-feiten">${open.map(kaartHtml).join('')}</ul>` : '';
    const titel = aantalOpen
      ? `${aantalOpen === 1 ? '1 punt waar jullie een keuze over moeten maken' : `${aantalOpen} punten waar jullie een keuze over moeten maken`}`
      : 'Keuzes bij tegenstrijdige informatie';
    const sub = aantalOpen ? 'Website en eigen document zeggen iets anders' : `${klaar.length} ${klaar.length === 1 ? 'keuze' : 'keuzes'} gemaakt`;
    return `<details class="mp-acc mp-keuzeblok${aantalOpen ? ' mp-acc-let-op' : ''}" data-keuzeblok${keuzeBlokOpen && aantalOpen ? ' open' : ''}><summary class="mp-acc-kop"><span class="mp-acc-icoon" aria-hidden="true">${aantalOpen ? '!' : '\u2713'}</span><span class="mp-kop-tekst"><span class="mp-kop-titel">${esc(titel)}</span><span class="mp-kop-sub">${esc(sub)}</span></span><span class="mp-acc-actie">${aantalOpen ? 'Keuzes maken' : 'Bekijken'}</span><span class="mp-pijl" aria-hidden="true"></span></summary><div class="mp-acc-body">${uitleg}${meld}${lijstHtml}${klaarHtml}</div></details>`;
  }

  function tellingen() {
    const t = { aanvullen: 0, controleren: 0, bevestigd: 0 };
    profiel.secties.forEach((s) => { t[sectieStand(s).soort] += 1; });
    return t;
  }

  function zichtbaar(s) {
    const soort = sectieStand(s).soort;
    if (filter === 'todo') return soort === 'aanvullen';
    if (filter === 'bevestigd') return soort === 'bevestigd';
    return true;
  }

  function uitgeslotenHtml() {
    const lijst = (profiel && profiel.uitgeslotenZoektermen) || [];
    const naam = esc((profiel && profiel.klantNaam) || '');
    return `<div class="mp-uitgesloten">
      <h3>Zoektermen die we niet als kans tonen</h3>
      <p class="mp-uitleg">Mensen die zoeken op jullie eigen naam, ruimtes, producten of adres kennen jullie al. Daar schrijven we geen blog voor en we tonen het ook niet als kans bij Google. Automatisch uitgesloten: de naam ${naam} en de naam van jullie website.${lijst.length ? ' Daarnaast hebben we deze termen uitgesloten:' : ''}</p>
      ${lijst.length ? `<div class="mp-termen">${lijst.map((t) => `<span class="mp-term">${esc(t)}</span>`).join('')}</div>` : '<p class="mp-uitleg">Er zijn nog geen extra termen toegevoegd.</p>'}
      <p class="mp-uitleg">Mis je een term, of staat er iets tussen wat wel een blog verdient? Laat het ons weten via een opmerking of een bericht.</p>
    </div>`;
  }

  function termenBlokHtml(klasse, kop, uitleg, lijst) {
    if (!lijst || !lijst.length) return '';
    const chips = lijst.map((t) => {
      const reden = t.reden ? `<span class="mp-term-reden">${esc(t.reden)}</span>` : '';
      return `<span class="mp-term"${t.reden ? ` title="${esc(t.reden)}"` : ''}>${esc(t.term)}${reden}</span>`;
    }).join('');
    return `<div class="mp-uitgesloten ${klasse}">
      <h3>${kop}</h3>
      <p class="mp-uitleg">${uitleg}</p>
      <div class="mp-termen">${chips}</div>
    </div>`;
  }

  function termKey(t) {
    return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split('\u00df').join('ss').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  }

  function verbodenBlokHtml() {
    const lijst = (profiel && profiel.verbodenTermen) || [];
    const handmatig = new Set(((profiel && profiel.verbodenHandmatig) || []).map(termKey));
    const uitgezonderd = (profiel && profiel.verbodenUitgezonderd) || [];
    const chips = lijst.map((t) => {
      const reden = t.reden ? `<span class="mp-term-reden">${esc(t.reden)}</span>` : (handmatig.has(termKey(t.term)) ? '<span class="mp-term-reden">Zelf toegevoegd</span>' : '');
      return `<span class="mp-term"${t.reden ? ` title="${esc(t.reden)}"` : ''}><span class="mp-term-tekst">${esc(t.term)}</span><button type="button" class="mp-term-weg" data-actie="verbod-weg" data-term="${esc(t.term)}" aria-label="Haal ${esc(t.term)} weg" title="Weghalen">&times;</button>${reden}</span>`;
    }).join('');
    const terug = uitgezonderd.length
      ? `<p class="mp-uitleg">Weggehaald: ${uitgezonderd.map((t) => `<button type="button" class="mp-link" data-actie="verbod-terug" data-term="${esc(t)}">${esc(t)} terugzetten</button>`).join(' ')}</p>`
      : '';
    return `<div class="mp-uitgesloten mp-verboden">
      <h3>Termen die we in blogs niet gebruiken</h3>
      <p class="mp-uitleg">Deze lijst is automatisch opgesteld uit jullie profiel, en jullie passen hem zelf aan. Staat er een term bij die wel mag? Haal hem weg. Mis je een term? Voeg hem toe. Een nieuwe blog wordt automatisch gecontroleerd op deze termen en bij een treffer herschreven. Een wijziging werkt vanaf de eerstvolgende blog.</p>
      ${chips ? `<div class="mp-termen">${chips}</div>` : '<p class="mp-uitleg">Er staan nog geen termen op de lijst.</p>'}
      <div class="mp-verbod-form"><input type="text" class="mp-verbod-input" maxlength="40" placeholder="Term toevoegen" aria-label="Term toevoegen"><button type="button" class="btn-save-sm" data-actie="verbod-voeg">Toevoegen</button></div>
      ${terug}
    </div>`;
  }

  function klantTermenHtml() {
    return verbodenBlokHtml() +
      termenBlokHtml('mp-vast', 'Vaste schrijfwijzen',
        'Deze namen en termen schrijven we altijd zo.',
        profiel && profiel.vasteTermen);
  }

  function termenSectieHtml() {
    const aantal = (l) => (Array.isArray(l) ? l.length : 0);
    const samenvatting = [
      `${aantal(profiel && profiel.verbodenTermen)} woorden die we niet gebruiken`,
      `${aantal(profiel && profiel.vasteTermen)} vaste schrijfwijzen`,
      `${aantal(profiel && profiel.uitgeslotenZoektermen)} uitgesloten zoekwoorden`
    ].join(', ');
    return `<details class="mp-acc mp-termen-sectie"${termenOpen ? ' open' : ''}>
      <summary class="mp-acc-kop"><span class="mp-acc-icoon" aria-hidden="true">Aa</span><span class="mp-kop-tekst"><span class="mp-kop-titel">Termen en schrijfregels</span><span class="mp-kop-sub">${esc(samenvatting)}</span></span><span class="mp-acc-actie">Bekijken en aanpassen</span><span class="mp-pijl" aria-hidden="true"></span></summary><div class="mp-acc-body">
      ${uitgeslotenHtml()}${klantTermenHtml()}
    </div></details>`;
  }

  async function wijzigVerbod(actie, term) {
    const fout = el('merkprofielFout');
    if (fout) fout.textContent = '';
    try {
      await apiMp(`/${clientId}/merkprofiel/verboden`, { method: 'POST', body: JSON.stringify({ actie, term }) });
      await laad(true);
    } catch (err) {
      if (fout) fout.textContent = err.message;
    }
  }

  function kerncijfersHtml(t, totaal) {
    const U = window.PortaalUI;
    if (!U || !U.kerncijfer) return '';
    let gegevens = 0;
    let aangepast = 0;
    let weg = 0;
    profiel.secties.forEach((s) => s.feiten.forEach((f) => {
      gegevens += 1;
      if (f.status === 'aangepast') aangepast += 1;
      if (f.status === 'niet_gebruiken') weg += 1;
    }));
    const kaarten = [
      { label: 'Onderdelen klaar', icoon: 'vinkje', waarde: `${totaal - t.aanvullen} van ${totaal}`, vergelijking: t.aanvullen ? `${t.aanvullen} ${t.aanvullen === 1 ? 'onderdeel mist' : 'onderdelen missen'} nog gegevens` : 'Door ons ingevuld, bevestigen is niet nodig' },
      { label: 'Gegevens over jullie', icoon: 'blad', waarde: String(gegevens), vergelijking: 'Hier schrijven wij blogs op' },
      { label: 'Door jullie aangepast', icoon: 'mensen', waarde: String(aangepast), vergelijking: 'Jullie eigen aanvullingen' },
      { label: 'Weggelaten', icoon: 'oog', waarde: String(weg), vergelijking: 'Noemen wij niet in blogs' }
    ];
    return `<section class="p-kerncijfers">${kaarten.map((k) => U.kerncijfer(k)).join('')}</section>`;
  }

  function render() {
    const root = el('merkprofielInhoud');
    if (!root || !profiel) return;
    const t = tellingen();
    const totaal = profiel.secties.length;
    const todo = t.aanvullen;
    if (filter === null || (todo === 0 && filter === 'todo')) filter = todo > 0 ? 'todo' : 'alles';
    const naam = esc(profiel.klantNaam || '');
    const klaarAantal = totaal - t.aanvullen; // door ons ingevuld of door de klant bevestigd
    const procent = Math.round((klaarAantal / totaal) * 100);
    const openFeiten = [];
    profiel.secties.forEach((s) => s.feiten.forEach((f) => {
      if (f.open && f.status !== 'klopt' && f.status !== 'aangepast') openFeiten.push({ nr: s.nr, titel: s.titel, f });
    }));
    const openHtml = openFeiten.length
      ? `<div class="mp-open"><h3>Dit missen we nog</h3><p class="mp-uitleg">Wij hebben alles ingevuld wat we over jullie weten. Alleen dit konden we niet zelf vinden.</p><ul>${openFeiten.slice(0, 8).map((v) => `<li><span class="mp-open-tekst"><strong>${esc(v.titel)}:</strong> ${esc(v.f.tekst)}</span><button type="button" class="btn-save-sm" data-actie="ga-naar" data-sectie="${v.nr}" data-id="${esc(v.f.id)}">Invullen</button></li>`).join('')}</ul></div>`
      : '';
    const tabs = [
      ['todo', `Nog te doen (${todo})`],
      ['bevestigd', `Bevestigd (${t.bevestigd})`],
      ['alles', `Alles (${totaal})`]
    ].map(([k, l]) => `<button type="button" class="mp-tab${filter === k ? ' mp-tab-actief' : ''}" data-actie="filter" data-filter="${k}">${l}</button>`).join('');
    const kaarten = profiel.secties.filter(zichtbaar).map(sectieHtml).join('');
    const klaar = todo === 0 && !(profiel.aantalOpenTegenstrijdigheden > 0)
      ? '<div class="mp-klaar"><strong>Alles is bevestigd.</strong> Bedankt. Wij schrijven jullie blogs op basis van dit profiel. Wil je later nog iets wijzigen, dan kan dat hier altijd.</div>'
      : '';
    const klaarZin = todo === 0 && !(profiel.aantalOpenTegenstrijdigheden > 0);
    const aantalPunten = openFeiten.length + (profiel.aantalOpenTegenstrijdigheden || 0);
    const zin = klaarZin ? 'Het merkprofiel staat klaar' : (aantalPunten === 1 ? 'Nog 1 punt waar we jullie hulp bij nodig hebben' : `Nog ${aantalPunten} punten waar we jullie hulp bij nodig hebben`);
    const toelichting = klaarZin
      ? 'Wij hebben alles ingevuld wat we over jullie weten en schrijven de blogs op basis hiervan. Kijk het gerust door. Klopt er iets niet, dan pas je het hier altijd aan.'
      : `Vastgesteld${profiel.bijgewerkt ? ' op ' + esc(datumLang(profiel.bijgewerkt)) : ''}${profiel.aantalPaginas ? ` uit ${profiel.aantalPaginas} pagina's van jullie website` : ' uit jullie website'}, aangevuld met jullie eigen informatie. Jullie hoeven alleen aan te vullen wat nog mist en te kiezen waar website en eigen informatie elkaar tegenspreken.`;
    const filterHtml = todo > 0 ? `<div class="mp-tabs">${tabs}</div>` : '';
    root.innerHTML = `
      <div class="p-ov-kop"><div><h1>Merkprofiel</h1><p>Zo zien wij ${naam}. Hier baseren we jullie blogs op.</p></div></div>
      <section class="p-kaart p-ov-status" data-toon="${klaarZin ? 'goed' : 'let-op'}"><div class="p-ov-status-hoofd"><div class="p-ov-status-regel"><span class="p-ov-puls"></span>${esc(zin)}</div><p>${toelichting}</p></div>
        <div class="p-ov-status-volgend"><div class="p-ov-volgend"><span class="p-ov-lbl">Klaar</span><span class="p-ov-val">${klaarAantal} van ${totaal}</span><div class="mp-balk"><div class="mp-balk-vulling" style="width:${procent}%"></div></div></div></div></section>
      ${kerncijfersHtml(t, totaal)}
      ${samenvattingHtml()}${tegenstrijdigHtml()}${klaarZin ? '' : openHtml}
      ${filterHtml}
      <div class="mp-kaarten">${kaarten || '<p class="mp-uitleg">Niets in deze lijst.</p>'}</div>
      ${termenSectieHtml()}`;
    root.querySelectorAll('.mp-feiten').forEach((u) => { if (!u.children.length) u.remove(); });
  }

  async function bewaar(regelId, status, opmerking, regelTekst) {
    const fout = el('merkprofielFout');
    if (fout) fout.textContent = '';
    try {
      await apiMp(`/${clientId}/merkprofiel/beoordeel`, { method: 'POST', body: JSON.stringify({ regelId, status, opmerking, regelTekst }) });
      await laad(true);
      return true;
    } catch (err) {
      if (fout) fout.textContent = err.message;
      return false;
    }
  }

  async function bewaarKeuze(regelId, status, opmerking, regelTekst) {
    const fout = el('merkprofielFout');
    if (fout) fout.textContent = '';
    try {
      const antwoord = await apiMp(`/${clientId}/merkprofiel/beoordeel`, { method: 'POST', body: JSON.stringify({ regelId, status, opmerking, regelTekst }) });
      keuzeOpen.delete(regelId);
      keuzeMelding = antwoord.kennisdocumentBijgewerkt
        ? 'Opgeslagen. De informatie voor jullie blogs is direct bijgewerkt.'
        : 'Opgeslagen. De informatie voor jullie blogs wordt aangepast zodra Advertisr de koppeling met de blogs aanzet.';
      await laad(true);
    } catch (err) {
      if (fout) fout.textContent = err.message;
    }
  }

  function vindFeit(id) {
    for (const s of profiel.secties) {
      const f = s.feiten.find((x) => x.id === id);
      if (f) return f;
    }
    return null;
  }

  function bindKlikken() {
    const root = el('merkprofielInhoud');
    if (!root || root.dataset.gebonden) return;
    root.dataset.gebonden = '1';
    root.addEventListener('input', (e) => {
      const ta = e.target;
      if (!ta || !ta.classList || !ta.classList.contains('mp-kort-tekst')) return;
      const teller = ta.parentNode.querySelector('[data-teller]');
      if (teller) teller.textContent = `${ta.value.length} van ${MAX_KORT} tekens`;
    });
    root.addEventListener('toggle', (e) => {
      if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-keuzeblok')) keuzeBlokOpen = e.target.open;
      if (e.target && e.target.classList && e.target.classList.contains('mp-termen-sectie')) termenOpen = e.target.open;
    }, true);
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.classList || !e.target.classList.contains('mp-verbod-input')) return;
      e.preventDefault();
      const term = e.target.value.trim();
      if (term) wijzigVerbod('voeg', term);
    });
    root.addEventListener('click', async (e) => {
      const knop = e.target.closest('[data-actie]');
      if (!knop) return;
      const actie = knop.dataset.actie;
      const kaart = knop.closest('.mp-kaart');
      const feitEl = knop.closest('.mp-feit');
      if (actie === 'filter') { filter = knop.dataset.filter; return render(); }
      if (actie === 'verbod-weg' || actie === 'verbod-terug') return wijzigVerbod(actie === 'verbod-weg' ? 'verwijder' : 'voeg', knop.dataset.term);
      if (actie === 'verbod-voeg') {
        const veld = root.querySelector('.mp-verbod-input');
        const term = veld ? veld.value.trim() : '';
        if (!term) return;
        return wijzigVerbod('voeg', term);
      }
      if (actie === 'toggle') {
        const nr = Number(kaart.dataset.sectie);
        if (open.has(nr)) open.delete(nr); else open.add(nr);
        return render();
      }
      if (actie === 'ga-naar') {
        const nr = Number(knop.dataset.sectie);
        open.add(nr);
        if (filter === 'bevestigd') filter = 'todo';
        render();
        const doel = el('merkprofielInhoud').querySelector(`.mp-feit[data-id="${knop.dataset.id}"]`);
        if (doel) {
          doel.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const form = doel.querySelector('.mp-aanpas-form');
          if (form) { form.classList.remove('hidden'); const ta = form.querySelector('textarea'); if (ta) ta.focus({ preventScroll: true }); }
        }
        return;
      }
      if (actie === 'kort-klopt') return bewaar('samenvatting', 'klopt', '', 'In het kort');
      if (actie === 'kort-terugzetten' || actie === 'kort-terug') { kortRegelOpen = -1; return bewaar('samenvatting', 'geen', '', 'In het kort'); }
      if (actie === 'kort-regel-aanpassen') { kortRegelOpen = Number(knop.dataset.index); return render(); }
      if (actie === 'kort-regel-annuleer') { kortRegelOpen = -1; return render(); }
      if (actie === 'kort-regel-opslaan') {
        const i = Number(knop.dataset.index);
        const ta = el('merkprofielInhoud').querySelector('.mp-kort-tekst');
        const tekst = ta ? ta.value.replace(/\s*\r?\n\s*/g, ' ').trim() : '';
        const fout = el('merkprofielFout');
        if (!tekst) { if (fout) fout.textContent = 'Vul een antwoord in.'; return; }
        if (tekst.length > MAX_KORT) { if (fout) fout.textContent = `Het antwoord is te lang. Maximaal ${MAX_KORT} tekens, nu ${tekst.length}.`; return; }
        const nieuw = profiel.samenvatting.regels.map((r, j) => `${r.label}: ${j === i ? tekst : r.tekst}`);
        const vorige = kortRegelOpen;
        kortRegelOpen = -1;
        const gelukt = await bewaar('samenvatting', 'aangepast', nieuw.join('\n'), 'In het kort');
        if (!gelukt) kortRegelOpen = vorige;
        return;
      }
      if (actie === 'sectie-klopt') return bewaar(`sectie-${kaart.dataset.sectie}`, 'klopt', '', '');
      if (actie === 'sectie-terug') return bewaar(`sectie-${kaart.dataset.sectie}`, 'geen', '', '');
      if (actie.indexOf('keuze') === 0) {
        const id = knop.dataset.id;
        const t = (profiel.tegenstrijdigheden || []).find((x) => x.id === id);
        if (!t) return;
        if (actie === 'keuze-wijzig') { keuzeOpen.add(id); keuzeMelding = ''; return render(); }
        if (actie === 'keuze-eigen') { const form = root.querySelector(`[data-eigen="${id}"]`); if (form) form.classList.toggle('hidden'); return; }
        if (actie === 'keuze-niet') return bewaarKeuze(id, 'niet_gebruiken', '', t.tekst);
        if (actie === 'keuze-eigen-opslaan') {
          const ta = root.querySelector(`[data-eigen="${id}"] textarea`);
          const tekst = ta ? ta.value.trim() : '';
          if (!tekst) return;
          return bewaarKeuze(id, 'aangepast', tekst, t.tekst);
        }
        if (actie === 'keuze') {
          const o = (t.opties || []).find((x) => x.sleutel === knop.dataset.sleutel);
          if (!o) return;
          return bewaarKeuze(id, 'aangepast', o.tekst, t.tekst);
        }
        return;
      }
      if (!feitEl) return;
      const f = vindFeit(feitEl.dataset.id);
      if (!f) return;
      if (actie === 'uitsluiten') return bewaar(f.id, f.status === 'niet_gebruiken' ? 'geen' : 'niet_gebruiken', f.opmerking, f.tekst);
      if (actie === 'aanpassen') return feitEl.querySelector('.mp-aanpas-form').classList.toggle('hidden');
      if (actie === 'aanpassen-opslaan') {
        const tekst = feitEl.querySelector('.mp-aanpas-tekst').value.trim();
        if (!tekst) return;
        return bewaar(f.id, 'aangepast', tekst, f.origineel || f.tekst);
      }
      if (actie === 'aanpassen-terug') return bewaar(f.id, 'geen', '', f.origineel || f.tekst);
      if (actie === 'opmerking') return feitEl.querySelector('.mp-opm-form').classList.toggle('hidden');
      if (actie === 'opmerking-opslaan') {
        const tekst = feitEl.querySelector('.mp-opm-tekst').value.trim();
        const status = tekst ? 'opmerking' : (f.status === 'niet_gebruiken' ? 'niet_gebruiken' : 'geen');
        return bewaar(f.id, f.status === 'niet_gebruiken' ? 'niet_gebruiken' : status, tekst, f.tekst);
      }
    });
  }

  async function laad(stil) {
    const leeg = el('merkprofielLeeg');
    const fout = el('merkprofielFout');
    try {
      const data = await apiMp(`/${clientId}/merkprofiel`);
      if (!data.beschikbaar) {
        profiel = null;
        if (leeg) leeg.classList.remove('hidden');
        if (el('merkprofielInhoud')) el('merkprofielInhoud').innerHTML = '';
        return false;
      }
      profiel = data;
      if (leeg) leeg.classList.add('hidden');
      render();
      bindKlikken();
      return true;
    } catch (err) {
      if (fout && !stil) fout.textContent = err.message;
      return false;
    }
  }

  // Wordt na het inloggen aangeroepen: toont het tabblad alleen als er een
  // vastgesteld profiel is en de klant het tabblad aan heeft staan.
  async function controleer(id) {
    clientId = id;
    const knop = el('merkprofielTabBtn');
    try {
      const data = await apiMp(`/${clientId}/merkprofiel`);
      if (knop) knop.classList.toggle('hidden', !data.beschikbaar);
    } catch (err) {
      if (knop) knop.classList.add('hidden');
    }
  }

  window.checkMerkprofiel = controleer;
  window.loadMerkprofiel = function () { return laad(false); };
})();
