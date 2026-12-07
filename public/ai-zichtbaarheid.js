// AI zichtbaarheid-tabblad: hoe vaak ChatGPT en Gemini het merk van de klant
// noemen. Toont alleen het eigen merk. Data en regels staan in
// src/services/aiZichtbaarheid.js, hier wordt alleen getekend.
(function () {
  let clientId = '';
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function apiAi(pad) {
    const res = await fetch('/api' + pad, { headers: { 'Content-Type': 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Er ging iets mis.');
    return data;
  }

  function verschilTekst(v) {
    if (!v || v.soort === 'geen') return '';
    if (v.soort === 'schommeling') return 'Binnen normale schommeling';
    if (v.soort === 'meer') return `${v.aantal} keer vaker genoemd dan verwacht op basis van de vorige meting`;
    return `${v.aantal} keer minder genoemd dan verwacht op basis van de vorige meting`;
  }

  function verschilKlasse(v) {
    if (v && v.soort === 'meer') return 'ai-verschil ai-omhoog';
    if (v && v.soort === 'minder') return 'ai-verschil ai-omlaag';
    return 'ai-verschil';
  }

  const F = () => window.PortaalFormat;
  const U = () => window.PortaalUI;
  let toonAlleVragen = false;

  const V = () => window.PortaalVerhaal;

  // Onderwerpen als kaarten met twee balkjes: ChatGPT en Gemini naast elkaar, geen herhaling van tegels.
  function onderwerpStats(clusters) {
    const duo = (naam, c) => {
      if (!c || !c.antwoorden) return '<div class="v-duo-rij"><span>' + naam + '</span><span class="v-duo-leeg">Geen data</span></div>';
      const pct = (c.genoemd / c.antwoorden) * 100;
      return '<div class="v-duo-rij"><span>' + naam + '</span>' + V().balk(pct, naam + ' ' + F().procent(pct)) + '<b>' + esc(F().procent(pct)) + '</b><small>' + c.genoemd + ' van ' + c.antwoorden + '</small></div>';
    };
    return clusters.map((c) => {
      const antwoorden = ['chatgpt', 'gemini'].reduce((t, k) => t + ((c.platformen[k] && c.platformen[k].antwoorden) || 0), 0);
      const genoemd = ['chatgpt', 'gemini'].reduce((t, k) => t + ((c.platformen[k] && c.platformen[k].genoemd) || 0), 0);
      const pct = antwoorden ? (genoemd / antwoorden) * 100 : 0;
      return V().stat({ label: c.naam, waarde: F().procent(pct), tel: Math.round(pct), eenheid: 'genoemd', inhoud: '<div class="v-duo">' + duo('ChatGPT', c.platformen.chatgpt) + duo('Gemini', c.platformen.gemini) + '</div>' });
    }).join('');
  }

  // Wat leverde AI op: bezoeken via AI assistenten en de aanvragen of boekingen daarin. Nooit een kale nul.
  function opbrengstHtml(c) {
    const woorden = (c && c.woorden) || { lead: ['aanvraag', 'aanvragen'], boeking: ['boeking', 'boekingen'] };
    const a = c && c.ai;
    if (!a) {
      return U().legeStand({ soort: 'wacht', titel: 'De meting van AI bezoekers loopt nog niet', tekst: 'Zodra die aan staat, zie je hier hoeveel mensen via een AI assistent op de site kwamen en wat zij deden.' });
    }
    const delen = [];
    if (a.leads) delen.push(F().getal(a.leads) + ' ' + (a.leads === 1 ? woorden.lead[0] : woorden.lead[1]));
    if (a.boekingen) delen.push(F().getal(a.boekingen) + ' ' + (a.boekingen === 1 ? woorden.boeking[0] : woorden.boeking[1]));
    const aanvragen = (a.leads || 0) + (a.boekingen || 0);
    const bron = a.bronnen && a.bronnen.length ? 'Vooral via ' + a.bronnen.slice(0, 3).map((b) => b.bron).join(', ') : '';
    return V().raster(
      V().stat({ label: 'Bezoeken via AI assistenten', info: 'Bezoeken aan de hele website van mensen die via een AI assistent zoals ChatGPT of Gemini kwamen. Gemeten in Google Analytics, laatste 28 dagen.', leeg: !a.sessies, waarde: F().getal(a.sessies), tel: a.sessies, tekst: a.sessies ? 'In de laatste 28 dagen' + (a.sessiesBlogs != null ? ', waarvan ' + F().getal(a.sessiesBlogs) + ' op een blog' : '') : 'Zodra iemand via een AI assistent op de site komt, zie je het hier.', extra: bron }) +
      V().stat({ label: 'Aanvraag of boeking in die bezoeken', info: 'Hoeveel van die bezoeken eindigden in een aanvraag of boeking. Het zijn gemeten cijfers, geen schatting.', leeg: !aanvragen, waarde: delen.join(' en '), tel: aanvragen && delen.length === 1 ? aanvragen : null, tekst: aanvragen ? 'In bezoeken die via een AI assistent begonnen' : 'Zodra een bezoeker via AI een aanvraag of boeking doet, zie je het hier.' }), '2') +
      V().uitleg({ titel: 'Hoe zien we dat', inhoud: '<p>Een AI assistent noemt jullie merk of website, een lezer klikt door en komt op de site. Dat zie je hierboven. Mensen die jullie naam alleen onthouden en later zelf zoeken, tellen hier niet mee.</p>' });
  }

  function trendBlok(trend, reeks, laatsteControle, google) {
    if (!trend.length) return '';
    const rijen = trend.map((w) => {
      const balk = (p) => {
        const d = w.platformen[p];
        const pct = d.antwoorden ? Math.round((d.genoemd / d.antwoorden) * 100) : 0;
        return `<div class="ai-balk-rij"><span class="ai-balk-naam">${p === 'chatgpt' ? 'ChatGPT' : 'Gemini'}</span><span class="ai-balk"><span class="ai-balk-vul" style="width:${pct}%"></span></span><span class="ai-balk-waarde">${pct}%</span></div>`;
      };
      const markering = w.kernVervangen ? `<div class="ai-markering">Vanaf deze week ${w.kernVervangen === 1 ? 'is 1 vaste vraag' : `zijn ${w.kernVervangen} vaste vragen`} vervangen. Vergelijk met eerdere weken daarom met enige voorzichtigheid.</div>` : (w.kernUitgebreid ? `<div class="ai-markering">Vanaf deze week meten we ${w.kernUitgebreid === 1 ? '1 vaste vraag' : `${w.kernUitgebreid} vaste vragen`} meer. Daarmee dekken we meer onderwerpen. Vergelijk met eerdere weken daarom met enige voorzichtigheid.</div>` : '');
      const gw = google && google.status === 'ok' ? (google.trend || []).find((x) => x.weekStart === w.weekStart) : null;
      const googleBalk = gw && gw.metOverzicht
        ? (() => { const pct = Math.round((gw.genoemd / gw.metOverzicht) * 100); return `<div class="ai-balk-rij"><span class="ai-balk-naam">Google</span><span class="ai-balk"><span class="ai-balk-vul" style="width:${pct}%"></span></span><span class="ai-balk-waarde">${pct}%</span></div>`; })()
        : '';
      return `<div class="ai-trend-week"><div class="ai-trend-label">${esc(w.label)}</div>${balk('chatgpt')}${balk('gemini')}${googleBalk}${markering}</div>`;
    }).join('');
    const basis = reeks === 'kern'
      ? 'Dit verloop is gebaseerd op een vaste set kernvragen, zodat de weken goed vergelijkbaar zijn. Elk kwartaal controleren wij of die vragen nog bij jullie aanbod en de zoekopdrachten passen.'
      : '';
    const controle = reeks === 'kern' && laatsteControle ? ` Laatste controle van de kernvragen: ${esc(F().datumLang(laatsteControle))}.` : '';
    return U().kaart({ titel: 'Verloop per week', uitleg: 'Het percentage antwoorden waarin jullie merk genoemd wordt. Kijk vooral naar de richting over meerdere weken.', inhoud: (basis || controle ? `<p class="ai-uitleg">${esc(basis)}${controle}</p>` : '') + rijen });
  }

  function kansenBlok(kansen) {
    if (!kansen || !kansen.length) return '';
    const label = { hoog: 'Hoge prioriteit', middel: 'Middelhoge prioriteit', laag: 'Lage prioriteit' };
    const items = kansen.map((k) => `<div class="pv-kans">
      <div class="pv-kans-tags"><span class="pv-tag pv-tag-${esc(k.prioriteit)}">${esc(label[k.prioriteit] || 'Prioriteit')}</span></div>
      <div class="pv-ins-titel">${esc(k.signaal)}</div>
      ${k.waarom ? `<div class="pv-ins-tekst">${esc(k.waarom)}</div>` : ''}
      ${k.actie ? `<div class="pv-ins-actie">Wat wij doen: ${esc(k.actie)}</div>` : ''}
      ${k.onderbouwing ? `<details class="pv-onderbouwing"><summary>Onderbouwing</summary><div class="pv-ins-tekst">${esc(k.onderbouwing)}</div></details>` : ''}
    </div>`).join('');
    return V().inklap({ titel: 'Kansen voor AI zichtbaarheid', aantal: kansen.length, open: kansen.length <= 2, uitleg: 'Signalen uit de meting waar wij mee aan de slag gaan.', inhoud: items + '<div class="pv-muted pv-kans-noot">Dit zijn signalen uit de meting, geen garanties. AI antwoorden verschillen van keer tot keer.</div>' });
  }

  // Kansen per vraag: per vraag zonder vermelding de pagina van de site die erbij past.
  function vraagKansenBlok(kansen) {
    if (!kansen || !kansen.length) return '';
    return '<div id="aiVraagKansen">' + V().inklap({
      titel: 'Kansen per vraag',
      aantal: kansen.length,
      uitleg: 'Vragen waarbij AI jullie merk niet noemt. Daarbij zie je welke pagina op jullie site bij het onderwerp past.',
      inhoud: A().vraagKansenHtml(kansen) + '<div class="pv-muted pv-kans-noot">Dit zijn signalen uit de meting, geen garanties. De pagina is gekozen op onderwerp. We hebben nog niet gecontroleerd of het antwoord al in de pagina staat.</div>'
    }) + '</div>';
  }

  function urlBlok(urls) {
    if (!urls.length) return '';
    const lijst = urls.map((u) => `<li><a href="${esc(u.url)}" target="_blank" rel="noopener noreferrer">${esc(u.url.replace(/^https?:\/\//, ''))}</a> <span class="ai-klein">${u.aantal} keer</span></li>`).join('');
    return U().kaart({ titel: 'Pagina’s die de AI gebruikt', uitleg: 'Deze pagina’s van jullie website zijn als bron aangehaald in de antwoorden.', inhoud: `<ul class="ai-lijst">${lijst}</ul>` });
  }

  function stip(p) {
    if (!p || !p.metingen) return '<span class="ai-cel"><span class="ai-stip ai-stip-leeg" title="Geen meting"></span></span>';
    const goed = p.genoemd > 0;
    const tekst = p.metingen > 1 ? `${p.genoemd} van ${p.metingen}` : (goed ? 'ja' : 'nee');
    return `<span class="ai-cel"><span class="ai-stip${goed ? ' ai-stip-ja' : ''}"></span><span class="ai-klein">${esc(tekst)}</span></span>`;
  }

  function bronCel(v) {
    const n = (v.chatgpt.geciteerd || 0) + (v.gemini.geciteerd || 0);
    if (!n) return '<span class="ai-nvt">geen</span>';
    const url = v.urls[0];
    return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48))}</a>` : `${n} keer`;
  }

  // Google als derde ring naast ChatGPT en Gemini. Het percentage is: bij hoeveel van de AI overzichten
  // die Google toonde staat jullie merk erin. Google toont niet bij elke zoekopdracht een overzicht.
  function googleRing(google) {
    const info = 'Wij stellen elke maandag dezelfde zoekopdrachten ook aan Google. Google toont niet bij elke zoekopdracht een eigen AI overzicht. Dit is het percentage van die overzichten waarin jullie merk genoemd wordt. In het totaal hierboven tellen alleen ChatGPT en Gemini mee.';
    if (google && google.status === 'ok' && google.nu && google.nu.metOverzicht) {
      const n = google.nu;
      const pct = (n.genoemd / n.metOverzicht) * 100;
      return V().ring(pct, 'Google AI', n.genoemd + ' van de ' + n.metOverzicht + ' AI overzichten. Google toonde er een bij ' + n.metOverzicht + ' van ' + n.vragen + ' zoekopdrachten', info);
    }
    const sub = google && google.status === 'ok'
      ? 'Google toonde deze week bij geen enkele van onze zoekopdrachten een AI overzicht'
      : 'Elke maandag meten wij ook wat Google zelf als AI antwoord toont. De eerste meting volgt';
    return '<div class="v-ring v-ring-wacht v-in" data-v-tilt><svg viewBox="0 0 100 100" role="img" aria-label="Google AI: nog geen meting"><circle class="v-ring-baan" cx="50" cy="50" r="42" fill="none" stroke-width="9"/><text x="50" y="56" text-anchor="middle" style="font-size:15px">Straks</text></svg><b>Google AI' + (U() ? U().infoKnop(info, 'Google AI') : '') + '</b><span>' + esc(sub) + '</span></div>';
  }

  // Google AI Overviews: apart van ChatGPT en Gemini, want Google toont niet bij elke zoekopdracht een overzicht.
  function googleBlok(data) {
    if (!data || data.status !== 'ok' || !data.nu) return '';
    const n = data.nu;
    const v = data.vorige;
    const stuk = (waarde, tekst) => `<div class="ai-g-stuk"><strong>${esc(waarde)}</strong><span>${esc(tekst)}</span></div>`;
    const tegels = '<div class="ai-g-rij">' +
      stuk(n.metOverzicht + ' van ' + n.vragen, 'zoekopdrachten waar Google een AI overzicht toont') +
      stuk(String(n.genoemd), n.metOverzicht ? 'overzichten waarin jullie merk staat' : 'overzichten met jullie merk') +
      stuk(String(n.geciteerd), 'overzichten met jullie website als bron') + '</div>';
    let vergelijk = '';
    if (v && v.metOverzicht) vergelijk = `<p class="ai-voet">Vorige meting (${esc(v.label)}): ${v.metOverzicht} overzichten, jullie merk stond in ${v.genoemd}.</p>`;
    // Alle zoekopdrachten, ook die zonder AI overzicht. Vragen met vermelding staan bovenaan, de rest rustiger eronder.
    const lijst = data.vragen || [];
    const bronLink = (x) => (x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48))}</a>` : '<span class="ai-nvt">geen</span>');
    const rij = (x) => {
      const vermeld = x.genoemd || x.geciteerd;
      const rest = x.overzicht
        ? `<td class="ai-kol">${x.genoemd ? stip({ genoemd: 1, metingen: 1 }) : '<span class="ai-nvt">nee</span>'}</td><td class="ai-kol-bron">${bronLink(x)}</td>`
        : '<td class="ai-kol ai-nvt" colspan="2">Google toonde geen AI overzicht</td>';
      return `<tr class="${vermeld ? '' : 'ai-rij-zwak'}"><td>${esc(x.vraag)}</td>${rest}</tr>`;
    };
    const tabel = lijst.length
      ? `<div class="ai-tabel-wrap"><table class="ai-tabel"><thead><tr><th>Zoekopdracht aan Google</th><th class="ai-kol">Merk genoemd</th><th class="ai-kol-bron">Website als bron</th></tr></thead><tbody>${lijst.map(rij).join('')}</tbody></table></div>`
      : '';
    const uitleg = `Google toont niet bij elke zoekopdracht een AI overzicht. Daarom tellen we apart: bij hoeveel zoekopdrachten er een overzicht staat, en of jullie daarin voorkomen. ${esc(data.week.label)}.`;
    return U().kaart({ titel: 'Google AI Overviews', uitleg, inhoud: tegels + vergelijk + tabel });
  }

  // Wat er bewoog ten opzichte van de week ervoor. Alleen feiten, geen oorzaak.
  function bewegingenBlok(data) {
    const b = data.bewegingen;
    if (!b || !b.vergelijkbaar) return '';
    if (!b.nieuw.length && !b.nieuweVragen.length && !b.weg.length) return '';
    const MAX = 5;
    const regel = (v, extra) => `<li><button type="button" class="ai-vraag-knop" data-ai-vraag="${esc(v.id)}">${esc(v.vraag)}<span class="ai-vraag-lees">${esc(extra)}</span></button></li>`;
    const groep = (titel, items, extra) => {
      if (!items.length) return '';
      const rest = items.length - MAX;
      return `<h4 class="ai-beweeg-titel">${esc(titel)} (${items.length})</h4><ul class="ai-beweeg-lijst">${items.slice(0, MAX).map((v) => regel(v, extra(v))).join('')}</ul>${rest > 0 ? `<p class="ai-voet">En nog ${rest} meer in de tabel hieronder.</p>` : ''}`;
    };
    const plat = (v) => (v.platformen.length ? 'Genoemd door ' + v.platformen.join(' en ') : 'Lees het antwoord');
    const inhoud =
      groep('Nu wel genoemd', b.nieuw, plat) +
      groep('Nieuwe vragen met vermelding', b.nieuweVragen, plat) +
      groep('Niet meer genoemd', b.weg, () => 'Lees het antwoord');
    const uitleg = `Vergeleken met de meting van ${b.vorigeLabel}. Een AI geeft niet elke keer hetzelfde antwoord, dus een enkele wisseling kan toeval zijn. Let op wat er over meerdere weken terugkomt.` + (b.blijft ? ` Bij ${b.blijft} vragen werd jullie merk in beide weken genoemd.` : '');
    return U().kaart({ titel: 'Wat er bewoog', uitleg, inhoud });
  }

  function vragenBlok(data) {
    const markt = data.clusterSoort === 'markt';
    const lijst = data.vragen || [];
    if (!lijst.length) return '';
    const genoemd = (v) => v.chatgpt.genoemd + v.gemini.genoemd > 0;
    const met = lijst.filter(genoemd);
    const zonder = lijst.length - met.length;
    const getoond = toonAlleVragen ? lijst : met;
    const rij = (v) => `<tr class="${genoemd(v) ? '' : 'ai-rij-zwak'}"><td><button type="button" class="ai-vraag-knop" data-ai-vraag="${esc(v.id)}">${esc(v.vraag)}<span class="ai-vraag-lees">Lees het antwoord</span></button></td>${markt ? `<td class="ai-kol">${esc(v.onderwerp)}</td>` : ''}<td class="ai-kol">${stip(v.chatgpt)}</td><td class="ai-kol">${stip(v.gemini)}</td><td class="ai-kol-bron">${bronCel(v)}</td></tr>`;
    const tabel = getoond.length
      ? `<div class="ai-tabel-wrap"><table class="ai-tabel"><thead><tr><th>Vraag</th>${markt ? '<th class="ai-kol">Markt</th>' : ''}<th class="ai-kol">ChatGPT</th><th class="ai-kol">Gemini</th><th class="ai-kol-bron">Website als bron</th></tr></thead><tbody>${getoond.map(rij).join('')}</tbody></table></div>`
      : U().legeStand({ soort: 'wacht', titel: 'Nog bij geen enkele vraag genoemd', tekst: 'Zodra jullie merk in een antwoord staat, zie je de vraag hier.' });
    const knop = zonder > 0 ? `<button type="button" class="pv-toggle" id="aiVragenAlle">${toonAlleVragen ? 'Verberg de vragen zonder vermelding' : `Toon ook de vragen zonder vermelding (${zonder})`}</button>` : '';
    return U().kaart({ titel: 'Per vraag', uitleg: `Bij ${met.length} van de ${lijst.length} vragen werd jullie merk genoemd in de ${data.week.label}. Een groene stip betekent dat het merk in het antwoord stond. Klik op een vraag om het antwoord van de AI te lezen.`, inhoud: tabel + knop });
  }

  // Venster met het antwoord van de AI op een vraag (rechts, zelfde opbouw als het paneel bij Pagina's).
  const antw = { data: null, keuze: null, terugFocus: null, bezig: '' };
  const A = () => window.AiAntwoord;

  function sluitAntwoord() {
    const v = el('aiAntwoord');
    if (v) v.remove();
    if (!document.querySelector('.pa-paneel-achter')) document.body.classList.remove('rp-viewer-open');
    antw.bezig = '';
    const terug = antw.terugFocus;
    antw.terugFocus = null;
    if (terug && document.contains(terug)) terug.focus();
  }

  function tekenAntwoordBody() {
    const body = el('aiAntwoordBody');
    if (body && antw.data) body.innerHTML = A().antwoordHtml(antw.data, antw.keuze) + '<p class="ai-antw-voet">Dit is het antwoord zoals de AI het gaf op onze meetvraag. Antwoorden verschillen van keer tot keer. Andere bedrijven in het antwoord zijn door de AI genoemd, niet door ons.</p>';
  }

  async function openAntwoord(id, bron) {
    sluitAntwoord();
    antw.terugFocus = bron || document.activeElement;
    antw.bezig = id;
    antw.data = null;
    document.body.insertAdjacentHTML('beforeend', `<div class="pa-paneel-achter" id="aiAntwoord"><aside class="pa-paneel ai-antw-paneel" role="dialog" aria-modal="true" aria-labelledby="aiAntwoordTitel"><div class="pa-paneel-kop"><div><span class="ai-antw-label">Antwoord wordt geladen</span><h2 id="aiAntwoordTitel">${esc(bron ? (bron.getAttribute('data-ai-titel') || bron.firstChild.textContent) : '')}</h2></div><button type="button" class="rp-icoonknop" data-ai-sluit aria-label="Sluiten"><svg class="p-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="pa-paneel-body">${U().laden([{ breedte: '60%', hoogte: 18 }, { breedte: '100%', hoogte: 220 }])}</div></aside></div>`);
    document.body.classList.add('rp-viewer-open');
    const v = el('aiAntwoord');
    v.addEventListener('click', (e) => {
      if (e.target === v || e.target.closest('[data-ai-sluit]')) { sluitAntwoord(); return; }
      const pf = e.target.closest('[data-ai-platform]');
      if (pf) { antw.keuze = { platform: pf.getAttribute('data-ai-platform'), run: 0 }; tekenAntwoordBody(); const k = v.querySelector(`[data-ai-platform="${antw.keuze.platform}"]`); if (k) k.focus(); return; }
      const run = e.target.closest('[data-ai-run]');
      if (run) { antw.keuze = { ...antw.keuze, run: Number(run.getAttribute('data-ai-run')) || 0 }; tekenAntwoordBody(); const k = v.querySelector(`[data-ai-run="${antw.keuze.run}"]`); if (k) k.focus(); }
    });
    v.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); sluitAntwoord(); return; }
      if (e.key !== 'Tab') return;
      const knoppen = Array.from(v.querySelectorAll('a[href], button'));
      if (!knoppen.length) return;
      if (e.shiftKey && document.activeElement === knoppen[0]) { e.preventDefault(); knoppen[knoppen.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === knoppen[knoppen.length - 1]) { e.preventDefault(); knoppen[0].focus(); }
    });
    const sluit = v.querySelector('[data-ai-sluit]');
    if (sluit) sluit.focus();
    try {
      const data = await apiAi(`/${clientId}/ai-zichtbaarheid/vragen/${encodeURIComponent(id)}`);
      if (antw.bezig !== id || !el('aiAntwoord')) return;
      if (data.status !== 'ok') throw new Error('leeg');
      antw.data = data;
      antw.keuze = A().startKeuze(data);
      v.querySelector('.pa-paneel').innerHTML = A().vensterHtml(data, antw.keuze);
      const k = v.querySelector('[data-ai-sluit]');
      if (k) k.focus();
    } catch (err) {
      if (antw.bezig !== id || !el('aiAntwoord')) return;
      const body = v.querySelector('.pa-paneel-body');
      if (body) body.innerHTML = U().foutStand({ titel: 'Dit antwoord laadt even niet', tekst: 'Probeer het straks opnieuw.' });
    }
  }

  function googleLeeg() {
    return U().kaart({ titel: 'Google AI Overviews', inhoud: U().legeStand({ soort: 'wacht', titel: 'De eerste Google meting volgt', tekst: 'Google toont boven de zoekresultaten steeds vaker een eigen AI antwoord. Elke maandag stellen wij jullie belangrijkste vragen ook aan Google. Zodra de eerste meting binnen is, zie je hier bij hoeveel zoekopdrachten Google een AI antwoord toont, en of jullie merk en website daarin staan.' }) });
  }

  // Bronnen die AI aanhaalt en wat wij ermee doen. Altijd zichtbaar, ook zonder data.
  function bronnenBlok(b) {
    if (!b || b.beschikbaar === false || b.status === 'leeg') {
      return U().legeStand({ soort: 'wacht', titel: 'Wij brengen in kaart welke bronnen AI gebruikt', tekst: 'AI haalt bij elk antwoord websites aan. Zodra er genoeg metingen zijn, zie je hier welke overzichtssites en platforms AI aanhaalt en bij welke vragen.' });
    }
    const link = (domein, url) => `<a href="${esc(url || 'https://' + domein)}" target="_blank" rel="noopener noreferrer">${esc(domein)}</a>`;
    const vraagRegel = (v) => `<li>${esc(v.vraag)}${v.statusTekst ? `<span class="pv-bron-status pv-bron-status-${esc(v.status)}">${esc(v.statusTekst)}</span>` : ''}</li>`;
    const items = (b.kansen || []).map((k) => `<div class="pv-kans">
      <div class="pv-kans-tags"><span class="pv-tag pv-tag-middel">${esc(k.label)}</span></div>
      <div class="pv-ins-titel">${link(k.domein, k.url)}</div>
      <div class="pv-ins-tekst">AI haalt deze bron ${esc(k.antwoorden)} keer aan bij ${esc(k.vragen)} verschillende vragen. Jullie merk wordt in ${esc(k.genoemd)} van die antwoorden genoemd.</div>
      ${(k.vragenLijst || []).length ? `<div class="pv-bron-vragen"><b>Bijvoorbeeld bij deze vragen</b><ul>${k.vragenLijst.map(vraagRegel).join('')}</ul></div>` : ''}
      ${k.tip ? `<details class="pv-bron-tip"><summary>Tip voor jullie zelf</summary><p>${esc(k.tip)}</p></details>` : ''}
    </div>`).join('');
    const lijst = (b.kansen || []).length
      ? V().inklap({ titel: 'Bronnen die AI vaak aanhaalt', aantal: b.kansen.length, open: true, uitleg: 'Overzichtssites, platforms en media die AI vaak aanhaalt, met de vragen waarbij dat gebeurt.', inhoud: items + '<div class="pv-muted pv-kans-noot">Dit zijn signalen uit de meting, geen garanties. De cijfers gaan over de laatste ' + esc(b.dagen) + ' dagen.</div>' })
      : (b.status === 'indeling_volgt'
        ? U().legeStand({ soort: 'wacht', titel: 'De bronnen worden nog ingedeeld', tekst: 'Wij delen de bronnen in overzichtssites, platforms, media en aanbieders. Daarna zie je hier welke bronnen AI het vaakst gebruikt.' })
        : U().legeStand({ soort: 'klaar', titel: 'Geen duidelijke kansen op andere sites', tekst: 'AI leunt vooral op websites van aanbieders zelf. Daar kunnen wij niets aan toevoegen buiten jullie eigen site.' }));
    const aanbieders = (b.aanbieders || []).length
      ? `<div class="ai-uitleg"><b>${b.status === 'ok' ? 'Websites van aanbieders die AI het vaakst aanhaalt' : 'Meest aangehaalde bronnen'}</b><ul>${b.aanbieders.map((a) => `<li>${link(a.domein)}: ${esc(a.antwoorden)} keer bij ${esc(a.vragen)} vragen</li>`).join('')}</ul></div>`
      : '';
    return lijst + aanbieders;
  }

  function googleBlokOfLeeg(google) {
    return (google && google.beschikbaar !== false && googleBlok(google)) || googleLeeg();
  }

  async function laadVragen() {
    const blok = el('aiVragenBlok');
    if (!blok) return;
    try {
      const data = await apiAi(`/${clientId}/ai-zichtbaarheid/vragen`);
      if (data.status !== 'ok' || !(data.vragen || []).length) { blok.remove(); return; }
      const teken2 = () => {
        blok.innerHTML = bewegingenBlok(data) + vragenBlok(data);
        const knop = el('aiVragenAlle');
        if (knop) knop.addEventListener('click', () => { toonAlleVragen = !toonAlleVragen; teken2(); });
      };
      if (!blok.dataset.aiGebonden) {
        blok.dataset.aiGebonden = '1';
        blok.addEventListener('click', (e) => {
          const v = e.target.closest('[data-ai-vraag]');
          if (v) openAntwoord(v.getAttribute('data-ai-vraag'), v);
        });
      }
      teken2();
    } catch (err) {
      blok.remove();
    }
  }

  function teken(data, google, bronnen) {
    const inhoud = el('aiZichtbaarheidInhoud');
    if (!inhoud) return;
    const tab = el('aiZichtbaarheidTab');
    if (tab) tab.classList.add('v-tab');
    const kop = V().kop({ titel: 'AI zichtbaarheid', tekst: 'Steeds meer mensen stellen hun vraag aan ChatGPT of Gemini in plaats van aan Google, en Google toont zelf ook steeds vaker een AI antwoord. Wij stellen elke week dezelfde vragen aan alle drie en tellen hoe vaak jullie merk in het antwoord voorkomt.',
      acties: data.status === 'ok' ? `<span class="p-ov-chip"><i class="p-ov-punt"></i>Laatste meting: ${esc(data.laatsteWeek.label)}</span>` : '' });
    if (data.status !== 'ok') {
      inhoud.innerHTML = V().wereld({ kop, hoofdstukken: V().hoofdstuk({ nr: 1, titel: 'De eerste meting volgt', inhoud: U().legeStand({ soort: 'wacht', titel: 'De eerste meting volgt', tekst: data.melding || 'Zodra de eerste volledige week is gemeten, zie je hier de resultaten.' }) }) + V().hoofdstuk({ nr: 2, titel: 'Google AI', lead: 'Google toont boven de zoekresultaten steeds vaker een eigen AI antwoord. Ook daar meten wij of jullie merk genoemd wordt.', inhoud: googleBlokOfLeeg(google) }) });
      V().activeer(inhoud.querySelector('[data-v-wereld]'));
      return;
    }
    const antw = data.platformen.reduce((t, p) => t + p.antwoorden, 0);
    const gen = data.platformen.reduce((t, p) => t + p.genoemd, 0);
    const totaal = antw ? Math.round((gen / antw) * 100) : 0;
    const gec = data.platformen.reduce((t, p) => t + p.geciteerd, 0);
    const d = new Date(Date.UTC(+data.laatsteWeek.start.slice(0, 4), +data.laatsteWeek.start.slice(5, 7) - 1, +data.laatsteWeek.start.slice(8, 10) + 7)).toISOString().slice(0, 10);
    const volgende = d >= new Date().toISOString().slice(0, 10) ? F().datumLang(d) : 'Deze week';
    const platInfo = (p) => 'Wij stellen elke week dezelfde vragen over jullie vakgebied aan ' + p.label + '. Dit is het percentage antwoorden waarin jullie merk genoemd wordt. Een AI geeft niet elke keer hetzelfde antwoord. Een verschil van een of twee antwoorden tussen twee weken is dus toeval.';
    const ringen = data.platformen.map((p) => {
      const vt = verschilTekst(p.verschil);
      return V().ring(p.percentage, p.label, p.genoemd + ' van de ' + p.antwoorden + ' antwoorden' + (vt ? '. ' + vt : ''), platInfo(p));
    }).join('');
    const verloop = data.aantalWeken < 3
      ? U().kaart({ titel: 'Verloop per week', inhoud: U().legeStand({ soort: 'wacht', titel: 'Het verloop volgt na drie weken', tekst: 'Zo voorkomen we dat toeval als winst of verlies wordt gezien.' }) })
      : trendBlok(data.trend, data.reeks, data.laatsteKernControle, google);
    const markt = data.clusterSoort === 'markt';
    const lijst = [];
    lijst.push({
      titel: 'Wat AI over jullie zegt',
      lead: (totaal === 0 ? 'AI noemt jullie merk nog niet. Dat is een normaal beginpunt. Wij meten elke week en laten hier zien wat er verandert.' : 'In ' + totaal + '% van de antwoorden noemt AI jullie merk. Dit is het totaal over ChatGPT en Gemini in de laatste volledige week. Google AI staat er apart naast, want Google toont niet bij elke zoekopdracht een overzicht.') + (data.melding ? ' ' + data.melding : ''),
      inhoud: V().raster(V().stat({ label: 'Merk genoemd door AI', info: 'In hoeveel van de antwoorden die wij ophalen jullie merk genoemd wordt, over ChatGPT en Gemini samen. Een meting is een momentopname.', groot: true, waarde: totaal + '%', tel: totaal, tekst: 'In ' + gen + ' van de ' + antw + ' antwoorden werd jullie merk genoemd', extra: 'Laatste meting: ' + data.laatsteWeek.label + '. Volgende meting: ' + volgende + '. ' + data.aantalWeken + (data.aantalWeken === 1 ? ' week' : ' weken') + ' gemeten.' }), 'auto') +
        '<div class="v-ringen v-ringen-3">' + ringen + googleRing(google) + '</div>' + verloop + googleBlokOfLeeg(google)
    });
    if (data.clusters && data.clusters.length) {
      lijst.push({ titel: markt ? 'In welke markten' : 'Waar het over gaat', lead: markt ? 'In welke markten (talen) de AI jullie merk het vaakst noemt. De cijfers hierboven zijn het totaal over alle markten.' : 'Bij welke onderwerpen de AI jullie merk het vaakst noemt.', inhoud: V().raster(onderwerpStats(data.clusters), 'auto') });
    }
    // Ook nul is een uitkomst: dan staat er 0 met de uitleg erbij, niet een leeg vak.
    const bronBlok = [V().stat({ label: 'Website als bron', info: 'Hoe vaak een AI assistent jullie website als bron noemde onder het antwoord. Dat is waardevol, want mensen kunnen dan doorklikken.', leeg: !antw, waarde: F().getal(gec), tel: gec, tekst: antw ? 'In ' + gec + ' van de ' + antw + ' antwoorden stond jullie website als bron' : 'Zodra de eerste week is gemeten, zie je het hier.', extra: antw ? 'Laatste meting: ' + data.laatsteWeek.label + (gec ? '' : '. Wij meten dit elke week.') : '' })];
    const urls = urlBlok(data.eigenUrls || []);
    lijst.push({ titel: 'Noemen ze jullie website', lead: 'Een AI assistent kan jullie website als bron onder het antwoord zetten. Dan kunnen mensen doorklikken.', inhoud: urls ? V().raster(bronBlok[0] + urls, '2') : bronBlok[0] });
    lijst.push({ titel: 'Waar AI de antwoorden vandaan haalt', lead: 'AI noemt onder een antwoord vaak de websites waar het de informatie vond. Hier zie je welke dat zijn, bij welke vragen, en wat wij daar op jullie eigen website mee doen.', inhoud: bronnenBlok(bronnen) });
    lijst.push({ titel: 'Wat het oplevert', lead: 'Komen er mensen via een AI assistent op de site, en nemen die contact op?', inhoud: opbrengstHtml(data.conversie) });
    const kansen = kansenBlok(data.kansen) + vraagKansenBlok(data.vraagKansen);
    lijst.push({ titel: 'Wat wij ermee doen', lead: 'Signalen uit de meting en wat wij daarna doen.', inhoud: (kansen || U().legeStand({ soort: 'klaar', titel: 'Geen aandachtspunten', tekst: 'Zodra de meting iets laat zien om op te volgen, staat het hier.' })) });
    lijst.push({ titel: 'Elke vraag apart', lead: 'Alle vragen die wij stelden en wat de AI antwoordde.', inhoud: '<div id="aiVragenBlok"></div><p class="ai-voet">Het gaat om vragen die wij zelf hebben opgesteld. AI antwoorden verschillen van keer tot keer, dus het gaat om het grote beeld.</p>' });
    inhoud.innerHTML = V().wereld({ kop, hoofdstukken: lijst.map((h, i) => V().hoofdstuk({ nr: i + 1, titel: h.titel, lead: h.lead, inhoud: h.inhoud })).join('') });
    const kansenVraag = el('aiVraagKansen');
    if (kansenVraag) {
      kansenVraag.addEventListener('click', (e) => {
        const v = e.target.closest('[data-ai-vraag]');
        if (v) openAntwoord(v.getAttribute('data-ai-vraag'), v);
      });
    }
    V().activeer(inhoud.querySelector('[data-v-wereld]'));
    laadVragen();
  }

  async function laad() {
    const inhoud = el('aiZichtbaarheidInhoud');
    if (inhoud) inhoud.innerHTML = '<div class="p-pagina">' + U().laden([{ breedte: '40%', hoogte: 30 }, { breedte: '100%', hoogte: 120 }, { breedte: '100%', hoogte: 160 }]) + '</div>';
    const volgnr = (laad.volgnr = (laad.volgnr || 0) + 1);
    try {
      // Google is een extra: lukt het ophalen niet, dan tonen we de rest gewoon.
      const [data, google, bronnen] = await Promise.all([
        apiAi(`/${clientId}/ai-zichtbaarheid`),
        apiAi(`/${clientId}/ai-zichtbaarheid/google`).catch(() => null),
        apiAi(`/${clientId}/ai-zichtbaarheid/bronnen`).catch(() => null)
      ]);
      // Een nieuwere aanvraag (opnieuw op de tab geklikt) wint van dit oudere antwoord.
      if (volgnr !== laad.volgnr) return;
      teken(data, google, bronnen);
    } catch (err) {
      if (volgnr !== laad.volgnr) return;
      if (inhoud) inhoud.innerHTML = '<div class="p-pagina">' + U().foutStand({ titel: 'De AI meting laadt even niet', tekst: 'De rest van het portaal werkt gewoon. Probeer het straks opnieuw.' }) + '</div>';
    }
  }

  async function controleer(id) {
    clientId = id;
    const knop = el('aiZichtbaarheidTabBtn');
    try {
      const data = await apiAi(`/${clientId}/ai-zichtbaarheid`);
      if (knop) knop.classList.toggle('hidden', !data.beschikbaar);
    } catch (err) {
      if (knop) knop.classList.add('hidden');
    }
  }

  window.checkAiZichtbaarheid = controleer;
  window.loadAiZichtbaarheid = laad;
})();
