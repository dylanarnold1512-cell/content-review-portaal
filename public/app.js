let state = {
  clientId: null,
  reviewEnabled: false,
  statusValues: {},
  items: [],
  filter: 'alle',
  datumFilter: 'alle',
  sorteer: 'komend',
  selectedId: null,
  searchQuery: '',
  activeTab: 'blogs'
};

// Tekst-specifieke opmerkingen bij het afwijzen van een blog (los van de
// hoofd-state omdat ze alleen tijdens het bewerken van één item bestaan).
let annotations = [];
let annotationIdCounter = 0;
let pendingRange = null;

// Een link als /basecamp-utrecht/<pagina-id> opent na het inloggen meteen
// die specifieke blog, zodat een e-mail rechtstreeks naar het portaal kan
// verwijzen in plaats van naar Notion.
let deepLinkItemId = null;
let deepLinkRapportMaand = null;
let deepLinkRapportages = false;

const badgeClass = (status) => 'badge-' + (status || '').toLowerCase().replace(/\s+/g, '-');

async function api(path, options) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Er ging iets mis.');
  return data;
}

// Iedere klant logt in via zijn eigen slug-URL (/basecamp-utrecht, /ppe) —
// er is bewust geen klantkeuzelijst meer. Zo kan een verkeerde of onbekende
// URL nooit de namen van andere klanten laten zien: het endpoint hieronder
// geeft alleen iets terug als de opgegeven slug echt bestaat.
let presetClientId = null;
let presetClientName = null;

async function init() {
  // Een link als /basecamp-utrecht selecteert die klant automatisch.
  // Een tweede pad-onderdeel (/basecamp-utrecht/<pagina-id>) is een directe
  // link naar één specifieke blog, bijvoorbeeld vanuit een e-mailmelding.
  const pathParts = location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const slug = pathParts[0] || '';
  if (pathParts[1] === 'rapportages') {
    // Link uit de maandrapport mail: /slug/rapportages/2026-09
    deepLinkRapportages = true;
    deepLinkRapportMaand = pathParts[2] || null;
  } else if (pathParts[1]) {
    deepLinkItemId = pathParts[1];
  }

  const info = slug ? await api('/client-info?slug=' + encodeURIComponent(slug)).catch(() => null) : null;
  if (info && info.id) {
    presetClientId = info.id;
    presetClientName = info.naam;
    const badge = document.getElementById('presetClientBadge');
    badge.textContent = info.naam;
    badge.classList.remove('hidden');
    document.getElementById('passwordInput').focus();
  } else {
    document.getElementById('loginForm').classList.add('hidden');
    document.getElementById('invalidLinkMessage').classList.remove('hidden');
  }

  const me = await api('/me');
  if (me.clientId) {
    const meInfo = await api('/client-info?slug=' + encodeURIComponent(me.clientId)).catch(() => null);
    state.alsBeheerder = Boolean(me.alsBeheerder);
    if (me.alsBeheerder) toonMeekijkBalk(meInfo ? meInfo.naam : me.clientId);
    await enterApp(me.clientId, meInfo);
  }
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const clientId = presetClientId;
  const password = document.getElementById('passwordInput').value;
  const errorEl = document.getElementById('loginError');
  errorEl.textContent = '';
  try {
    await api('/login', { method: 'POST', body: JSON.stringify({ clientId, password }) });
    await enterApp(clientId, { naam: presetClientName });
  } catch (err) {
    errorEl.textContent = err.message;
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await api('/logout', { method: 'POST' });
  document.getElementById('app').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
});

// Dylan kijkt mee vanuit de cockpit: een smalle balk bovenaan, zodat duidelijk is dat acties als de klant tellen.
function toonMeekijkBalk(naam) {
  if (document.getElementById('meekijkBalk')) return;
  const balk = document.createElement('div');
  balk.id = 'meekijkBalk';
  balk.className = 'p-meekijk';
  balk.setAttribute('role', 'status');
  const tekst = document.createElement('span');
  tekst.textContent = `Je kijkt mee als ${naam}. Goedkeuren of afwijzen telt als actie van de klant.`;
  const terug = document.createElement('a');
  terug.href = '/admin#cockpit';
  terug.textContent = 'Terug naar de cockpit';
  balk.append(tekst, terug);
  document.body.prepend(balk);
}

async function enterApp(clientId, clientMeta) {
  state.clientId = clientId;
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  const klantNaam = clientMeta ? clientMeta.naam : clientId;
  document.getElementById('clientName').textContent = klantNaam;
  if (window.portaalVulKop) window.portaalVulKop(klantNaam);
  // Een directe link naar één blog (bijvoorbeeld uit de review mail) opent die blog
  // meteen in Blogs. Anders is het Overzicht de startpagina.
  // Welke producten de klant heeft. Alleen Pagr. betekent: alleen het onderdeel Landingspagina's, geen blogs.
  let producten = { blogr: true, pagr: false };
  try { producten = await api(`/${clientId}/producten`); } catch (err) { /* bij een fout blijft het blogportaal staan */ }
  state.producten = producten;
  // Merkregel: de naam van het product van de klant, met "door Advertisr." en het logo eronder.
  const productNaam = producten.blogr && producten.pagr ? 'Blogr. en Pagr.' : (producten.pagr ? 'Pagr.' : 'Blogr.');
  const naamEl = document.getElementById('pProductNaam');
  if (naamEl) {
    naamEl.innerHTML = productNaam.replace(/\./g, '<span class="p-punt">.</span>');
    naamEl.classList.remove('hidden');
    document.querySelector('#pDoor .p-door-tekst').classList.remove('hidden');
    document.title = `${productNaam} door Advertisr.`;
  }
  const paginasGroep = document.getElementById('paginasGroep');
  if (paginasGroep) paginasGroep.classList.toggle('hidden', !producten.pagr);
  // De knop zelf ook verbergen: de zijbalk toont een groep zodra er een zichtbare knop in staat (portaal-shell.js).
  const paginasKnop = document.getElementById('paginasTabBtn');
  if (paginasKnop) paginasKnop.classList.toggle('hidden', !producten.pagr);
  if (!producten.blogr) {
    document.body.classList.add('alleen-pagr');
    ['pagrOverzichtBtn', 'pagrResultatenBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.remove('hidden'); });
    switchTab('pagrOverzicht');
    return;
  }
  const komtUitDeepLink = Boolean(deepLinkItemId);
  switchTab(komtUitDeepLink ? 'blogs' : 'overzicht');
  await loadItems();
  // Een adres als /basecamp-utrecht#google opent meteen dat tabblad (zie portaal-shell.js).
  if (!komtUitDeepLink && !deepLinkRapportages && window.portaalVraagTabUitAdres) window.portaalVraagTabUitAdres();
  if (deepLinkRapportages && state.performanceEnabled) {
    deepLinkRapportages = false;
    switchTab('rapportages');
  }
  if (window.renderOverzicht) window.renderOverzicht(state, badgeClass, openBlogUitOverzicht);
}

// Opent een blog vanuit het Overzicht in het tabblad Blogs.
function openBlogUitOverzicht(id) {
  state.selectedId = id;
  state.filter = 'alle';
  switchTab('blogs');
  updateUrlForSelection();
  renderFilters();
  renderList();
  renderDetail();
}

// Blogs = de contentplanning zelf (ideeën t/m gepubliceerd, incl. de
// contentstrategie erachter). Prestaties = losstaand, puur de meetbare
// resultaten van wat al live staat — bewust gescheiden zodat het ene niet
// het andere verdringt.
function switchTab(tab) {
  // Een tab van een product dat de klant niet heeft, openen we nooit (ook niet via een link met #paginas).
  const pr = state.producten || { blogr: true, pagr: false };
  if (['paginas', 'pagrOverzicht', 'pagrResultaten'].includes(tab) && !pr.pagr) tab = 'overzicht';
  if (!pr.blogr && ['overzicht', 'blogs', 'prestaties', 'aiZichtbaarheid', 'rapportages', 'merkprofiel', 'kennisdocument', 'beeldbank', 'publiceren', 'ideeblog'].includes(tab)) tab = 'pagrOverzicht';
  state.activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  const overzichtTab = document.getElementById('overzichtTab');
  if (overzichtTab) overzichtTab.classList.toggle('hidden', tab !== 'overzicht');
  const paginasTab = document.getElementById('paginasTab');
  if (paginasTab) paginasTab.classList.toggle('hidden', tab !== 'paginas');
  if (tab === 'paginas' && window.loadPaginas) window.loadPaginas();
  const pagrOverzichtTab = document.getElementById('pagrOverzichtTab');
  if (pagrOverzichtTab) pagrOverzichtTab.classList.toggle('hidden', tab !== 'pagrOverzicht');
  const pagrResultatenTab = document.getElementById('pagrResultatenTab');
  if (pagrResultatenTab) pagrResultatenTab.classList.toggle('hidden', tab !== 'pagrResultaten');
  if (tab === 'pagrOverzicht' && window.loadPagrOverzicht) window.loadPagrOverzicht();
  if (tab === 'pagrResultaten' && window.loadPagrResultaten) window.loadPagrResultaten();
  document.getElementById('blogsTab').classList.toggle('hidden', tab !== 'blogs');
  if (tab === 'overzicht' && window.renderOverzicht) window.renderOverzicht(state, badgeClass, openBlogUitOverzicht);
  document.getElementById('prestatiesTab').classList.toggle('hidden', tab !== 'prestaties');
  document.getElementById('kennisdocumentTab').classList.toggle('hidden', tab !== 'kennisdocument');
  const merkprofielTab = document.getElementById('merkprofielTab');
  if (merkprofielTab) merkprofielTab.classList.toggle('hidden', tab !== 'merkprofiel');
  const ideeblogTab = document.getElementById('ideeblogTab');
  if (ideeblogTab) ideeblogTab.classList.toggle('hidden', tab !== 'ideeblog');
  if (tab === 'ideeblog' && window.loadIdeeblog) window.loadIdeeblog(state.clientId);
  const beeldbankTab = document.getElementById('beeldbankTab');
  if (beeldbankTab) beeldbankTab.classList.toggle('hidden', tab !== 'beeldbank');
  if (tab === 'beeldbank' && window.loadBeeldbank) window.loadBeeldbank();
  const publicerenTab = document.getElementById('publicerenTab');
  if (publicerenTab) publicerenTab.classList.toggle('hidden', tab !== 'publiceren');
  if (tab === 'publiceren' && window.loadPubliceren) window.loadPubliceren();
  const aiTab = document.getElementById('aiZichtbaarheidTab');
  if (aiTab) aiTab.classList.toggle('hidden', tab !== 'aiZichtbaarheid');
  if (tab === 'aiZichtbaarheid' && window.loadAiZichtbaarheid) window.loadAiZichtbaarheid();
  const rapportagesTab = document.getElementById('rapportagesTab');
  if (rapportagesTab) rapportagesTab.classList.toggle('hidden', tab !== 'rapportages');
  if (tab === 'rapportages' && window.loadRapportages) {
    window.loadRapportages(deepLinkRapportMaand);
    deepLinkRapportMaand = null;
  }
  if (tab === 'prestaties') {
    loadPerformancePanel();
    renderPostPerformanceList();
  }
  if (tab === 'kennisdocument') {
    loadKennisdocument();
  }
  if (tab === 'merkprofiel' && window.loadMerkprofiel) {
    window.loadMerkprofiel();
  }
  if (window.portaalTabGewijzigd) window.portaalTabGewijzigd(tab);
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

async function loadItems() {
  const data = await api(`/${state.clientId}/items`);
  state.reviewEnabled = data.reviewEnabled;
  state.performanceEnabled = Boolean(data.performanceEnabled);
  state.ideaEnrichmentEnabled = Boolean(data.ideaEnrichmentEnabled);
  state.statusValues = data.statusValues;
  state.items = data.items;
  const newIdeaBtn = document.getElementById('newIdeaBtn');
  if (newIdeaBtn) newIdeaBtn.classList.toggle('hidden', !state.ideaEnrichmentEnabled);
  const ideeblogTabBtn = document.getElementById('ideeblogTabBtn');
  if (ideeblogTabBtn) ideeblogTabBtn.classList.toggle('hidden', !state.ideaEnrichmentEnabled);
  if (window.ideeblogNieuwLabel) window.ideeblogNieuwLabel(state.clientId);
  const prestatiesTabBtn = document.getElementById('prestatiesTabBtn');
  if (prestatiesTabBtn) prestatiesTabBtn.classList.toggle('hidden', !state.performanceEnabled);
  const rapportagesTabBtn = document.getElementById('rapportagesTabBtn');
  if (rapportagesTabBtn) rapportagesTabBtn.classList.toggle('hidden', !state.performanceEnabled);
  if (!state.performanceEnabled && (state.activeTab === 'prestaties' || state.activeTab === 'rapportages')) switchTab('blogs');
  if (window.portaalVulTellers) window.portaalVulTellers(state);
  if (window.checkMerkprofiel) window.checkMerkprofiel(state.clientId);
  if (window.checkAiZichtbaarheid) window.checkAiZichtbaarheid(state.clientId);
  if (window.checkBeeldbank) window.checkBeeldbank(state.clientId);
  if (window.checkPubliceren) window.checkPubliceren(state.clientId);
  if (!state.selectedId && state.items.length) {
    const deepLinked = deepLinkItemId && state.items.find((i) => i.id === deepLinkItemId);
    state.selectedId = deepLinked ? deepLinked.id : state.items[0].id;
    deepLinkItemId = null;
  }
  updateUrlForSelection();
  renderFilters();
  renderDateFilters();
  renderList();
  renderDetail();
  if (state.performanceEnabled) {
    loadPerformancePanel();
    renderPostPerformanceList();
  }
}

// Prestaties: totaalbeeld van alle content samen (Search Console + GA4),
// dagelijks bijgewerkt door n8n. Blijft verborgen zolang performanceEnabled
// uit staat voor deze klant (zie clients.js — bewust pas aanzetten zodra er
// genoeg data is).
async function loadPerformancePanel() {
  const panel = document.getElementById('performancePanel');
  const updatedEl = document.getElementById('performanceLastUpdated');
  if (!panel) return;
  if (!state.performanceEnabled) {
    panel.classList.add('hidden');
    if (updatedEl) updatedEl.classList.add('hidden');
    return;
  }
  // Eerst de nieuwe weergave proberen. Lukt dat niet (vlag uit of nog geen
  // data), dan blijft de oude weergave hieronder gewoon werken.
  try {
    // Onthoud de gekozen periode: terugkomen op de tab of herladen mag niet terugvallen op 28 dagen.
    const gekozen = window.pvGekozenPeriode ? window.pvGekozenPeriode() : '';
    const qs = new URLSearchParams();
    if (gekozen) qs.set('periode', gekozen);
    if (new URLSearchParams(location.search).get('prestaties') === 'nieuw') qs.set('v2', '1');
    const volgnr = (loadPerformancePanel.volgnr = (loadPerformancePanel.volgnr || 0) + 1);
    const v2 = await api(`/${state.clientId}/performance-v2${qs.toString() ? '?' + qs.toString() : ''}`);
    // Een nieuwere aanvraag (andere periode of tab) wint van dit oudere antwoord.
    if (volgnr !== loadPerformancePanel.volgnr) return;
    renderPrestatiesV2(v2);
    state.performanceV2Active = true;
    panel.classList.add('hidden');
    if (updatedEl) updatedEl.classList.add('hidden');
    const oudeLijst = document.getElementById('postPerformanceList');
    if (oudeLijst) oudeLijst.classList.add('hidden');
    return;
  } catch (err) {
    state.performanceV2Active = false;
    const v2El = document.getElementById('performanceV2');
    if (v2El) v2El.classList.add('hidden');
    const oudeLijst = document.getElementById('postPerformanceList');
    if (oudeLijst) oudeLijst.classList.remove('hidden');
  }
  try {
    const data = await api(`/${state.clientId}/performance`);
    renderPerformancePanel(data.log);
    if (updatedEl) {
      if (data.laatstBijgewerkt) {
        updatedEl.textContent = `Laatst bijgewerkt: ${formatDatumLang(data.laatstBijgewerkt)}. Zoekconsole-cijfers (vertoningen, clicks, positie) kunnen vanuit Google zelf nog 2 tot 3 dagen vertraging hebben, los van deze update \u2014 een net gepubliceerde pagina kan dus hier nog op 0 staan terwijl Google zelf al wel iets laat zien.`;
        updatedEl.classList.remove('hidden');
      } else {
        updatedEl.classList.add('hidden');
      }
    }
  } catch (err) {
    panel.classList.add('hidden');
    if (updatedEl) updatedEl.classList.add('hidden');
  }
}

function parseFlexibeleDatum(iso) {
  if (!iso) return null;
  // Bevat de waarde al een tijdcomponent (bv. "...T00:00:00.000+02:00"), parse
  // 'm dan direct. Is het een kale datum ("YYYY-MM-DD"), voeg dan zelf
  // T00:00:00 toe zodat de browser 'm als lokale tijd leest, niet als
  // UTC-middernacht (dat zou in Nederland soms een dag kunnen terugschuiven).
  const d = iso.includes('T') ? new Date(iso) : new Date(iso + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDatumKort(iso) {
  const d = parseFlexibeleDatum(iso);
  if (!d) return '';
  return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
}

function buildTrendSvg(log) {
  const w = 640;
  const h = 160;
  const padL = 8;
  const padR = 8;
  const padT = 16;
  const padB = 8;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const values = log.map((d) => d.totaalPaginaweergaven);
  const max = Math.max(1, ...values);
  const x = (i) => padL + (log.length === 1 ? innerW / 2 : (i / (log.length - 1)) * innerW);
  const y = (v) => padT + innerH - (v / max) * innerH;

  const points = log.map((d, i) => [x(i), y(d.totaalPaginaweergaven)]);
  const linePath = points.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1][0]},${padT + innerH} L${points[0][0]},${padT + innerH} Z`;
  const dots = points
    .map(
      (p, i) =>
        `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--accent)"><title>${formatDatumKort(log[i].datum)}: ${log[i].totaalPaginaweergaven} paginaweergaven</title></circle>`
    )
    .join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" class="trend-chart" preserveAspectRatio="none" role="img" aria-label="Trend van totale paginaweergaven over tijd">
      <path d="${areaPath}" fill="var(--accent-soft)" stroke="none"></path>
      <path d="${linePath}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
      ${dots}
    </svg>
    <div class="trend-chart-labels">
      <span>${formatDatumKort(log[0].datum)}</span>
      <span>${formatDatumKort(log[log.length - 1].datum)}</span>
    </div>
  `;
}

function renderPerformancePanel(log) {
  const panel = document.getElementById('performancePanel');
  if (!panel) return;
  if (!log || !log.length) {
    panel.classList.add('hidden');
    return;
  }
  const latest = log[log.length - 1];
  const chartHtml =
    log.length >= 2
      ? buildTrendSvg(log)
      : `<div class="trend-chart-empty">Nog te weinig data voor een grafiek — kom over een paar dagen terug.</div>`;

  panel.innerHTML = `
    <div class="performance-header">
      <div class="performance-title">Prestaties — alle content samen</div>
      <div class="performance-sub">SEO-resultaten bouwen op. De meeste content laat na 2-3 maanden de eerste groei zien — vertoningen in Google komen meestal eerder dan clicks.</div>
    </div>
    <div class="performance-stats">
      <div class="stat-tile">
        <div class="stat-value">${latest.totaalPaginaweergaven}</div>
        <div class="stat-label">Paginaweergaven (30d)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-value">${latest.totaalVertoningen}</div>
        <div class="stat-label">Vertoningen (30d)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-value">${latest.totaalClicks}</div>
        <div class="stat-label">Clicks (30d)</div>
      </div>
      <div class="stat-tile stat-tile-activity">
        <div class="stat-value">${latest.blogsGepubliceerd}</div>
        <div class="stat-label">Blogs gepubliceerd</div>
      </div>
      <div class="stat-tile stat-tile-activity">
        <div class="stat-value">${latest.blogsPipeline}</div>
        <div class="stat-label">Blogs in de planning</div>
      </div>
    </div>
    <div class="trend-chart-wrap">${chartHtml}</div>
  `;
  panel.classList.remove('hidden');
}

// Per-blog cijfers op de Prestaties-tab. Bewust strenger dan "status =
// Gepubliceerd": een blog die vandaag net live is gegaan heeft die status al
// wel, maar zijn vertoningen/clicks pas na de eerstvolgende nachtelijke sync.
// Tot die tijd zou hij hier met een rij nullen staan, wat oogt als "doet het
// slecht" terwijl er simpelweg nog geen meting is geweest — dus pas tonen
// zodra er echt een cijfer binnen is (vertoningen niet null).
// Elke regel in topKeywords30d heeft de vorm "keyword — positie X, Y clicks,
// Z vertoningen" (zo geschreven door de dagelijkse n8n-sync). Splitst 'm in
// een keyword-naam en de bijbehorende cijfers voor een nette rij per zoekwoord.
function renderTopKeywords(raw) {
  if (!raw) return '';
  const lines = raw.split('\n').filter(Boolean);
  if (!lines.length) return '';
  const rows = lines
    .map((line) => {
      const [keyword, meta] = line.split(' — ');
      return `
      <div class="keyword-row">
        <span class="keyword-name">${keyword || line}</span>
        ${meta ? `<span class="keyword-meta">${meta}</span>` : ''}
      </div>`;
    })
    .join('');
  return `
    <div class="post-performance-keywords">
      <div class="keywords-label">Rankt op</div>
      ${rows}
    </div>`;
}

function renderPostPerformanceList() {
  const listEl = document.getElementById('postPerformanceList');
  if (!listEl) return;
  if (state.performanceV2Active) return;
  const published = state.items.filter(
    (i) => i.status === state.statusValues.published && i.impressions30d != null
  );
  if (!published.length) {
    listEl.innerHTML = `<div class="empty-state">Nog geen gepubliceerde blog met gemeten data.</div>`;
    return;
  }
  listEl.innerHTML = published
    .map(
      (item) => `
    <div class="post-performance">
      <div class="post-performance-title">${item.titel || '(geen titel)'}</div>
      <div class="post-performance-grid">
        <div class="post-performance-stat"><span class="stat-value-sm">${item.clicks30d ?? '—'}</span><span class="stat-label-sm">Clicks</span></div>
        <div class="post-performance-stat"><span class="stat-value-sm">${item.impressions30d ?? '—'}</span><span class="stat-label-sm">Vertoningen</span></div>
        <div class="post-performance-stat"><span class="stat-value-sm">${item.avgPosition30d != null ? Number(item.avgPosition30d).toFixed(1) : '—'}</span><span class="stat-label-sm">Gem. positie</span></div>
        <div class="post-performance-stat"><span class="stat-value-sm">${item.pageviews30d ?? '—'}</span><span class="stat-label-sm">Paginaweergaven</span></div>
      </div>
      ${renderTopKeywords(item.topKeywords30d)}
      ${item.liveUrl ? `<a href="${item.liveUrl}" target="_blank" rel="noopener" class="post-performance-link">Bekijk live →</a>` : ''}
    </div>
  `
    )
    .join('');
}

// Houdt de adresbalk in sync met de geopende blog, zodat je 'm ook los kunt
// kopiëren/delen, en zodat de vorige/volgende-knoppen van de browser werken.
function updateUrlForSelection() {
  if (!state.clientId || !state.selectedId) return;
  const url = '/' + encodeURIComponent(state.clientId) + '/' + encodeURIComponent(state.selectedId);
  if (location.pathname !== url) {
    // Het adres van het tabblad (#blogs) blijft behouden als er een andere blog wordt gekozen.
    history.pushState({ clientId: state.clientId, itemId: state.selectedId }, '', url + location.hash);
  }
}

window.addEventListener('popstate', () => {
  if (!state.clientId || !state.items.length) return;
  const parts = location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const itemId = parts[1];
  const match = itemId && state.items.find((i) => i.id === itemId);
  if (match) {
    state.selectedId = match.id;
    renderList();
    renderDetail();
  }
});

function renderFilters() {
  const filtersEl = document.getElementById('filters');
  const M = window.BlogsModel;
  const t = M.telPerFilter(state.items, state.statusValues);
  const keuzes = [['alle', 'Alles'], ...(state.reviewEnabled ? [['wacht', 'Wacht op jou']] : []), ['gepland', 'Gepland'], ['live', 'Live']];
  filtersEl.innerHTML = keuzes
    .map(([code, label]) => `<button type="button" class="p-bl-chip ${state.filter === code ? 'actief' : ''}" data-status="${code}">${label}<span>${t[code]}</span></button>`)
    .join('');
  filtersEl.querySelectorAll('.p-bl-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.filter = chip.dataset.status;
      renderFilters();
      renderList();
    });
  });
}

const MAANDEN_NL = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

function maandSleutel(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function maandLabel(sleutel) {
  const [j, m] = sleutel.split('-').map(Number);
  return MAANDEN_NL[m - 1] + ' ' + j;
}

// Past het datumfilter toe op de publicatiedatum van een blog. Blogs zonder
// datum (bijvoorbeeld ideeën) vallen alleen onder "Alle data".
function pastBijDatumFilter(item) {
  const f = state.datumFilter;
  if (f === 'alle') return true;
  const d = parseFlexibeleDatum(item.publicatiedatum);
  if (!d) return false;
  const nu = new Date();
  if (f === '30d') {
    const grens = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() - 30);
    return d >= grens && d <= nu;
  }
  if (f === '90d') {
    const grens = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() - 90);
    return d >= grens && d <= nu;
  }
  if (f === 'jaar') return d.getFullYear() === nu.getFullYear();
  if (f.startsWith('maand:')) return maandSleutel(d) === f.slice(6);
  return true;
}

function isNieuwBlog(item) {
  if (item.status !== state.statusValues.published) return false;
  const d = parseFlexibeleDatum(item.publicatiedatum);
  if (!d) return false;
  const nu = new Date();
  const grens = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() - 7);
  return d >= grens && d <= nu;
}

function renderDateFilters() {
  const el = document.getElementById('dateFilters');
  if (!el) return;
  const periodes = [['alle', 'Alle data'], ['30d', 'Laatste 30 dagen'], ['90d', 'Laatste 90 dagen'], ['jaar', 'Dit jaar']];
  const maanden = [...new Set(state.items.map((i) => parseFlexibeleDatum(i.publicatiedatum)).filter(Boolean).map(maandSleutel))].sort().reverse();
  const opties =
    periodes.map(([code, label]) => `<option value="${code}" ${state.datumFilter === code ? 'selected' : ''}>${label}</option>`).join('') +
    (maanden.length
      ? `<optgroup label="Per maand">${maanden
          .map((m) => `<option value="maand:${m}" ${state.datumFilter === 'maand:' + m ? 'selected' : ''}>${maandLabel(m)}</option>`)
          .join('')}</optgroup>`
      : '');
  const gefilterd = state.filter !== 'alle' || state.datumFilter !== 'alle' || state.searchQuery.trim() !== '';
  el.innerHTML =
    `<label class="filter-field"><span>Periode</span><select class="date-select" id="periodeSelect">${opties}</select></label>` +
    `<label class="filter-field"><span>Volgorde</span><select class="date-select" id="sorteerSelect">` +
    `<option value="komend" ${state.sorteer === 'komend' ? 'selected' : ''}>Komende eerst</option>` +
    `<option value="nieuw" ${state.sorteer === 'nieuw' ? 'selected' : ''}>Nieuwste eerst</option>` +
    `<option value="oud" ${state.sorteer === 'oud' ? 'selected' : ''}>Oudste eerst</option></select></label>` +
    `<div class="filter-meta"><span id="filterAantal"></span>${gefilterd ? '<button type="button" class="filter-reset" id="filterReset">Wis filters</button>' : ''}</div>`;
  document.getElementById('periodeSelect').addEventListener('change', (e) => {
    state.datumFilter = e.target.value;
    renderList();
  });
  document.getElementById('sorteerSelect').addEventListener('change', (e) => {
    state.sorteer = e.target.value;
    renderList();
  });
  const reset = document.getElementById('filterReset');
  if (reset) {
    reset.addEventListener('click', () => {
      state.filter = 'alle';
      state.datumFilter = 'alle';
      state.searchQuery = '';
      const zoek = document.getElementById('searchInput');
      if (zoek) zoek.value = '';
      renderFilters();
      renderList();
    });
  }
  const aantal = document.getElementById('filterAantal');
  if (aantal) aantal.textContent = getFiltered().length + ' van ' + state.items.length + ' blogs';
}

function getFiltered() {
  let items = state.items.filter((i) => window.BlogsModel.pastBijFilter(i, state.filter, state.statusValues));
  items = items.filter(pastBijDatumFilter);
  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (i) => (i.titel || '').toLowerCase().includes(q) || (i.categorie || '').toLowerCase().includes(q) || (i.cluster || '').toLowerCase().includes(q)
    );
  }
  return items;
}

document.getElementById('searchInput')?.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderList();
});

function renderList() {
  renderDateFilters();
  const listEl = document.getElementById('list');
  const filtered = getFiltered();
  const M = window.BlogsModel;
  const titel = document.getElementById('listTitle');
  if (titel) titel.textContent = '';
  const groepen = M.groepeerPerMaand(filtered, state.sorteer, new Date().toISOString().slice(0, 10));
  const rij = (item) => {
    const iso = String(item.publicatiedatum || '').slice(0, 10);
    const heeftDatum = /^\d{4}-\d{2}-\d{2}$/.test(iso);
    const datumVak = heeftDatum
      ? `<div class="p-ov-datum"><b>${Number(iso.slice(8, 10))}</b><span>${escapeHtml(PortaalFormat.datumKort(iso).split(' ')[1] || '')}</span></div>`
      : '<div class="p-ov-datum"><b>–</b><span>&nbsp;</span></div>';
    const tone = M.toonVan(item.status, state.statusValues);
    return `
    <div class="p-bl-rij ${item.id === state.selectedId ? 'geselecteerd' : ''}" data-id="${escapeHtml(item.id)}" role="button" tabindex="0">
      ${datumVak}
      <div class="p-bl-rij-tekst">
        <div class="p-bl-rij-titel">${escapeHtml(item.titel || '(geen titel)')}${isNieuwBlog(item) ? ' <span class="nieuw-label">Nieuw</span>' : ''}</div>
        ${item.cluster || item.vanKlant ? `<div class="p-ov-rij-meta">${item.vanKlant ? '<span class="p-ov-tag">Jouw idee</span>' : ''}${item.cluster ? `<span class="p-ov-tag">${escapeHtml(item.cluster)}</span>` : ''}</div>` : ''}
      </div>
      ${PortaalUI.pil(item.status || '', tone)}
    </div>`;
  };
  listEl.innerHTML =
    groepen
      .map((g) => `<div class="p-bl-maand">${escapeHtml(g.label)}</div>${g.items.map(rij).join('')}`)
      .join('') ||
    `<div class="empty-state">${state.items.length ? 'Geen blogs gevonden met deze filters.' : 'Er staan nog geen blogs. Zodra de planning klaar is, zie je ze hier.'}</div>`;
  const kies = (el) => {
    state.selectedId = el.dataset.id;
    updateUrlForSelection();
    renderList();
    renderDetail();
    if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) {
      const d = document.getElementById('detail');
      if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  listEl.querySelectorAll('.p-bl-rij').forEach((card) => {
    card.addEventListener('click', () => kies(card));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); kies(card); } });
  });
}

// Bij een blog zonder tekst zeggen we wat er gaat gebeuren, geen foutmelding.
function geenTekstBericht(item) {
  const d = String(item.publicatiedatum || '').slice(0, 10);
  const wanneer = /^\d{4}-\d{2}-\d{2}$/.test(d) ? ' rond ' + PortaalFormat.datumLang(d) : '';
  const tekst = item.status === state.statusValues.idea
    ? 'Dit is een idee. Zodra het wordt ingepland, schrijven we de blog en zie je hem hier.'
    : 'Deze blog schrijven wij' + wanneer + '. Je krijgt een mail als hij klaar is voor review.';
  return `<p class="p-bl-nog-niet">${escapeHtml(tekst)}</p>`;
}

async function renderDetail() {
  const detailEl = document.getElementById('detail');
  hideAnnotationPopover();
  annotations = [];
  annotationIdCounter = 0;
  if (!state.selectedId) {
    detailEl.innerHTML = `<div class="empty-state">Selecteer een blog links.</div>`;
    return;
  }
  detailEl.innerHTML = `<div class="empty-state">Laden…</div>`;
  let item;
  try {
    item = await api(`/${state.clientId}/items/${state.selectedId}`);
  } catch (err) {
    detailEl.innerHTML = `<div class="empty-state">${err.message}</div>`;
    return;
  }

  const isReviewStatus = item.status === state.statusValues.review;
  // Een mislukte blog schrijft de interne QA tekst in dit veld. Die is voor ons
  // bedoeld, niet voor de klant. De klant ziet dan een korte, rustige melding.
  const qaTekst = item.status === 'Fout' || /^QA niet gehaald/i.test(String(item.opmerkingenKlant || ''));
  const feedbackBlock = qaTekst
    ? `<div class="feedback-box"><span class="seo-label" style="color:var(--accent);">Even geduld</span>Deze blog is nog niet gelukt. Wij kijken ernaar en laten het je weten. Je hoeft niets te doen.</div>`
    : item.opmerkingenKlant
      ? `<div class="feedback-box"><span class="seo-label" style="color:var(--accent);">Opmerkingen klant</span>${item.opmerkingenKlant}</div>`
      : '';

  // Contentstrategie: waarom dit onderwerp, op basis van welk keyword en
  // welke data. Los van de meetbare resultaten (die staan op de Prestaties-
  // tab) — dit blok laat zien hóe het onderwerp tot stand kwam, dus ook
  // relevant vóór publicatie (Idee/Gepland).
  const strategyRows = [
    item.mainKeyword ? `<div><span class="seo-label">Belangrijkste zoekwoord</span>${escapeHtml(item.mainKeyword)}</div>` : '',
    item.secundaireKeywords ? `<div><span class="seo-label">Andere zoekwoorden</span>${escapeHtml(item.secundaireKeywords)}</div>` : '',
    item.cluster || item.zoekintentie
      ? `<div><span class="seo-label">Onderwerp en wat de lezer zoekt</span>${escapeHtml([item.cluster, item.zoekintentie].filter(Boolean).join(' · '))}</div>`
      : '',
    item.strategieOnderbouwing ? `<div><span class="seo-label">Waarom dit onderwerp</span>${escapeHtml(item.strategieOnderbouwing)}</div>` : ''
  ].join('');
  const strategyBlock = strategyRows ? `<div class="seo-box strategy-box">${strategyRows}</div>` : '';

  // Alleen de beheerder: een mislukte blog na het kiezen van een foto weer in de normale route zetten.
  const vrijgeven = state.alsBeheerder && item.status === 'Fout' && item.wordpressPostId && state.reviewEnabled;
  let actionsBlock = '';
  if (vrijgeven) {
    actionsBlock = `<div class="feedback-box"><span class="seo-label">Alleen voor jou: vrijgeven</span>
      ${item.opmerkingenKlant ? `<p>${escapeHtml(item.opmerkingenKlant)}</p>` : ''}
      <p>Kies eerst een foto hierboven en controleer de blog. Daarna gaat hij naar Ter review en krijgt de klant de gewone mail.</p>
      <button class="btn btn-approve" id="vrijgevenBtn" type="button">Vrijgeven en klant mailen</button></div>`;
  } else if (!state.reviewEnabled) {
    actionsBlock = `<div class="no-review-note">Dit is een leesweergave. Beoordelen is voor jullie niet nodig.</div>`;
  } else if (isReviewStatus) {
    actionsBlock = `
      <div class="actions">
        <button class="btn btn-approve" id="approveBtn">Goedkeuren</button>
        ${item.vanKlant ? '' : '<button class="btn btn-reject" id="rejectToggle">Afwijzen met feedback</button>'}
      </div>
      <p class="goedkeur-uitleg" id="goedkeurUitleg"></p>
      <div class="reject-box" id="rejectBox">
        <p class="reject-hint">Selecteer een stuk tekst hierboven en voeg er een gerichte opmerking aan toe. Algemene opmerkingen kun je hieronder kwijt.</p>
        <div class="annotation-list" id="annotationList"></div>
        <textarea id="rejectText" placeholder="Overige opmerkingen (optioneel)…"></textarea>
        <button class="btn btn-send" id="rejectSend">Feedback versturen</button>
      </div>
    `;
  }

  detailEl.innerHTML = `
    <div class="detail-header">
      <div>
        <h2 class="detail-title">${escapeHtml(item.titel)}</h2>
        <div class="detail-tags">
          ${item.vanKlant ? '<span class="tag">Jouw idee</span>' : ''}
          ${item.categorie ? `<span class="tag">${escapeHtml(item.categorie)}</span>` : ''}
          ${item.publicatiedatum ? `<span class="tag">Publicatiedatum: ${escapeHtml(PortaalFormat.datumLang(item.publicatiedatum) || item.publicatiedatum)}</span>` : ''}
        </div>
      </div>
      ${PortaalUI.pil(item.status || '', window.BlogsModel.toonVan(item.status, state.statusValues))}
    </div>
    <div class="seo-box">
      <div><span class="seo-label">Titel in Google</span>${item.seoTitle || '—'}</div>
      <div><span class="seo-label">Beschrijving in Google</span>${item.seoDescription || '—'}</div>
      <div><span class="seo-label">Knop onder de blog</span>${item.cta || '—'}</div>
    </div>
    ${item.status === state.statusValues.approved ? '<p class="goedgekeurd-melding" id="goedgekeurdMelding" role="status"></p>' : ''}
    <div id="fotoBlok"></div>
    <div id="publicatieBlok"></div>
    ${feedbackBlock}
    ${strategyBlock}
    <div id="tekstBlok"></div>
    <div class="content-body">${item.contentHtml || geenTekstBericht(item)}</div>
    ${actionsBlock}
  `;

  if (window.Goedkeuren) window.Goedkeuren.toon(item, () => api(`/${state.clientId}/items/${item.id}`));
  if (window.Publiceren) window.Publiceren.vulDetail(item, state);
  if (window.BlogFoto) window.BlogFoto.toon(item, api, `/${state.clientId}/items/${item.id}`, state.clientId);
  if (window.BlogTekst) window.BlogTekst.toon(item, api, `/${state.clientId}/items/${item.id}`, () => renderDetail());

  const vrijgevenBtn = document.getElementById('vrijgevenBtn');
  if (vrijgevenBtn) {
    vrijgevenBtn.addEventListener('click', async () => {
      if (!confirm('De klant krijgt nu een mail over deze blog. Doorgaan?')) return;
      vrijgevenBtn.disabled = true;
      try {
        const uit = await api(`/${state.clientId}/items/${item.id}/vrijgeven`, { method: 'POST' });
        alert('De mail gaat naar ' + uit.naar + '.');
        await loadItems();
      } catch (err) {
        alert(err.message);
        vrijgevenBtn.disabled = false;
      }
    });
  }

  const approveBtn = document.getElementById('approveBtn');
  if (approveBtn) {
    approveBtn.addEventListener('click', async () => {
      approveBtn.disabled = true;
      try {
        await api(`/${state.clientId}/items/${item.id}/approve`, { method: 'POST' });
        if (window.Publiceren && window.Publiceren.aanbodNaGoedkeuren) window.Publiceren.aanbodNaGoedkeuren(item.id);
        if (window.Goedkeuren) window.Goedkeuren.netGoedgekeurd(item.id);
        await loadItems();
      } catch (err) {
        alert(err.message);
        approveBtn.disabled = false;
      }
    });
  }
  const rejectToggle = document.getElementById('rejectToggle');
  if (rejectToggle) {
    rejectToggle.addEventListener('click', () => {
      document.getElementById('rejectBox').classList.toggle('open');
    });
  }
  if (document.getElementById('annotationList')) renderAnnotationList();
  const rejectSend = document.getElementById('rejectSend');
  if (rejectSend) {
    rejectSend.addEventListener('click', async () => {
      const general = document.getElementById('rejectText').value.trim();
      const feedback = buildFeedbackText(general);
      if (!feedback) {
        alert('Voeg minstens één opmerking toe — selecteer tekst hierboven, of typ een algemene opmerking.');
        return;
      }
      rejectSend.disabled = true;
      try {
        await api(`/${state.clientId}/items/${item.id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ feedback })
        });
        await loadItems();
      } catch (err) {
        alert(err.message);
        rejectSend.disabled = false;
      }
    });
  }
}

function buildFeedbackText(general) {
  const parts = annotations.map((a) => `Over "${a.quote}": ${a.comment}`);
  if (general) parts.push(general);
  return parts.join('\n\n');
}

function truncateText(str, max) {
  return str.length > max ? str.slice(0, max).trim() + '…' : str;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function renderAnnotationList() {
  const el = document.getElementById('annotationList');
  if (!el) return;
  el.innerHTML = annotations
    .map(
      (a) => `
    <div class="annotation-item">
      <div>
        <p class="annotation-quote">${escapeHtml(truncateText(a.quote, 90))}</p>
        <p class="annotation-comment">${escapeHtml(a.comment)}</p>
      </div>
      <button type="button" class="annotation-remove" data-id="${a.id}" title="Verwijderen">×</button>
    </div>
  `
    )
    .join('');
  el.querySelectorAll('.annotation-remove').forEach((btn) => {
    btn.addEventListener('click', () => removeAnnotation(Number(btn.dataset.id)));
  });
}

function removeAnnotation(id) {
  const idx = annotations.findIndex((a) => a.id === id);
  if (idx === -1) return;
  annotations.splice(idx, 1);
  const mark = document.querySelector(`.review-mark[data-ann-id="${id}"]`);
  if (mark) {
    const parent = mark.parentNode;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  }
  renderAnnotationList();
}

function hideAnnotationPopover() {
  const popover = document.getElementById('annotationPopover');
  if (popover) popover.classList.add('hidden');
  pendingRange = null;
}

function showAnnotationPopover(range) {
  pendingRange = range;
  const popover = document.getElementById('annotationPopover');
  const textEl = document.getElementById('annotationPopoverText');
  textEl.value = '';
  const rect = range.getBoundingClientRect();
  const popW = 260;
  let left = rect.left;
  if (left + popW > window.innerWidth - 12) left = window.innerWidth - popW - 12;
  if (left < 12) left = 12;
  let top = rect.bottom + 8;
  if (top + 150 > window.innerHeight) top = Math.max(12, rect.top - 158);
  popover.style.left = left + 'px';
  popover.style.top = top + 'px';
  popover.classList.remove('hidden');
  textEl.focus();
}

function saveAnnotation() {
  if (!pendingRange) return;
  const comment = document.getElementById('annotationPopoverText').value.trim();
  if (!comment) return;
  const quote = pendingRange.toString().trim();
  const id = ++annotationIdCounter;
  try {
    const mark = document.createElement('mark');
    mark.className = 'review-mark';
    mark.dataset.annId = id;
    mark.title = comment;
    pendingRange.surroundContents(mark);
  } catch (err) {
    // Selectie liep over meerdere elementen heen — opmerking blijft geldig, alleen zonder highlight.
  }
  annotations.push({ id, quote, comment });
  renderAnnotationList();
  hideAnnotationPopover();
  window.getSelection().removeAllRanges();
}

// Eenmalig, globaal: tekstselectie binnen een geopende reject-box toont het
// opmerking-popovertje; klikken buiten het popovertje sluit het weer.
document.addEventListener('mouseup', (e) => {
  const rejectBox = document.getElementById('rejectBox');
  if (!rejectBox || !rejectBox.classList.contains('open')) return;
  const popover = document.getElementById('annotationPopover');
  if (popover.contains(e.target)) return;
  const contentBody = document.querySelector('.content-body');
  if (!contentBody || !contentBody.contains(e.target)) return;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!contentBody.contains(range.commonAncestorContainer) || range.toString().trim() === '') return;
  showAnnotationPopover(range.cloneRange());
});

document.addEventListener('mousedown', (e) => {
  const popover = document.getElementById('annotationPopover');
  if (popover && !popover.classList.contains('hidden') && !popover.contains(e.target)) {
    hideAnnotationPopover();
  }
});

document.getElementById('annotationPopoverCancel')?.addEventListener('click', hideAnnotationPopover);
document.getElementById('annotationPopoverSave')?.addEventListener('click', saveAnnotation);

// Kennisdocument: achtergrondinformatie die de AI spaarzaam gebruikt bij het
// schrijven van blogs (zie src/services/kennisdocument.js). Geladen bij het
// openen van het tabblad, net als Prestaties — geen aparte "vernieuwen"-knop
// nodig, de data is klein en verandert alleen door de klant zelf.
function formatDatumLang(iso) {
  const d = parseFlexibeleDatum(iso);
  if (!d) return '';
  return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Onthoudt de bron van de huidige tekst (bestandsnaam bij upload, of 'Portaal'
// bij handmatig typen), zodat ook na een reload nog te zien is waar de tekst
// vandaan komt — dat was precies het ontbrekende stuk: een upload was na het
// inlezen alleen aan de tekst zelf te zien, niet aan een blijvende bevestiging.
let kennisdocumentBron = '';
let kennisdocumentLaatsteUpload = null;

function formatKennisdocumentUpdated(bijgewerkt, bron) {
  if (!bijgewerkt) return 'Nog niet ingevuld.';
  const bronSuffix = bron && bron !== 'Portaal' ? ` \u2014 ${bron}` : '';
  return `Laatst bijgewerkt: ${formatDatumLang(bijgewerkt)}${bronSuffix}`;
}

const KD_ICOON_BESTAND = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/></svg>';
const KD_ICOON_OOG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

let kennisdocumentBijgewerkt = '';
let kennisdocumentOpgeslagenTekst = '';

function kdBestandsnaam(bron) {
  if (bron && bron.startsWith('Ge\u00fcpload: ')) return bron.slice('Ge\u00fcpload: '.length);
  return '';
}

// Toont het huidige kennisdocument als een rij in de tabel (zelfde opzet als
// een bestandenlijst) en laat de tekst via het oog-icoon openen of sluiten.
function renderKennisTabel() {
  const body = document.getElementById('kdTabelBody');
  const textEl = document.getElementById('kennisdocumentText');
  const editor = document.getElementById('kdEditor');
  if (!body || !textEl) return;
  const tekst = textEl.value.trim();
  if (!tekst) {
    body.innerHTML = '<tr><td colspan="5" class="kd-leeg">Nog geen kennisdocument. Sleep een bestand in het vak hierboven, of typ de tekst zelf.</td></tr>';
    if (editor) editor.classList.remove('hidden');
    return;
  }
  const bestand = kennisdocumentLaatsteUpload || kdBestandsnaam(kennisdocumentBron);
  const naam = bestand || 'Kennisdocument';
  const ext = (bestand.split('.').pop() || '').toLowerCase();
  const type = bestand ? ({ pdf: 'PDF', docx: 'Word', txt: 'Tekst', md: 'Tekst' }[ext] || 'Bestand') : 'Getypt';
  const woorden = tekst.split(/\s+/).length;
  const nietOpgeslagen = kennisdocumentLaatsteUpload || textEl.value !== kennisdocumentOpgeslagenTekst;
  const datum = nietOpgeslagen ? '<span class="kd-badge">Nog niet opgeslagen</span>' : (kennisdocumentBijgewerkt ? formatDatumLang(kennisdocumentBijgewerkt) : '');
  const open = editor && !editor.classList.contains('hidden');
  body.innerHTML = `<tr>
    <td class="kd-naam">${escapeHtml(naam)}</td>
    <td class="kd-icoon" title="${type}">${KD_ICOON_BESTAND}<span class="kd-type">${type}</span></td>
    <td class="kd-datum">${datum}</td>
    <td class="kd-datum">${woorden.toLocaleString('nl-NL')} woorden</td>
    <td class="kd-actie"><button type="button" class="kd-oog ${open ? 'actief' : ''}" id="kdOogBtn" aria-label="Tekst bekijken of bewerken" title="Tekst bekijken of bewerken">${KD_ICOON_OOG}<span class="kd-type">${open ? 'Verberg tekst' : 'Bekijk tekst'}</span></button></td>
  </tr>`;
  document.getElementById('kdOogBtn').addEventListener('click', () => {
    editor.classList.toggle('hidden');
    renderKennisTabel();
  });
}

async function loadKennisdocument() {
  const textEl = document.getElementById('kennisdocumentText');
  const updatedEl = document.getElementById('kennisdocumentUpdated');
  const errorEl = document.getElementById('kennisdocumentError');
  const statusEl = document.getElementById('kennisdocumentUploadStatus');
  if (!textEl) return;
  errorEl.textContent = '';
  if (statusEl) { statusEl.textContent = ''; statusEl.className = 'kennisdocument-status'; }
  kennisdocumentLaatsteUpload = null;
  try {
    const data = await api(`/${state.clientId}/kennisdocument`);
    textEl.value = data.tekst || '';
    kennisdocumentBron = data.bron || '';
    kennisdocumentBijgewerkt = data.bijgewerkt || '';
    kennisdocumentOpgeslagenTekst = textEl.value;
    updatedEl.textContent = formatKennisdocumentUpdated(data.bijgewerkt, data.bron);
    document.getElementById('kdEditor')?.classList.add('hidden');
    renderKennisTabel();
  } catch (err) {
    errorEl.textContent = err.message;
  }
}

document.getElementById('kennisdocumentSaveBtn')?.addEventListener('click', async () => {
  const btn = document.getElementById('kennisdocumentSaveBtn');
  const textEl = document.getElementById('kennisdocumentText');
  const updatedEl = document.getElementById('kennisdocumentUpdated');
  const errorEl = document.getElementById('kennisdocumentError');
  errorEl.textContent = '';
  btn.disabled = true;
  const origLabel = btn.textContent;
  btn.textContent = 'Opslaan…';
  try {
    const bronTeSturen = kennisdocumentLaatsteUpload
      ? `Geüpload: ${kennisdocumentLaatsteUpload}`
      : (kennisdocumentBron && kennisdocumentBron !== 'Portaal' ? kennisdocumentBron : undefined);
    const data = await api(`/${state.clientId}/kennisdocument`, {
      method: 'POST',
      body: JSON.stringify({ tekst: textEl.value, ...(bronTeSturen ? { bron: bronTeSturen } : {}) })
    });
    kennisdocumentBron = data.bron || bronTeSturen || 'Portaal';
    kennisdocumentLaatsteUpload = null;
    kennisdocumentBijgewerkt = data.bijgewerkt || '';
    kennisdocumentOpgeslagenTekst = textEl.value;
    updatedEl.textContent = formatKennisdocumentUpdated(data.bijgewerkt, kennisdocumentBron);
    renderKennisTabel();
  } catch (err) {
    errorEl.textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = origLabel;
  }
});

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result || '';
      resolve(result.toString().split(',')[1] || '');
    };
    reader.onerror = () => reject(new Error('Bestand kon niet worden gelezen.'));
    reader.readAsDataURL(file);
  });
}

document.getElementById('kennisdocumentText')?.addEventListener('input', () => renderKennisTabel());

// Slepen van een bestand op het vak werkt hetzelfde als klikken en kiezen.
(function () {
  const zone = document.getElementById('kdDropzone');
  const input = document.getElementById('kennisdocumentFile');
  if (!zone || !input) return;
  ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('sleep'); }));
  ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('sleep'); }));
  zone.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    const dt = new DataTransfer();
    dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
  });
})();

document.getElementById('kennisdocumentFile')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('kennisdocumentUploadStatus');
  const errorEl = document.getElementById('kennisdocumentError');
  const textEl = document.getElementById('kennisdocumentText');
  errorEl.textContent = '';
  statusEl.className = 'kennisdocument-status';
  statusEl.textContent = `Bezig met inlezen van "${file.name}"…`;
  try {
    const dataBase64 = await readFileAsBase64(file);
    const data = await api(`/${state.clientId}/kennisdocument/extract`, {
      method: 'POST',
      body: JSON.stringify({ filename: file.name, contentType: file.type, dataBase64 })
    });
    textEl.value = data.tekst;
    kennisdocumentLaatsteUpload = file.name;
    statusEl.className = 'kennisdocument-status kennisdocument-status-success';
    statusEl.textContent = `✓ "${file.name}" is ingelezen. Controleer de tekst hieronder en klik op Opslaan om 'm te bewaren.`;
    document.getElementById('kdEditor')?.classList.remove('hidden');
    renderKennisTabel();
  } catch (err) {
    statusEl.className = 'kennisdocument-status';
    statusEl.textContent = '';
    errorEl.textContent = err.message;
  } finally {
    e.target.value = '';
  }
});

// "Idee aandragen": geeft de klant zelf een manier om een onderwerp aan te
// dragen. Komt gewoon als normaal "Idee" in de Notion-planning terecht, dus
// geen aparte flow nodig — het portaal toont het straks vanzelf zodra het
// verder de pijplijn ingaat.
function openIdeaModal() {
  const modal = document.getElementById('ideaModal');
  if (!modal) return;
  document.getElementById('ideaForm').reset();
  document.getElementById('ideaError').textContent = '';
  document.getElementById('ideaSuccess').classList.add('hidden');
  document.getElementById('ideaForm').classList.remove('hidden');
  modal.classList.remove('hidden');
  document.getElementById('ideaTitel').focus();
}

function closeIdeaModal() {
  document.getElementById('ideaModal')?.classList.add('hidden');
}

// Ideeën gaan via de Bloggenerator: daar worden feiten, dag en tegoed gecontroleerd.
document.getElementById('newIdeaBtn')?.addEventListener('click', () => window.switchTab('ideeblog'));
document.getElementById('ideaCancelBtn')?.addEventListener('click', closeIdeaModal);
document.getElementById('ideaModal')?.addEventListener('mousedown', (e) => {
  if (e.target.id === 'ideaModal') closeIdeaModal();
});

document.getElementById('ideaForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const titel = document.getElementById('ideaTitel').value.trim();
  const hoofdkeyword = document.getElementById('ideaKeyword').value.trim();
  const toelichting = document.getElementById('ideaToelichting').value.trim();
  const errorEl = document.getElementById('ideaError');
  const submitBtn = document.getElementById('ideaSubmitBtn');
  errorEl.textContent = '';
  if (!titel) {
    errorEl.textContent = 'Vul een onderwerp of titel in.';
    return;
  }
  submitBtn.disabled = true;
  try {
    await api(`/${state.clientId}/ideas`, {
      method: 'POST',
      body: JSON.stringify({ titel, hoofdkeyword, toelichting })
    });
    document.getElementById('ideaForm').classList.add('hidden');
    document.getElementById('ideaSuccess').classList.remove('hidden');
    await loadItems();
    setTimeout(closeIdeaModal, 1400);
  } catch (err) {
    errorEl.textContent = err.message;
  } finally {
    submitBtn.disabled = false;
  }
});

init();
