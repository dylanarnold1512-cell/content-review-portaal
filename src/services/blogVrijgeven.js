// Een blog met status Fout (bijvoorbeeld omdat er geen passende foto was) weer in de normale route zetten. Alleen de
// beheerder doet dit, na het kiezen van een foto. De blog gaat naar Ter review en de klant krijgt de gewone mail.
// De workflow "Stuur Review Email" kiest zelf de soort mail en plant zo nodig het automatisch publiceren.
const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.advertisr.nl').replace(/\/+$/, '');
const FOUT = 'Fout';

const fout = (status, melding) => Object.assign(new Error(melding), { status });

// deps: zetStatus(status, opmerkingen), haalFoto(), haalKlantRij(), fetchFn
async function geefVrij({ clientId, item, config, reviewAan }, deps) {
  if (!item || item.status !== FOUT) throw fout(409, 'Alleen een blog met status Fout kan worden vrijgegeven.');
  if (!item.wordpressPostId) throw fout(400, 'Deze blog heeft nog geen concept op de website.');
  if (!reviewAan) throw fout(400, 'Review staat uit voor deze klant.');
  const foto = await deps.haalFoto();
  if (!foto || !foto.url) throw fout(400, 'Kies eerst een foto bij deze blog.');
  const rij = await deps.haalKlantRij();
  const naar = String((rij && rij.notification_email) || '').trim();
  if (!naar) throw fout(400, 'Er staat geen e-mailadres voor de reviewmail bij deze klant.');

  await deps.zetStatus(config.statusValues.review, '');
  const terug = () => deps.zetStatus(FOUT, item.opmerkingenKlant || '');
  const body = {
    type: 'nieuw', to: naar, clientNaam: rij.client_name, blogTitel: item.titel, pageId: item.id,
    portaalSlug: rij.portaal_slug || clientId, eigenIdee: item.vanKlant === true
  };
  let res;
  try {
    res = await (deps.fetchFn || fetch)(`${N8N_BASE_URL}/webhook/stuur-review-email`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000)
    });
  } catch (err) {
    // Onbekend of n8n het verzoek kreeg. Niet terugzetten, anders kan de klant twee mails krijgen.
    throw fout(502, 'De blog staat op Ter review, maar onzeker is of de mail is verstuurd. Controleer dit in n8n.');
  }
  if (!res.ok) {
    await terug();
    throw fout(502, 'De mail kon niet worden verstuurd. De blog staat weer op Fout, probeer het opnieuw.');
  }
  return { ok: true, naar };
}

module.exports = { geefVrij };
