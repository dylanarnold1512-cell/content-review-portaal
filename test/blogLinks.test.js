const test = require('node:test');
const assert = require('node:assert/strict');
const { haalBlogs, kiesBlogKandidaten, begrensBlogLinks } = require('../src/lp/blogLinks');

const antwoord = (data) => ({ ok: true, json: async () => data });

test('haalt alleen de blogcategorie op als het profiel die noemt', async () => {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    if (url.includes('categories?slug=kennisbank')) return antwoord([{ id: 7 }]);
    return antwoord([{ link: 'https://x.nl/blog-a/', title: { rendered: 'Een badkamer &#8211; zo doe je dat' }, excerpt: { rendered: '<p>Kort</p>' } }]);
  };
  const blogs = await haalBlogs({ bedrijf: { url: 'https://x.nl/' }, wordpress: { blogCategorie: 'kennisbank' } }, { fetchFn });
  assert.match(urls[1], /categories=7/);
  assert.equal(blogs[0].label.startsWith('Een badkamer'), true);
  const geen = await haalBlogs({ bedrijf: { url: 'https://x.nl' }, wordpress: { blogCategorie: 'bestaat-niet' } }, { fetchFn: async () => antwoord([]) });
  assert.deepEqual(geen, []);
});

test('alleen blogs met overlap in onderwerp, de plaatsnaam telt niet', () => {
  const blogs = [
    { label: 'Een kleine badkamer indelen', url: 'a' },
    { label: 'Loodgieter nodig in Haarlem', url: 'b' }
  ];
  const k = kiesBlogKandidaten(blogs, { onderwerp: 'Badkamer renoveren Haarlem', plaats: 'Haarlem' });
  assert.deepEqual(k.map((x) => x.url), ['a']);
  assert.equal(k[0].blog, true);
});

test('blogs alleen onderaan, hooguit twee, met de titel als linktekst', () => {
  const kandidaten = ['a', 'b', 'c'].map((x) => ({ label: `Blog ${x}`, url: `https://x.nl/${x}/`, blog: true })).concat([{ label: 'Pagina', url: 'https://x.nl/p/' }]);
  const slotData = {
    introText: 'Lees over [vergaderen](https://x.nl/a/) en onze [pagina](https://x.nl/p/).',
    offerItems: [{ href: 'https://x.nl/b/' }],
    linksItems: [
      { label: 'vergaderen', href: 'https://x.nl/a/' },
      { label: 'Pagina', href: 'https://x.nl/p/' },
      { label: 'x', href: 'https://x.nl/a/' },
      { label: 'x', href: 'https://x.nl/b/' },
      { label: 'x', href: 'https://x.nl/c/' }
    ]
  };
  begrensBlogLinks(slotData, kandidaten);
  assert.equal(slotData.introText, 'Lees over vergaderen en onze [pagina](https://x.nl/p/).');
  assert.equal(slotData.offerItems[0].href, '');
  assert.deepEqual(slotData.linksItems.map((i) => [i.label, i.href]), [['Blog a', 'https://x.nl/a/'], ['Pagina', 'https://x.nl/p/'], ['Blog b', 'https://x.nl/b/']]);
});
