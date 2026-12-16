// Maakt van een opgeslagen Google Ads rapport (JSON uit n8n, tabel agent_rapporten) een net document.
// Het resultaat is een losse HTML pagina met eigen opmaak: te openen in een tabblad, te downloaden
// als .html en via afdrukken te bewaren als PDF. Alle tekst wordt geescaped.

function esc(t) {
  return String(t === undefined || t === null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const nl = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 });
const nl2 = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nl1 = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function euro(n) { return n === undefined || n === null ? 'geen' : `€${nl.format(Math.round(Number(n)))}`; }
function euro2(n) { return n === undefined || n === null ? 'geen' : `€${nl2.format(Number(n))}`; }
function getal(n) { return n === undefined || n === null ? 'geen' : nl.format(Number(n)); }
function dec(n) { return n === undefined || n === null ? 'geen' : nl1.format(Number(n)); }
function pct(n) { return n === undefined || n === null ? 'geen' : `${nl2.format(Number(n))}%`; }
function roas(n) { return n === undefined || n === null ? 'geen' : nl2.format(Number(n)); }

// Winst en verlies krijgen woorden in plaats van een minteken, zodat het ook zonder kleur duidelijk is.
function winst(n) {
  const x = Math.round(Number(n) || 0);
  if (x > 0) return `<span class="goed">winst €${nl.format(x)}</span>`;
  if (x < 0) return `<span class="slecht">verlies €${nl.format(Math.abs(x))}</span>`;
  return 'nul';
}

function datum(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  if (!m) return esc(s || '');
  const maanden = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  return `${Number(m[3])} ${maanden[Number(m[2]) - 1]} ${m[1]}`;
}

function kort(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? `${Number(m[3])}/${Number(m[2])}` : esc(s || '');
}

function lijst(x) { return Array.isArray(x) ? x : []; }

function sectie(titel, inhoud) {
  if (!inhoud) return '';
  return `<section><h2>${esc(titel)}</h2>${inhoud}</section>`;
}

function kpiBlok(account, omslag) {
  const v = account.vier || {};
  const o = account.vorige_vier || {};
  const tegel = (label, nu, voor, f) => `<div class="kpi"><div class="kpi-l">${label}</div><div class="kpi-w">${nu}</div><div class="kpi-v">vorige vier weken: ${voor}</div></div>`;
  return `<div class="kpis">
    ${tegel('Uitgaven', euro(v.kosten), euro(o.kosten))}
    ${tegel('Omzet incl. btw', euro(v.omzet), euro(o.omzet))}
    ${tegel(`ROAS (omslag ${roas(omslag)})`, roas(v.roas), roas(o.roas))}
    ${tegel('Resultaat', winst(v.winst), winst(o.winst))}
  </div>`;
}

function campagneTabel(campagnes) {
  const rijen = lijst(campagnes).map((c) => {
    const twaalf = c.oordeel_op === 'twaalf weken';
    const v = twaalf ? (c.twaalf_weken || {}) : (c.vier || {});
    const o = c.vorige_vier || {};
    const heeftOordeel = c.oordeel_op ? c.oordeel_op !== 'te weinig data' : c.genoeg_data;
    const oordeel = heeftOordeel ? `${winst(v.winst)}${twaalf ? ' <span class="vaag">(12 weken)</span>' : ''}` : '<span class="vaag">te weinig data</span>';
    return `<tr>
      <td class="naam">${esc(c.naam)}</td>
      <td class="r">${euro(v.kosten)}</td><td class="r">${euro(v.omzet)}</td><td class="r">${dec(v.conv)}</td>
      <td class="r">${roas(v.roas)}</td><td class="r vaag">${roas(o.roas)}</td>
      <td class="r">${euro2(v.cpc)}</td><td class="r">${pct(v.cvr)}</td><td class="r">${euro(v.orderwaarde)}</td>
      <td>${oordeel}</td></tr>`;
  }).join('');
  if (!rijen) return '';
  return `<div class="scroll"><table>
    <thead><tr><th>Campagne</th><th class="r">Uitgaven</th><th class="r">Omzet</th><th class="r">Conv.</th><th class="r">ROAS</th><th class="r">ROAS vorige 4 wkn</th><th class="r">CPC</th><th class="r">Conv.perc.</th><th class="r">Orderwaarde</th><th>Resultaat</th></tr></thead>
    <tbody>${rijen}</tbody></table></div>
    <p class="noot">Resultaat is omzet gedeeld door de btw, maal de marge, min de uitgaven. Een campagne met minder dan 20 conversies in vier weken wordt op twaalf weken beoordeeld. Heeft ze dan nog te weinig data, dan staat er geen oordeel.</p>`;
}

function weekTabel(account, weken) {
  const w = lijst(account.weken);
  if (!w.length) return '';
  const ws = lijst(weken);
  const kop = w.map((_, i) => `<th class="r">${ws[i] ? kort(ws[i].van) : `week ${i + 1}`}</th>`).join('');
  const rij = (label, f) => `<tr><td class="naam">${label}</td>${w.map((x) => `<td class="r">${f(x)}</td>`).join('')}</tr>`;
  return `<div class="scroll"><table class="week">
    <thead><tr><th>Week vanaf</th>${kop}</tr></thead>
    <tbody>
      ${rij('Uitgaven', (x) => euro(x.kosten))}
      ${rij('Omzet', (x) => euro(x.omzet))}
      ${rij('ROAS', (x) => roas(x.roas))}
      ${rij('CPC', (x) => euro2(x.cpc))}
      ${rij('Conv.perc.', (x) => pct(x.cvr))}
      ${rij('Orderwaarde', (x) => euro(x.orderwaarde))}
    </tbody></table></div>
    <p class="noot">Een enkele week is een signaal. Het oordeel hierboven staat op vier weken.</p>`;
}

function wijzigingenTabel(w) {
  const rijen = lijst(w).slice().sort((a, b) => String(b.datum).localeCompare(String(a.datum))).map((x) => {
    const v = x.voor_14_dagen || {};
    const n = x.na_dagen || {};
    const status = x.te_vroeg ? `<span class="vaag">te vroeg (${x.dagen_na} van 14 dagen)</span>` : (x.andere_wijzigingen_binnen_7_dagen > 0 ? '<span class="vaag">niet los te zien</span>' : '');
    return `<tr>
      <td>${esc(datum(x.datum))}</td><td class="naam">${esc(x.campagne)}</td><td>${esc(x.soort)}</td><td class="vaag">${esc(x.door)}</td>
      <td class="r">${euro(v.kosten_per_dag)} / ${roas(v.roas)}</td><td class="r">${euro(n.kosten_per_dag)} / ${roas(n.roas)}</td><td>${status}</td></tr>`;
  }).join('');
  if (!rijen) return '';
  return `<div class="scroll"><table>
    <thead><tr><th>Datum</th><th>Campagne</th><th>Wat</th><th>Door</th><th class="r">14 dagen ervoor<br><small>per dag / ROAS</small></th><th class="r">Na de wijziging<br><small>per dag / ROAS</small></th><th>Status</th></tr></thead>
    <tbody>${rijen}</tbody></table></div>
    <p class="noot">Het oude en nieuwe bedrag staan niet in de wijzigingslog. Daarom vergelijkt dit overzicht de uitgaven en ROAS per dag voor en na de wijziging.</p>`;
}

function effectLijst(effecten) {
  const l = lijst(effecten);
  if (!l.length) return '';
  return `<ul class="kaarten">${l.map((x) => `<li><div class="k-kop">${esc(x.wijziging)}${x.zekerheid ? `<span class="tag">zekerheid ${esc(x.zekerheid)}</span>` : ''}</div><p>${esc(x.effect)}</p></li>`).join('')}</ul>`;
}

function bevindingen(b) {
  const l = lijst(b);
  if (!l.length) return '';
  return l.map((x) => `<div class="bevinding"><h3>${esc(x.kop)}</h3><p>${esc(x.tekst)}</p></div>`).join('');
}

function doeNu(d) {
  const l = lijst(d);
  if (!l.length) return '';
  return `<ol class="doe">${l.map((x) => `<li><strong>${esc(x.opdracht)}</strong>${x.onderbouwing ? `<p>${esc(x.onderbouwing)}</p>` : ''}${x.let_op ? `<p class="vaag">${esc(x.let_op)}</p>` : ''}</li>`).join('')}</ol>`;
}

function nietAanraken(n) {
  const l = lijst(n);
  if (!l.length) return '';
  return `<ul class="kaarten">${l.map((x) => `<li><div class="k-kop">${esc(x.wat)}</div><p>${esc(x.waarom)}</p></li>`).join('')}</ul>`;
}

function ideeen(i) {
  const l = lijst(i);
  if (!l.length) return '';
  return `<ul class="kaarten">${l.map((x) => `<li><div class="k-kop">${esc(x.idee)}</div><p>Meten: ${esc(x.meting)}</p></li>`).join('')}</ul>`;
}

function vragen(v) {
  const l = lijst(v);
  if (!l.length) return '';
  return `<ul class="kaarten">${l.map((x) => `<li><div class="k-kop">${esc(x.vraag)}</div><p>${esc(x.waarom)}</p></li>`).join('')}</ul>`;
}

function signalen(s) {
  const l = lijst(s);
  if (!l.length) return '';
  const naam = { cpc: 'CPC', ctr: 'Klikpercentage', cvr: 'Conversiepercentage', orderwaarde: 'Orderwaarde', uitgaven: 'Uitgaven per week', klikken: 'Klikken per week' };
  return `<div class="scroll"><table><thead><tr><th>Waar</th><th>Wat</th><th class="r">Laatste week</th><th class="r">Gemiddelde 3 weken ervoor</th><th class="r">Verschil</th></tr></thead><tbody>${l.map((x) => `<tr>
    <td class="naam">${esc(x.waar)}</td><td>${esc(naam[x.maat] || x.maat)}</td><td class="r">${nl2.format(Number(x.laatste_week) || 0)}</td><td class="r">${nl2.format(Number(x.gemiddelde_3_weken_ervoor) || 0)}</td>
    <td class="r">${Number(x.verschil_pct) > 0 ? 'plus' : 'min'} ${nl.format(Math.abs(Number(x.verschil_pct) || 0))}%</td></tr>`).join('')}</tbody></table></div>
    <p class="noot">Een afwijking van 20 procent of meer tegenover de drie weken ervoor. Een signaal is geen conclusie.</p>`;
}

function merkenBlok(m) {
  if (!m) return '';
  const tabel = (titel, l) => (lijst(l).length ? `<h3>${titel}</h3><div class="scroll"><table><thead><tr><th>Merk</th><th class="r">Uitgaven</th><th class="r">Omzet</th><th class="r">ROAS</th><th>Resultaat</th></tr></thead><tbody>${lijst(l).map((x) => `<tr><td class="naam">${esc(x.merk)}</td><td class="r">${euro(x.kosten)}</td><td class="r">${euro(x.omzet)}</td><td class="r">${roas(x.roas)}</td><td>${winst(x.winst)}</td></tr>`).join('')}</tbody></table></div>` : '');
  const a = tabel('Merken met verlies', m.verlies);
  const b = tabel('Merken met winst', m.winst);
  if (!a && !b) return '';
  return `${a}${b}<p class="noot">Over de afgelopen zes maanden. De marge per merk is niet bekend, daarom rekent dit met de marge van de hele webshop.</p>`;
}


function dieptetabel(titel, l, maanden) {
  const rijen = lijst(l);
  if (!rijen.length) return '';
  const kopMaanden = lijst(maanden).map((m) => `<th class="r">${esc(m.slice(5))}/${esc(m.slice(2, 4))}</th>`).join('');
  const perMaand = lijst(maanden).length && rijen.some((x) => Array.isArray(x.winst_per_maand));
  const body = rijen.map((x) => `<tr><td class="naam">${esc(x.naam)}</td><td class="r">${euro(x.kosten)}</td><td class="r">${euro(x.omzet)}</td><td class="r">${roas(x.roas)}</td><td>${winst(x.winst)}</td>${perMaand ? lijst(x.winst_per_maand).map((w) => `<td class="r">${winst(w)}</td>`).join('') : ''}</tr>`).join('');
  return `<h3>${esc(titel)}</h3><div class="scroll"><table><thead><tr><th>Onderdeel</th><th class="r">Uitgaven</th><th class="r">Omzet</th><th class="r">ROAS</th><th>Resultaat</th>${perMaand ? kopMaanden : ''}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function zoektermTabel(titel, l) {
  const rijen = lijst(l);
  if (!rijen.length) return '';
  return `<h3>${esc(titel)}</h3><div class="scroll"><table><thead><tr><th>Zoekterm</th><th class="r">Uitgaven</th><th class="r">Aankopen</th><th>Resultaat</th></tr></thead><tbody>${rijen.map((x) => `<tr><td class="naam">${esc(x.naam)}</td><td class="r">${euro(x.kosten)}</td><td class="r">${dec(x.conv)}</td><td>${winst(x.winst)}</td></tr>`).join('')}</tbody></table></div>`;
}

function diepteBlok(d) {
  if (!d) return '';
  const m = d.periode_maanden;
  const nulP = d.producten_zonder_aankoop || {};
  const z = d.zoektermen || {};
  const delen = [
    dieptetabel('Productgroepen met verlies', d.productgroepen_verlies, m),
    dieptetabel('Merken met verlies', d.merken_verlies, m),
    dieptetabel('Producten met verlies', d.producten_verlies),
    nulP.aantal ? `<p><strong>${getal(nulP.aantal)} producten</strong> kregen €25 of meer uitgaven en leverden geen aankoop op, samen ${euro(nulP.kosten)} (deze en vorige maand).</p>${dieptetabel('Grootste producten zonder aankoop', nulP.grootste)}` : '',
    z.aantal_zonder_aankoop ? `<p><strong>${euro(z.uitgaven_zonder_aankoop)}</strong> ging naar ${getal(z.aantal_zonder_aankoop)} zoektermen met €15 of meer uitgaven en geen aankoop. Dat is een deel van ${euro(z.uitgaven_in_overzicht)} aan zoektermen in het overzicht.</p>${zoektermTabel('Grootste zoektermen zonder aankoop', z.grootste_zonder_aankoop)}` : ''
  ].join('');
  return delen ? `${delen}<p class="noot">${esc(d.let_op || '')}</p>` : '';
}

function werktBlok(d) {
  if (!d) return '';
  const delen = [
    dieptetabel('Productgroepen met winst', d.productgroepen_winst, d.periode_maanden),
    dieptetabel('Merken met winst', d.merken_winst, d.periode_maanden),
    dieptetabel('Producten met winst', d.producten_winst),
    d.zoektermen ? zoektermTabel('Beste zoektermen', d.zoektermen.beste) : ''
  ].join('');
  return delen;
}

function ingeklapt(titel, inhoud) {
  return inhoud ? `<section class="inklap"><details><summary>${esc(titel)}</summary>${inhoud}</details></section>` : '';
}

const CSS = `
:root { --tekst:#1a1d21; --zacht:#5b6470; --vaag:#8a929c; --rand:#e2e5e9; --vlak:#f5f6f8; --goed:#16794c; --slecht:#b3261e; --accent:#1a1d21; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--vlak); color: var(--tekst); font: 15px/1.55 -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
.blad { max-width: 980px; margin: 24px auto; background: #fff; border: 1px solid var(--rand); border-radius: 10px; padding: 40px 44px 48px; }
header { border-bottom: 2px solid var(--tekst); padding-bottom: 14px; margin-bottom: 22px; }
.klant { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--zacht); margin: 0 0 4px; }
h1 { font-size: 26px; line-height: 1.25; margin: 0 0 8px; }
.meta { font-size: 13px; color: var(--zacht); margin: 0; }
h2 { font-size: 17px; margin: 30px 0 10px; padding-bottom: 6px; border-bottom: 1px solid var(--rand); }
h3 { font-size: 14px; margin: 14px 0 4px; }
p { margin: 4px 0 10px; }
.conclusie { font-size: 17px; line-height: 1.5; background: var(--vlak); border-left: 4px solid var(--tekst); padding: 14px 18px; border-radius: 4px; margin: 0 0 18px; }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 0 0 8px; }
.kpi { border: 1px solid var(--rand); border-radius: 8px; padding: 10px 12px; }
.kpi-l { font-size: 12px; color: var(--zacht); }
.kpi-w { font-size: 20px; font-weight: 600; margin: 2px 0; }
.kpi-v { font-size: 12px; color: var(--vaag); }
.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; font-weight: 600; color: var(--zacht); border-bottom: 1px solid var(--tekst); padding: 6px 8px; vertical-align: bottom; }
td { padding: 6px 8px; border-bottom: 1px solid var(--rand); vertical-align: top; }
th small { font-weight: 400; color: var(--vaag); }
.r { text-align: right; white-space: nowrap; }
.naam { font-weight: 600; }
.goed { color: var(--goed); font-weight: 600; }
.slecht { color: var(--slecht); font-weight: 600; }
.vaag { color: var(--vaag); }
.noot { font-size: 12px; color: var(--vaag); margin-top: 6px; }
.bevinding { margin: 0 0 12px; }
.bevinding h3 { margin-top: 0; }
ol.doe { padding-left: 22px; margin: 0; }
ol.doe li { margin-bottom: 10px; }
ol.doe p { margin: 2px 0 0; font-size: 13px; color: var(--zacht); }
ul.kaarten { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
ul.kaarten li { border: 1px solid var(--rand); border-radius: 8px; padding: 10px 14px; }
.k-kop { font-weight: 600; font-size: 14px; }
ul.kaarten p { margin: 4px 0 0; font-size: 13px; color: var(--zacht); }
.tag { font-size: 11px; font-weight: 400; background: var(--vlak); color: var(--zacht); border-radius: 999px; padding: 2px 8px; margin-left: 8px; }
.waarschuwing { background: #fff6e5; border: 1px solid #f0d28c; border-radius: 8px; padding: 10px 14px; font-size: 13px; margin: 0 0 18px; }
.acties { position: sticky; top: 0; display: flex; justify-content: flex-end; gap: 8px; padding: 10px 16px; background: #fff; border-bottom: 1px solid var(--rand); }
.acties a, .acties button { font: inherit; font-size: 13px; padding: 6px 12px; border: 1px solid var(--tekst); background: var(--tekst); color: #fff; border-radius: 6px; cursor: pointer; text-decoration: none; }
.acties a.licht { background: #fff; color: var(--tekst); }
footer { margin-top: 32px; padding-top: 10px; border-top: 1px solid var(--rand); font-size: 12px; color: var(--vaag); }
details summary { cursor: pointer; font-weight: 600; font-size: 15px; padding: 8px 0; }
.inklap { border-top: 1px solid var(--rand); margin-top: 18px; }
@media (max-width: 760px) { .blad { margin: 0; border: 0; border-radius: 0; padding: 22px 16px 32px; } .kpis { grid-template-columns: repeat(2, 1fr); } }
@media print { details > *:not(summary) { display: block !important; } body { background: #fff; } .blad { margin: 0; border: 0; padding: 0; max-width: none; } .acties { display: none; } section { break-inside: avoid-page; } table, ul.kaarten li { break-inside: avoid; } }
`;

function rapportHtml(rapport, opties = {}) {
  const r = rapport || {};
  const t = r.tekst || {};
  const c = r.cijfers || {};
  const periode = (c.periode && c.periode.laatste_vier_weken) || {};
  const fouten = lijst(r.controle && r.controle.getallen_niet_in_cijfers);
  const waarschuwing = fouten.length
    ? `<div class="waarschuwing"><strong>Controleer deze getallen.</strong> Ze staan in de tekst maar niet letterlijk in de cijfers: ${esc(fouten.join(', '))}. Het kunnen eigen berekeningen van de schrijver zijn of fouten.</div>`
    : '';
  const titel = t.titel || `Rapport ${r.klant || ''}`;
  const acties = opties.download
    ? ''
    : `<div class="acties">${opties.downloadUrl ? `<a class="licht" href="${esc(opties.downloadUrl)}">Downloaden</a>` : ''}<button type="button" onclick="window.print()">Afdrukken of opslaan als PDF</button></div>`;

  const effecten = lijst(t.effect_wijzigingen);
  const delen = [
    sectie('Resultaat van de laatste vier weken', c.account ? kpiBlok(c.account, c.omslagpunt_roas) : ''),
    sectie('Per campagne', campagneTabel(c.campagnes)),
    sectie('Doe nu', doeNu(t.doe_nu)),
    sectie('Waar het verlies zit', bevindingen(t.bevindingen) + diepteBlok(c.diepte)),
    sectie('Wat goed werkt', werktBlok(c.diepte)),
    sectie('Niet aanraken', nietAanraken(t.niet_aanraken)),
    effecten.length ? sectie('Effect van wijzigingen', effectLijst(effecten)) : '',
    sectie('Ideeen om te testen', ideeen(t.ideeen)),
    sectie('Vragen', vragen(t.vragen)),
    ingeklapt('Alle wijzigingen van de afgelopen weken', wijzigingenTabel(c.wijzigingen)),
    ingeklapt('Verloop per week', c.account ? weekTabel(c.account, c.weken) : ''),
    ingeklapt('Signalen van de laatste week', signalen(c.signalen)),
    ingeklapt('Merken over zes maanden', merkenBlok(c.merken))
  ].join('');


  return `<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titel)}</title><style>${CSS}</style></head>
<body>${acties}
<div class="blad">
<header><p class="klant">${esc(r.klant || '')} · Google Ads</p><h1>${esc(titel)}</h1>
<p class="meta">Week tot en met ${esc(datum(r.week_tot))}. Oordeel op ${esc(datum(periode.van))} tot en met ${esc(datum(periode.tot))}. Gemaakt op ${esc(datum(r.gemaakt))}.</p></header>
${waarschuwing}
${t.conclusie ? `<p class="conclusie">${esc(t.conclusie)}</p>` : ''}
${delen}
<footer>Automatisch rapport van de Google Ads agent. Cijfers komen uit het Google Ads account, de tekst is geschreven op basis van die cijfers. Omslagpunt ROAS ${esc(roas(c.omslagpunt_roas))} bij ${esc(c.marge_pct)} procent marge.</footer>
</div></body></html>`;
}

function bestandsnaam(rapport) {
  const klant = String((rapport && rapport.klant) || 'klant').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'klant';
  const week = String((rapport && rapport.week_tot) || '').replace(/[^0-9]/g, '') || 'rapport';
  return `google_ads_rapport_${klant}_${week}.html`;
}

module.exports = { rapportHtml, bestandsnaam, esc };
