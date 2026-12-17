// Paid Ads > Rapportages: de drie n8n datacollectie formulieren (Advertisr, Digital Impact, House of Talents)
// starten vanuit het portaal. Gebruikt adminApi en escapeHtmlAdmin uit admin.js.
(function () {
  const e = (t) => escapeHtmlAdmin(String(t === undefined || t === null ? '' : t));
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const STATUS = { wacht: ['Wacht op n8n', 'p-pil-neutraal'], verstuurd: ['Verstuurd', 'p-pil-neutraal'], bezig: ['Bezig', 'p-pil-let-op'], klaar: ['Klaar', 'p-pil-goed'], fout: ['Fout', 'p-pil-fout'] };

  // Zonder uitvoering in n8n na een kwartier: verstuurd, de uitkomst staat in n8n. Zo blijft er niets eindeloos op wachten staan.
  function statusVanStart(s, nu) {
    if (s.status !== 'wacht') return s.status;
    const oud = (nu || Date.now()) - new Date(s.gestart).getTime() > 15 * 60 * 1000;
    return oud ? 'verstuurd' : 'wacht';
  }

  // Dezelfde klant en maand die binnen vijf minuten vaker is gestart, telt als een start (de nieuwste blijft staan).
  function voegStartsSamen(starts) {
    const uit = [];
    (starts || []).forEach((s) => {
      const vorige = uit[uit.length - 1];
      const zelfde = vorige && vorige.organisatieId === s.organisatieId && vorige.klant === s.klant && vorige.maand === s.maand
        && Math.abs(new Date(vorige.gestart) - new Date(s.gestart)) < 5 * 60 * 1000;
      if (zelfde) vorige.keer = (vorige.keer || 1) + 1; else uit.push({ ...s, keer: 1 });
    });
    return uit;
  }
  const staat = { config: null, org: '', klant: '', maand: 0, jaar: 0, waarden: {}, notities: '', bezig: false, melding: null, starts: [], timer: null, context: '', rapportTekst: '', rapportCijfers: {}, rapportVerloop: {}, invoerSleutel: '', rapportNaam: '', vorigNaam: '', leesMelding: null, puntenTekst: '', punten: [], pakket: null, opties: {}, pakketBezig: false, pakketMelding: null, invoerOpen: false, mailWens: '', voorbeelden: [], voorbeeldKlant: '', nieuweMail: '', voorbeeldMelding: null };

  function vorigeMaand() {
    const d = new Date();
    const v = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    return { maand: v.getMonth() + 1, jaar: v.getFullYear() };
  }

  function huidigeOrg() {
    return staat.config.find((o) => o.id === staat.org) || staat.config[0];
  }

  function velden(org) {
    return org.velden.filter((v) => !v.klanten || v.klanten.includes(staat.klant));
  }

  function tijd(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function formulierHtml() {
    const org = huidigeOrg();
    const lijst = velden(org);
    const groepen = [];
    lijst.forEach((v) => { let g = groepen.find((x) => x.naam === v.groep); if (!g) { g = { naam: v.groep, velden: [] }; groepen.push(g); } g.velden.push(v); });
    const jaren = [];
    const nu = new Date().getFullYear();
    for (let j = nu; j >= nu - 2; j--) jaren.push(j);
    return `
    <div class="rs-tabs" role="tablist">${staat.config.map((o) => `<button type="button" role="tab" class="rs-tab${o.id === org.id ? ' actief' : ''}" data-org="${e(o.id)}" aria-selected="${o.id === org.id}">${e(o.naam)}</button>`).join('')}</div>
    <div class="rs-kaart">
      <div class="rs-rij">
        <label class="rs-veld"><span>${e(org.klantLabel)}</span>
          <select id="rsKlant">${org.klanten.map((k) => `<option value="${e(k)}"${k === staat.klant ? ' selected' : ''}>${e(k)}</option>`).join('')}</select></label>
        <label class="rs-veld"><span>Maand</span>
          <select id="rsMaand">${MAANDEN.map((m, i) => `<option value="${i + 1}"${i + 1 === staat.maand ? ' selected' : ''}>${e(m)}</option>`).join('')}</select></label>
        <label class="rs-veld"><span>Jaar</span>
          <select id="rsJaar">${jaren.map((j) => `<option value="${j}"${j === staat.jaar ? ' selected' : ''}>${j}</option>`).join('')}</select></label>
      </div>
      <p class="rs-hint">Standaard staat de vorige maand. Alle velden hieronder zijn optioneel. Leeg betekent automatisch uit de API, net als in het n8n formulier.</p>
      ${groepen.length ? `<details class="rs-details"${staat.invoerOpen ? ' open' : ''}><summary>Handmatige invoer (${lijst.length} velden)</summary>
        ${groepen.map((g) => `<div class="rs-groep"><h4>${e(g.naam)}</h4><div class="rs-velden">${g.velden.map((v) => `<label class="rs-veld"><span>${e(v.label)}</span><input type="text" inputmode="decimal" data-label="${e(v.label)}" value="${e(staat.waarden[v.label] || '')}"></label>`).join('')}</div></div>`).join('')}
      </details>` : ''}
      <label class="rs-veld rs-notities"><span>Notities (optioneel)</span><textarea id="rsNotities" rows="2">${e(staat.notities)}</textarea></label>
      <div class="rs-acties"><button type="button" id="rsStart" class="primary"${staat.bezig ? ' disabled' : ''}>${staat.bezig ? 'Bezig met starten' : 'Start rapportage'}</button></div>
      ${staat.melding ? `<p class="${staat.melding.fout ? 'rs-fout' : 'rs-ok'}" role="status">${e(staat.melding.tekst)}</p>` : ''}
    </div>`;
  }

  function lijstHtml() {
    if (!staat.starts.length) return '<p class="rs-hint">Nog geen rapportages gestart vanuit het portaal.</p>';
    return `<table class="rs-tabel"><thead><tr><th>Klant</th><th>Maand</th><th>Gestart</th><th>Status</th></tr></thead><tbody>
      ${voegStartsSamen(staat.starts).map((s) => { const st = STATUS[statusVanStart(s)] || STATUS.wacht; const i = staat.starts.findIndex((x) => x.gestart === s.gestart && x.klant === s.klant); return `<tr class="rs-klik" data-start="${i}" tabindex="0" role="button" title="${statusVanStart(s) === 'verstuurd' ? 'Er is geen uitvoering in n8n gevonden. Kijk in n8n of de rapportage is gemaakt. ' : ''}Klik om deze invoer over te nemen in het formulier"><td>${e(s.klant)}<small>${e(s.organisatie)}</small></td><td>${e(s.maand)}</td><td>${e(tijd(s.gestart))}${s.keer > 1 ? `<small>${s.keer} keer gestart</small>` : ''}</td><td><span class="p-pil ${st[1]}">${e(st[0])}</span></td></tr>`; }).join('')}
    </tbody></table>`;
  }

  function neemOver(s) {
    const org = staat.config.find((o) => o.id === s.organisatieId);
    if (!org) return;
    staat.org = org.id;
    staat.klant = org.klanten.includes(s.klant) ? s.klant : org.klanten[0];
    if (s.maandNummer) staat.maand = s.maandNummer;
    if (s.jaar) staat.jaar = s.jaar;
    staat.waarden = { ...(s.velden || {}) };
    staat.notities = s.notities || '';
    staat.invoerOpen = Object.keys(staat.waarden).length > 0;
    const aantal = Object.keys(staat.waarden).length;
    staat.melding = { tekst: `Invoer van ${s.klant} ${s.maand} overgenomen (${aantal} ${aantal === 1 ? 'veld' : 'velden'}${staat.notities ? ' en notities' : ''}). Pas aan wat nodig is en start opnieuw.` };
    teken();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function tekenLijst() {
    const el = document.getElementById('rsLijst');
    if (!el) return;
    el.innerHTML = lijstHtml();
    el.querySelectorAll('[data-start]').forEach((tr) => {
      const doe = () => { const s = staat.starts[Number(tr.dataset.start)]; if (s) neemOver(s); };
      tr.addEventListener('click', doe);
      tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); doe(); } });
    });
  }

  function bind(root) {
    root.querySelectorAll('[data-org]').forEach((b) => b.addEventListener('click', () => {
      staat.org = b.dataset.org;
      staat.klant = huidigeOrg().klanten[0];
      staat.waarden = {};
      staat.melding = null;
      teken();
    }));
    const k = root.querySelector('#rsKlant');
    if (k) k.addEventListener('change', () => { leesVelden(root); staat.klant = k.value; staat.melding = null; teken(); });
    root.querySelector('#rsMaand').addEventListener('change', (ev) => { staat.maand = Number(ev.target.value); if (staat.invoerSleutel) { leesVelden(root); teken(); } });
    root.querySelector('#rsJaar').addEventListener('change', (ev) => { staat.jaar = Number(ev.target.value); if (staat.invoerSleutel) { leesVelden(root); teken(); } });
    root.querySelector('#rsStart').addEventListener('click', () => verstuur(root));
  }

  function leesVelden(root) {
    root.querySelectorAll('input[data-label]').forEach((i) => { staat.waarden[i.dataset.label] = i.value; });
    const n = root.querySelector('#rsNotities');
    if (n) staat.notities = n.value;
  }

  async function verstuur(root) {
    leesVelden(root);
    const org = huidigeOrg();
    const m = vorigeMaand();
    const afwijkend = staat.maand !== m.maand || staat.jaar !== m.jaar;
    const ingevuld = Object.values(staat.waarden).filter((w) => String(w).trim() !== '').length;
    const vraag = `Rapportage starten voor ${staat.klant}, ${MAANDEN[staat.maand - 1]} ${staat.jaar}` + (ingevuld ? ` met ${ingevuld} handmatig ingevulde velden` : '') + (afwijkend ? '' : ' (vorige maand)') + '?';
    if (!window.confirm(vraag)) return;
    staat.bezig = true; staat.melding = null; teken();
    try {
      await adminApi('/rapport-start', { method: 'POST', body: JSON.stringify({ organisatieId: org.id, klant: staat.klant, maand: staat.maand, jaar: staat.jaar, velden: staat.waarden, notities: staat.notities }) });
      staat.melding = { tekst: `Gestart voor ${staat.klant}. Het rapport komt in Drive zodra de workflow klaar is, meestal binnen een paar minuten.` };
      staat.waarden = {}; staat.notities = ''; staat.invoerOpen = false;
      ververs();
    } catch (err) {
      staat.melding = { fout: true, tekst: err.message };
    }
    staat.bezig = false;
    teken();
  }


  const OPTIES = [['vorigeMaand', 'Vergelijk met vorige maand'], ['zoekwoorden', 'Zoekwoorden'], ['advertenties', 'Advertenties (koppen en status)'], ['producten', 'Producten (Shopping en Performance Max)'], ['uitsluitingen', 'Uitgesloten zoekwoorden (aantallen)'], ['wijzigingen', 'Wijzigingen in het account'], ['drieMaanden', 'Drie maanden samen'], ['linkedin', 'LinkedIn Ads'], ['meta', 'Meta Ads'], ['extra', 'Extra data (Performance Max zoektermen, apparaten, weekdagen, instellingen, landingspaginas)']];

  // Pakket maken: alle data van de klant en maand in een tekst voor ChatGPT.
  function puntenHtml() {
    if (!staat.punten.length) return '<p class="rs-hint">Plak hierboven de next steps van het vorige rapport, een per regel. Daarna kies je per punt of het is opgepakt.</p>';
    return staat.punten.map((p, i) => `<div class="rs-punt">
      <div class="rs-punt-tekst">${i + 1}. ${e(p.tekst)}${p.voorstel ? ' <span class="rs-voorstel">voorstel</span>' : ''}${p.hint ? `<small class="rs-hint rs-punt-hint">${e(p.hint)}</small>` : ''}</div>
      <select data-punt="${i}" data-veld="status" aria-label="Status van punt ${i + 1}">
        <option value=""${!p.status ? ' selected' : ''}>Kies status</option>
        <option value="opgepakt"${p.status === 'opgepakt' ? ' selected' : ''}>Opgepakt</option>
        <option value="deels"${p.status === 'deels' ? ' selected' : ''}>Deels opgepakt</option>
        <option value="niet"${p.status === 'niet' ? ' selected' : ''}>Niet opgepakt</option>
      </select>
      <input type="text" data-punt="${i}" data-veld="toelichting" placeholder="Wat heb je gedaan, of waarom niet?" value="${e(p.toelichting || '')}">
    </div>`).join('');
  }

  function voorbeeldenHtml() {
    const lijst = staat.voorbeelden || [];
    const hint = lijst.length >= 2 ? `${lijst.length} voorbeeldmails bewaard. De nieuwste twee gaan mee in het pakket.` : lijst.length === 1 ? 'Er is 1 voorbeeldmail bewaard. Twee geven een beter beeld van je stijl.' : 'Er zijn nog geen voorbeeldmails bewaard voor deze klant. Plak er hieronder twee.';
    return `<div class="rs-groep"><h4>Voorbeeldmails van ${e(staat.klant)}</h4>
      <p class="rs-hint">${e(hint)}</p>
      ${lijst.slice(0, 4).map((v, i) => `<details class="rs-details"><summary>${e(v.periode)}${i < 2 ? ' (gaat mee)' : ''}</summary><pre class="rs-voorbeeld">${e(v.tekst)}</pre></details>`).join('')}
      <label class="rs-veld rs-notities"><span>Plak hier een verstuurde mail om hem als voorbeeld te bewaren (voor de maand en het jaar hierboven)</span><textarea id="rsNieuweMail" rows="5">${e(staat.nieuweMail)}</textarea></label>
      <div class="rs-acties"><button type="button" id="rsBewaarMail">Bewaar als voorbeeld</button></div>
      ${staat.voorbeeldMelding ? `<p class="${staat.voorbeeldMelding.fout ? 'rs-fout' : 'rs-ok'}" role="status">${e(staat.voorbeeldMelding.tekst)}</p>` : ''}
    </div>`;
  }

  function mailHtml() {
    const r = staat.pakket;
    return `<div class="admin-section-title">Mailpakket maken</div>
    <div class="rs-kaart" id="rsPakket">
      <p class="rs-hint">Voor ${e(staat.klant)}, ${e(MAANDEN[staat.maand - 1])} ${e(staat.jaar)}. Start eerst de Excel rapportage, zodat het Sheet is bijgewerkt. Het pakket bevat de cijfers uit het Sheet, de data per kanaal en twee eerdere mails als voorbeeld. ChatGPT schrijft er een kant en klare mail van.</p>
      <label class="rs-veld rs-notities"><span>Wat moet ik weten over deze maand?</span><textarea id="rsContext" rows="3" placeholder="Optioneel. Bijvoorbeeld wat je hebt aangepast, wat de klant zei of wat er speelde.">${e(staat.context)}</textarea></label>
      <label class="rs-veld rs-notities"><span>Wat wil ik in deze mail kwijt?</span><textarea id="rsMailWens" rows="3" placeholder="Optioneel. Bijvoorbeeld een voorstel, een vraag aan de klant of iets dat je wilt benadrukken.">${e(staat.mailWens)}</textarea></label>
      ${voorbeeldenHtml()}
      <details class="rs-details"><summary>Onderdelen (standaard alles aan)</summary>
        <div class="rs-opties">${OPTIES.map((o) => `<label><input type="checkbox" data-optie="${o[0]}"${staat.opties[o[0]] !== false ? ' checked' : ''}> ${e(o[1])}</label>`).join('')}</div>
      </details>
      <div class="rs-acties"><button type="button" id="rsMaakMail" class="primary"${staat.pakketBezig ? ' disabled' : ''}>${staat.pakketBezig ? 'Pakket wordt gemaakt' : 'Maak mailpakket'}</button></div>
      ${staat.pakketMelding ? `<p class="${staat.pakketMelding.fout ? 'rs-fout' : 'rs-ok'}" role="status">${e(staat.pakketMelding.tekst)}</p>` : ''}
      ${r ? `<div class="rs-acties"><button type="button" id="rsKopieer">Kopieer voor ChatGPT</button><button type="button" id="rsDownload">Download als bestand</button></div>
        <textarea id="rsPakketTekst" class="rs-pakket-tekst" rows="16" readonly>${e(r.tekst)}</textarea>` : ''}
    </div>`;
  }

  async function laadVoorbeelden() {
    staat.voorbeeldKlant = staat.klant;
    try {
      staat.voorbeelden = (await adminApi(`/rapport-mail-voorbeelden?klant=${encodeURIComponent(staat.klant)}`)).voorbeelden || [];
    } catch (err) {
      staat.voorbeelden = [];
      staat.voorbeeldMelding = { fout: true, tekst: `De voorbeeldmails ophalen mislukte: ${err.message}` };
    }
    const el = document.getElementById('rsPakket');
    if (el && huidigeOrg().id === 'excel') teken();
  }

  async function bewaarMail() {
    staat.voorbeeldMelding = null;
    try {
      const r = await adminApi('/rapport-mail-voorbeeld', { method: 'POST', body: JSON.stringify({ klant: staat.klant, jaar: staat.jaar, maand: staat.maand, tekst: staat.nieuweMail }) });
      staat.nieuweMail = '';
      staat.voorbeeldMelding = { tekst: r.vervangen ? `De mail over ${r.periode} is vervangen.` : `De mail over ${r.periode} is bewaard.` };
      await laadVoorbeelden();
      return;
    } catch (err) {
      staat.voorbeeldMelding = { fout: true, tekst: err.message };
    }
    teken();
  }

  async function maakMailPakket() {
    staat.pakketBezig = true; staat.pakketMelding = null; staat.pakket = null; teken();
    try {
      const r = await adminApi('/rapport-mailpakket', { method: 'POST', body: JSON.stringify({ klant: staat.klant, jaar: staat.jaar, maand: staat.maand, context: staat.context, mailWens: staat.mailWens, opties: Object.fromEntries(OPTIES.map((o) => [o[0], staat.opties[o[0]] !== false])) }) });
      staat.pakket = r;
      const gebreken = [];
      if (!r.sheetGelezen) gebreken.push('het Sheet kon niet worden gelezen');
      if (!r.googleData) gebreken.push('er is geen Google Ads data opgehaald');
      if (r.aantalVoorbeelden < 2) gebreken.push(`er ${r.aantalVoorbeelden === 1 ? 'is maar 1 voorbeeldmail' : 'zijn geen voorbeeldmails'}`);
      staat.pakketMelding = gebreken.length ? { fout: true, tekst: `Pakket klaar, maar ${gebreken.join(', ')}. Dit staat ook onder de kanttekeningen in het pakket.` } : { tekst: 'Pakket klaar. Upload het in ChatGPT, dan krijg je een kant en klare mail.' };
    } catch (err) {
      staat.pakketMelding = { fout: true, tekst: err.message };
    }
    staat.pakketBezig = false;
    teken();
  }

  function bindMail(root) {
    const w = root.querySelector('#rsMailWens');
    if (w) w.addEventListener('input', () => { staat.mailWens = w.value; });
    const n = root.querySelector('#rsNieuweMail');
    if (n) n.addEventListener('input', () => { staat.nieuweMail = n.value; });
    const b = root.querySelector('#rsBewaarMail');
    if (b) b.addEventListener('click', () => bewaarMail());
    const m = root.querySelector('#rsMaakMail');
    if (m) m.addEventListener('click', () => maakMailPakket());
  }

  function pakketHtml() {
    if (huidigeOrg().id === 'excel') return mailHtml();
    const r = staat.pakket;
    return `<div class="admin-section-title">Pakket maken</div>
    <div class="rs-kaart" id="rsPakket">
      <p class="rs-hint">Voor ${e(staat.klant)}, ${e(MAANDEN[staat.maand - 1])} ${e(staat.jaar)}. Upload hier de rapporten. Het pakket bevat dan de tekst van het rapport, dus je hebt in ChatGPT maar een bestand nodig.</p>
      <div class="rs-rij">
        <label class="rs-veld"><span>Rapport van deze maand (Word)</span><input type="file" id="rsRapportNu" accept=".docx,.pdf,.txt"><small>${staat.rapportNaam ? `Ingelezen: ${e(staat.rapportNaam)}` : 'De tekst gaat mee in het pakket.'}</small></label>
        <label class="rs-veld"><span>Rapport van vorige maand (Word)</span><input type="file" id="rsRapportVoor" accept=".docx,.pdf,.txt"><small>${staat.vorigNaam ? `Ingelezen: ${e(staat.vorigNaam)}` : 'Hier haal ik de next steps uit.'}</small></label>
      </div>
      ${staat.leesMelding ? `<p class="${staat.leesMelding.fout ? 'rs-fout' : 'rs-ok'}" role="status">${e(staat.leesMelding.tekst)}</p>` : ''}
      <label class="rs-veld rs-notities"><span>Wat moet ik weten over deze maand?</span><textarea id="rsContext" rows="3" placeholder="Optioneel. Bijvoorbeeld wat je hebt aangepast, wat de klant zei of wat er speelde.">${e(staat.context)}</textarea></label>
      <label class="rs-veld rs-notities"><span>Next steps van het vorige rapport (een per regel)</span><textarea id="rsPuntenTekst" rows="4">${e(staat.puntenTekst)}</textarea></label>
      <div id="rsPunten">${puntenHtml()}</div>
      <div class="rs-acties"><button type="button" id="rsStelVoor">Status voorstellen uit Google Ads wijzigingen</button></div>
      <details class="rs-details"><summary>Onderdelen (standaard alles aan)</summary>
        <div class="rs-opties">${OPTIES.map((o) => `<label><input type="checkbox" data-optie="${o[0]}"${staat.opties[o[0]] !== false ? ' checked' : ''}> ${e(o[1])}</label>`).join('')}</div>
      </details>
      <div class="rs-acties"><button type="button" id="rsMaakPakket" class="primary"${staat.pakketBezig ? ' disabled' : ''}>${staat.pakketBezig ? 'Pakket wordt gemaakt' : 'Maak pakket'}</button></div>
      ${staat.pakketMelding ? `<p class="${staat.pakketMelding.fout ? 'rs-fout' : 'rs-ok'}" role="status">${e(staat.pakketMelding.tekst)}</p>` : ''}
      ${r ? `<div class="rs-acties"><button type="button" id="rsKopieer">Kopieer voor ChatGPT</button><button type="button" id="rsDownload">Download als bestand</button></div>
        <textarea id="rsPakketTekst" class="rs-pakket-tekst" rows="16" readonly>${e(r.tekst)}</textarea>` : ''}
    </div>`;
  }

  function bouwPunten() {
    const oud = staat.punten;
    staat.punten = staat.puntenTekst.split('\n').map((t) => t.trim()).filter(Boolean).map((t) => {
      const eerder = oud.find((p) => p.tekst === t);
      return eerder || { tekst: t, status: '', toelichting: '' };
    });
  }

  function leesBestand(bestand) {
    return new Promise((ok, fout) => {
      const lezer = new FileReader();
      lezer.onload = () => ok(String(lezer.result).split(',')[1] || '');
      lezer.onerror = () => fout(new Error('Het bestand lezen mislukte.'));
      lezer.readAsDataURL(bestand);
    });
  }

  // Een geupload rapport en de next steps horen bij een klant en maand. Wissel je daarvan, dan gaan ze eruit,
  // zodat cijfers van de ene klant nooit in het pakket van een andere komen.
  const keuzeSleutel = () => `${staat.klant}|${staat.jaar}|${staat.maand}`;

  function wisOudeInvoer() {
    if (!staat.invoerSleutel || staat.invoerSleutel === keuzeSleutel()) return;
    Object.assign(staat, { invoerSleutel: '', rapportTekst: '', rapportCijfers: {}, rapportVerloop: {}, rapportNaam: '', vorigNaam: '', puntenTekst: '', punten: [], pakket: null, pakketMelding: null });
    staat.leesMelding = { fout: true, tekst: 'Je koos een andere klant of maand. Het ingelezen rapport en de next steps zijn gewist, upload ze opnieuw.' };
  }

  // Voorstel voor de status van de next steps, op basis van de wijzigingen in Google Ads. Vult alleen punten zonder status.
  async function stelStatusVoor() {
    const gekozen = keuzeSleutel();
    if (!staat.punten.length) { staat.leesMelding = { fout: true, tekst: 'Er zijn nog geen next steps om een voorstel voor te doen.' }; teken(); return; }
    staat.leesMelding = { tekst: 'De wijzigingen uit Google Ads worden opgehaald voor een voorstel. Dit kan even duren.' };
    teken();
    try {
      const r = await adminApi('/rapport-punten-voorstel', { method: 'POST', body: JSON.stringify({ klant: staat.klant, jaar: staat.jaar, maand: staat.maand, punten: staat.punten.map((p) => ({ tekst: p.tekst })) }) });
      if (gekozen !== keuzeSleutel()) return;
      (r.punten || []).forEach((v, i) => {
        const p = staat.punten[i];
        if (!p || p.status) return;
        p.hint = v.hint || '';
        if (v.status) { p.status = v.status; p.toelichting = p.toelichting || v.toelichting || ''; p.voorstel = true; }
      });
      const n = staat.punten.filter((p) => p.voorstel).length;
      staat.leesMelding = { tekst: n ? `Voor ${n} van de ${staat.punten.length} punten staat een voorstel klaar. Controleer ze en pas aan waar nodig. De rest moet je zelf bevestigen.` : 'Ik kon voor geen enkel punt een voorstel doen. Kies de statussen zelf.' };
    } catch (err) {
      staat.leesMelding = { fout: true, tekst: `Het voorstel maken mislukte: ${err.message}` };
    }
    teken();
  }

  async function leesRapport(bestand, soort) {
    const gekozen = keuzeSleutel();
    staat.leesMelding = { tekst: `${bestand.name} wordt ingelezen` };
    teken();
    try {
      const dataBase64 = await leesBestand(bestand);
      const r = await adminApi('/rapport-lees', { method: 'POST', body: JSON.stringify({ filename: bestand.name, contentType: bestand.type, dataBase64, maand: soort === 'nu' ? staat.maand : staat.maand - 1 || 12 }) });
      if (gekozen !== keuzeSleutel()) {
        staat.leesMelding = { fout: true, tekst: 'Je koos een andere klant of maand tijdens het inlezen. Upload het bestand opnieuw.' };
        teken();
        return;
      }
      staat.invoerSleutel = gekozen;
      if (soort === 'nu') {
        staat.rapportTekst = r.tekst; staat.rapportNaam = bestand.name; staat.rapportCijfers = r.cijfers || {};
        staat.rapportVerloop = r.verloopCijfers || {};
        const g = staat.rapportCijfers.googleAds;
        staat.leesMelding = g && g.conversies !== undefined ? { tekst: `${bestand.name} ingelezen. Google Ads conversies in het rapport: ${g.conversies}.` } : { fout: true, tekst: `${bestand.name} ingelezen, maar ik vond geen Google Ads conversies in de tabellen. Het portaal gebruikt dan de cijfers uit n8n, als die er zijn.` };
      }
      else {
        staat.vorigNaam = bestand.name;
        if ((r.nextSteps || []).length) { staat.puntenTekst = r.nextSteps.join('\n'); bouwPunten(); staat.leesMelding = { tekst: `${r.nextSteps.length} next steps gevonden in ${bestand.name}. Controleer ze en kies per punt de status.` }; teken(); await stelStatusVoor(); return; }
        else staat.leesMelding = { fout: true, tekst: `Geen next steps gevonden in ${bestand.name}. Plak ze zelf in het veld hieronder.` };
      }
    } catch (err) {
      staat.leesMelding = { fout: true, tekst: err.message };
    }
    teken();
  }

  function bindPakket(root) {
    const rn = root.querySelector('#rsRapportNu');
    if (rn) rn.addEventListener('change', () => { if (rn.files[0]) leesRapport(rn.files[0], 'nu'); });
    const rv = root.querySelector('#rsRapportVoor');
    if (rv) rv.addEventListener('change', () => { if (rv.files[0]) leesRapport(rv.files[0], 'voor'); });
    const c = root.querySelector('#rsContext');
    if (c) c.addEventListener('input', () => { staat.context = c.value; });
    const pt = root.querySelector('#rsPuntenTekst');
    if (pt) {
      pt.addEventListener('input', () => { staat.puntenTekst = pt.value; staat.invoerSleutel = keuzeSleutel(); });
      pt.addEventListener('change', () => { bouwPunten(); const el = root.querySelector('#rsPunten'); el.innerHTML = puntenHtml(); bindPunten(root); });
    }
    bindPunten(root);
    root.querySelectorAll('[data-optie]').forEach((cb) => cb.addEventListener('change', () => { staat.opties[cb.dataset.optie] = cb.checked; }));
    const sv = root.querySelector('#rsStelVoor');
    if (sv) sv.addEventListener('click', stelStatusVoor);
    const m = root.querySelector('#rsMaakPakket');
    if (m) m.addEventListener('click', () => maakPakket());
    const k = root.querySelector('#rsKopieer');
    if (k) k.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(staat.pakket.tekst); k.textContent = 'Gekopieerd'; } catch (err) { const t = root.querySelector('#rsPakketTekst'); t.select(); document.execCommand('copy'); k.textContent = 'Gekopieerd'; }
    });
    const d = root.querySelector('#rsDownload');
    if (d) d.addEventListener('click', () => {
      const blob = new Blob([staat.pakket.tekst], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = staat.pakket.bestandsnaam; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }

  function bindPunten(root) {
    root.querySelectorAll('[data-punt]').forEach((el) => {
      const zet = () => { const p = staat.punten[Number(el.dataset.punt)]; if (p) { p[el.dataset.veld] = el.value; if (el.dataset.veld === 'status') { p.voorstel = false; p.hint = ''; const rij = el.closest('.rs-punt'); if (rij) rij.querySelectorAll('.rs-voorstel, .rs-punt-hint').forEach((x) => x.remove()); } } };
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', zet);
    });
  }

  async function maakPakket() {
    const open = staat.punten.filter((p) => !p.status).length;
    const onbevestigd = staat.punten.filter((p) => p.voorstel).length;
    if (open && !window.confirm(`${open} actiepunten hebben nog geen status. Toch doorgaan?`)) return;
    if (onbevestigd && !window.confirm(`${onbevestigd} statussen zijn nog een voorstel uit de wijzigingen in Google Ads. Kloppen ze? Kies OK om door te gaan.`)) return;
    staat.pakketBezig = true; staat.pakketMelding = null; staat.pakket = null; teken();
    try {
      const r = await adminApi('/rapport-pakket', { method: 'POST', body: JSON.stringify({ klant: staat.klant, jaar: staat.jaar, maand: staat.maand, context: staat.context, rapportTekst: staat.rapportTekst, rapportCijfers: staat.rapportCijfers, verloopCijfers: staat.rapportVerloop, actiepunten: staat.punten, opties: Object.fromEntries(OPTIES.map((o) => [o[0], staat.opties[o[0]] !== false])) }) });
      staat.pakket = r;
      staat.pakketMelding = !r.conceptGeschreven ? { fout: true, tekst: `Pakket klaar, maar zonder concept learnings. ${r.conceptReden || ''}` } : r.rapportAanwezig ? { tekst: 'Pakket klaar. Upload het rapport en het pakket in ChatGPT.' } : { fout: true, tekst: 'Pakket klaar, maar de rapportcijfers van deze maand staan nog niet in n8n. Daardoor is er niets afgestemd met het rapport. Start eerst het rapport en maak het pakket daarna opnieuw.' };
      if (r.meldingen && r.meldingen.length) staat.pakketMelding = { ...staat.pakketMelding, tekst: `${staat.pakketMelding.tekst} Let op: ${r.meldingen.join(' ')}` };
    } catch (err) {
      staat.pakketMelding = { fout: true, tekst: err.message };
    }
    staat.pakketBezig = false;
    teken();
  }

  function teken() {
    wisOudeInvoer();
    const root = document.getElementById('viewRapportstart');
    root.innerHTML = `<div class="p-pagina">
      <div class="p-ov-kop"><div><h1>Rapportages</h1><p>Start de maandrapportage voor een klant. Dit is hetzelfde formulier als in n8n, met dezelfde handmatige velden.</p></div></div>
      <div id="rsFormulier">${formulierHtml()}</div>
      ${pakketHtml()}
      <div class="admin-section-title">Laatste starts</div>
      <p class="rs-hint">Klik op een start om de invoer over te nemen in het formulier.</p>
      <div id="rsLijst"></div>
    </div>`;
    bind(root);
    bindPakket(root);
    bindMail(root);
    tekenLijst();
    if (huidigeOrg().id === 'excel' && staat.voorbeeldKlant !== staat.klant) laadVoorbeelden();
  }

  async function ververs() {
    try {
      staat.starts = (await adminApi('/rapport-start/recent')).starts || [];
    } catch (err) {
      staat.starts = [];
    }
    tekenLijst();
    clearTimeout(staat.timer);
    if (staat.starts.some((s) => s.status === 'wacht' || s.status === 'bezig') && !document.getElementById('viewRapportstart').classList.contains('hidden')) {
      staat.timer = setTimeout(ververs, 15000);
    }
  }

  window.renderRapportStart = async function () {
    const root = document.getElementById('viewRapportstart');
    if (!staat.config) {
      root.innerHTML = '<div class="p-pagina"><p class="rs-hint">Laden</p></div>';
      try {
        staat.config = (await adminApi('/rapport-start/config')).organisaties;
      } catch (err) {
        root.innerHTML = `<div class="p-pagina"><p class="rs-fout">${e(err.message)}</p></div>`;
        return;
      }
      const m = vorigeMaand();
      staat.org = staat.config[0].id; staat.klant = staat.config[0].klanten[0]; staat.maand = m.maand; staat.jaar = m.jaar;
    }
    teken();
    ververs();
  };
})();
