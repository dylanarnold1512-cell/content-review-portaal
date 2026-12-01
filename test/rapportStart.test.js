const test = require('node:test');
const assert = require('node:assert/strict');
const { start, recent } = require('../src/services/rapportStart');

function nepFetch(html, workflow) {
  const posts = [];
  global.fetch = async (url, opties) => {
    const u = String(url);
    if (u.includes('/form/') && (!opties || !opties.method)) return { ok: true, status: 200, text: async () => html };
    if (u.includes('/form/')) { posts.push(opties.body); return { ok: true, status: 200, text: async () => '' }; }
    if (u.includes('/api/v1/workflows/')) return { ok: true, status: 200, text: async () => JSON.stringify(workflow || {}) };
    return { ok: true, status: 200, text: async () => '{}' };
  };
  return posts;
}

test('start leest labels met enkele aanhalingstekens in het n8n formulier', async () => {
  process.env.N8N_API_KEY = 'x';
  const posts = nepFetch("<form><label class='form-label' for='field-0'>Klant</label><label class='form-label' for='field-1'>Maand overschrijven (1-12, leeglaten = vorige maand)</label><label class='form-label' for='field-2'>Jaar overschrijven (bijv. 2026, leeglaten = huidig jaar)</label></form>");
  const r = await start({ organisatieId: 'digital-impact', klant: 'SPAWW', maand: 5, jaar: 2026 });
  assert.equal(r.ok, true);
  assert.equal(posts[0].get('field-0'), 'SPAWW');
  assert.equal(posts[0].get('field-1'), '5');
});

test('start valt terug op de velden uit de workflow als de pagina geen labels toont', async () => {
  process.env.N8N_API_KEY = 'x';
  const wf = { nodes: [{ type: 'n8n-nodes-base.formTrigger', parameters: { formFields: { values: [{ fieldLabel: 'Klant' }, { fieldLabel: 'Maand overschrijven (1-12, leeglaten = vorige maand)' }, { fieldLabel: 'Jaar overschrijven (bijv. 2026, leeglaten = huidig jaar)' }] } } }] };
  const posts = nepFetch('<html><div id="app"></div></html>', wf);
  await start({ organisatieId: 'digital-impact', klant: 'SPAWW', maand: 5, jaar: 2026 });
  assert.equal(posts[0].get('field-0'), 'SPAWW');
  assert.equal(posts[0].get('field-2'), '2026');
});

test('start vindt een veld waarvan de tekst op de pagina anders is geschreven, via de workflow', async () => {
  process.env.N8N_API_KEY = 'x';
  const wf = { nodes: [{ type: 'n8n-nodes-base.formTrigger', parameters: { formFields: { values: [{ fieldLabel: 'Klant' }, { fieldLabel: 'Maand overschrijven (1-12, leeglaten = vorige maand)' }, { fieldLabel: 'Jaar overschrijven (bijv. 2026, leeglaten = huidig jaar)' }, { fieldLabel: 'Google Ads - Conversies overschrijven (leeglaten = automatisch)' }] } } }] };
  const html = "<label for='field-0'>Klant</label><label for='field-1'>Maand overschrijven (1-12, leeglaten = vorige maand)</label><label for='field-2'>Jaar overschrijven (bijv. 2026, leeglaten = huidig jaar)</label><label for='field-3'>Google Ads &#8211; Conversies overschrijven (leeglaten = automatisch)</label>";
  const posts = nepFetch(html, wf);
  await start({ organisatieId: 'digital-impact', klant: 'UNIT45', velden: { 'Google Ads - Conversies overschrijven (leeglaten = automatisch)': '9' } });
  assert.equal(posts[0].get('field-3'), '9');
});

test('recent geeft de ingevulde velden en notities per start terug', async () => {
  process.env.N8N_API_KEY = 'x';
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/data-tables/')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ organisatie: 'digital-impact', klant: 'SPAWW', maand: '2026-10', gestart: '2026-11-02T10:00:00.000Z', workflow_id: 'w1', velden: JSON.stringify({ 'Google Ads - Conversies overschrijven (leeglaten = automatisch)': '0', notities: 'let op' }) }, { organisatie: 'digital-impact', klant: 'UNIT45', maand: '2026-10', gestart: '2026-11-01T10:00:00.000Z', workflow_id: 'w1', velden: 'kapot' }] }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ data: [] }) };
  };
  const r = await recent(10);
  assert.equal(r[0].klant, 'SPAWW');
  assert.equal(r[0].organisatieId, 'digital-impact');
  assert.equal(r[0].jaar, 2026);
  assert.equal(r[0].maandNummer, 10);
  assert.equal(r[0].notities, 'let op');
  assert.deepEqual(r[0].velden, { 'Google Ads - Conversies overschrijven (leeglaten = automatisch)': '0' });
  assert.deepEqual(r[1].velden, {});
});

test('start kan de Excel rapportage starten met handmatige velden', async () => {
  process.env.N8N_API_KEY = 'x';
  const labels = ['Klant', 'Maand overschrijven (1-12, leeglaten = vorige maand)', 'Jaar overschrijven (bijv. 2026, leeglaten = huidig jaar)', 'Bestellingen/transacties handmatig (leeglaten = automatisch via GA4)', 'Netto omzet handmatig in euro (leeglaten = automatisch via GA4)', 'Google Ads conversies handmatig (leeglaten = automatisch)', 'Meta Ads aankopen handmatig (leeglaten = automatisch/gedeelde tabel)', 'Meta Ads omzet handmatig in euro (leeglaten = automatisch/gedeelde tabel)', 'Notities'];
  const html = labels.map((l, i) => `<label for='field-${i}'>${l}</label>`).join('');
  const posts = nepFetch(html);
  const r = await start({ organisatieId: 'excel', klant: 'JMB Bouw', maand: 3, jaar: 2026, velden: { 'Google Ads conversies handmatig (leeglaten = automatisch)': '8' }, notities: 'test' });
  assert.equal(r.ok, true);
  assert.equal(posts[0].get('field-0'), 'JMB Bouw');
  assert.equal(posts[0].get('field-5'), '8');
  assert.equal(posts[0].get('field-8'), 'test');
});

test('Digital Impact: Meta linkklikken en conversies gaan onder de nieuwe veldnaam mee, ook als ze onder de oude naam binnenkomen', async () => {
  process.env.N8N_API_KEY = 'x';
  const labels = ['Klant', 'Maand overschrijven (1-12, leeglaten = vorige maand)', 'Jaar overschrijven (bijv. 2026, leeglaten = huidig jaar)', 'Meta Ads - Linkklikken (handmatig, leeglaten = automatisch)', 'Meta Ads - Conversies (handmatig, leeglaten = automatisch, 0 mag)'];
  const wf = { nodes: [{ type: 'n8n-nodes-base.formTrigger', parameters: { formFields: { values: labels.map((fieldLabel) => ({ fieldLabel })) } } }] };
  const html = labels.map((l, i) => `<label for='field-${i}'>${l}</label>`).join('');
  let posts = nepFetch(html, wf);
  await start({ organisatieId: 'digital-impact', klant: 'Interfastfood', velden: { 'Meta Ads - Linkklikken (handmatig, leeglaten = automatisch)': '1245', 'Meta Ads - Conversies (handmatig, leeglaten = automatisch, 0 mag)': '0' } });
  assert.equal(posts[0].get('field-3'), '1245');
  assert.equal(posts[0].get('field-4'), '0');
  posts = nepFetch(html, wf);
  await start({ organisatieId: 'digital-impact', klant: 'SPAWW', velden: { 'Meta Ads - Klikken (handmatig, leeglaten = automatisch)': '51', 'Meta Ads - Conversies (handmatig, leeglaten = automatisch)': '9' } });
  assert.equal(posts[0].get('field-3'), '51');
  assert.equal(posts[0].get('field-4'), '9');
});

test('SPAWW kan LinkedIn conversies handmatig meegeven, andere klanten niet', async () => {
  process.env.N8N_API_KEY = 'x';
  const li = 'SPAWW - LinkedIn Ads conversies (handmatig, leeglaten = automatisch, 0 mag)';
  const labels = ['Klant', 'Maand overschrijven (1-12, leeglaten = vorige maand)', 'Jaar overschrijven (bijv. 2026, leeglaten = huidig jaar)', li];
  const wf = { nodes: [{ type: 'n8n-nodes-base.formTrigger', parameters: { formFields: { values: labels.map((fieldLabel) => ({ fieldLabel })) } } }] };
  const html = labels.map((l, i) => `<label for='field-${i}'>${l}</label>`).join('');
  let posts = nepFetch(html, wf);
  await start({ organisatieId: 'digital-impact', klant: 'SPAWW', velden: { [li]: '0' } });
  assert.equal(posts[0].get('field-3'), '0');
  posts = nepFetch(html, wf);
  await start({ organisatieId: 'digital-impact', klant: 'UNIT45', velden: { [li]: '5' } });
  assert.equal(posts[0].get('field-3'), null);
});
