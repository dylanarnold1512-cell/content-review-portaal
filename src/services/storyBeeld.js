// Tekent een story (1080x1920, JPG) van een foto uit de beeldbank, een korte tekst en het webadres.
// Staande foto's vullen het hele beeld. Liggende foto's komen in een kader op een vervaagde achtergrond,
// zodat ze niet onscherp worden. Boven en onder blijft ruimte vrij voor de knoppen van Instagram.
const path = require('path');
const sharp = require('sharp');
const { Resvg } = require('@resvg/resvg-js');

const W = 1080;
const H = 1920;
const LETTER = path.join(__dirname, '..', 'fonts', 'GeistStory-SemiBold.ttf');
const LETTERGROOTTE = 78;
const PER_REGEL = 22;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Verdeelt de tekst over regels zonder woorden af te breken.
function regels(tekst, max = PER_REGEL) {
  const uit = [];
  let regel = '';
  for (const woord of String(tekst || '').trim().split(/\s+/).filter(Boolean)) {
    const probeer = regel ? regel + ' ' + woord : woord;
    if (probeer.length > max && regel) { uit.push(regel); regel = woord; } else regel = probeer;
  }
  if (regel) uit.push(regel);
  return uit;
}

function veiligeKleur(k) {
  return /^#[0-9a-f]{6}$/i.test(String(k || '')) ? k : '#14142b';
}

function tekstlaag({ tekst, website, kleur }) {
  const lijst = regels(tekst);
  const hoog = LETTERGROOTTE * 1.14;
  const onder = 1400;
  const start = onder - (lijst.length - 1) * hoog;
  const site = String(website || '').trim();
  const pil = Math.min(920, Math.round(site.length * 23 + 96));
  const kop = lijst.map((r, i) => `<text x="80" y="${Math.round(start + i * hoog)}">${esc(r)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity=".72"/></linearGradient></defs>
<rect x="0" y="860" width="${W}" height="1060" fill="url(#g)"/>
<g font-family="Geist Story" font-size="${LETTERGROOTTE}" fill="#ffffff" letter-spacing="-2">${kop}</g>
<rect x="80" y="1456" width="${pil}" height="88" rx="44" fill="#ffffff"/>
<text x="${80 + pil / 2}" y="1514" text-anchor="middle" font-family="Geist Story" font-size="40" fill="${veiligeKleur(kleur)}">${esc(site)}</text></svg>`;
}

async function maakStory(foto, { tekst, website, kleur } = {}) {
  const recht = await sharp(foto).rotate().toBuffer({ resolveWithObject: true });
  const liggend = recht.info.width / recht.info.height > 0.85;
  const laag = new Resvg(tekstlaag({ tekst, website, kleur }), { font: { fontFiles: [LETTER], loadSystemFonts: false, defaultFontFamily: 'Geist Story' } }).render().asPng();
  let basis;
  const lagen = [];
  if (liggend) {
    basis = sharp(recht.data).resize(W, H, { fit: 'cover' }).blur(40).modulate({ brightness: 0.7 });
    const kader = await sharp(recht.data).resize(920, 800, { fit: 'cover', position: 'attention' }).composite([{ input: Buffer.from('<svg width="920" height="800"><rect width="920" height="800" rx="36"/></svg>'), blend: 'dest-in' }]).png().toBuffer();
    lagen.push({ input: laag, left: 0, top: 0 }, { input: kader, left: 80, top: 290 });
  } else {
    basis = sharp(recht.data).resize(W, H, { fit: 'cover', position: 'attention' });
    lagen.push({ input: laag, left: 0, top: 0 });
  }
  return basis.composite(lagen).flatten({ background: '#ffffff' }).jpeg({ quality: 86 }).toBuffer();
}

module.exports = { maakStory, regels, W, H };
