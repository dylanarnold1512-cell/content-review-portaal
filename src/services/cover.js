// Coverdienst voor Blogr.: tekent een cover van 1600x900 zonder tekst in de beeldtaal van de klant.
// Twee typen: 'donker' (uitleg, symbool of metafoor) en 'licht' (stappen, checklists, gidsen).
// Het symbool kiest het onderwerp. Geen tekst in het beeld, zoals de Certo KYC cover regels voorschrijven.
const { Resvg } = require('@resvg/resvg-js');

const W = 1600;
const H = 900;
const SYMBOLEN = ['adres', 'checklist', 'dossier', 'schild', 'ubo', 'amlr'];

const THEMA = {
  donker: { kaart: '#1f1830', rand: '#E6DAF5', randOp: 0.55, vulOp: 0.35, inkt: '#E6DAF5', accent: '#D4FF5A', accent2: '#7E22CE', gat: '#16121C' },
  licht: { kaart: '#ffffff', rand: '#7E22CE', randOp: 0.18, vulOp: 0.18, inkt: '#16121C', accent: '#D4FF5A', accent2: '#7E22CE', gat: '#ffffff' }
};

function pseudo(seed) {
  let s = 0;
  for (const ch of String(seed || 'x')) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function achtergrond(type, seed) {
  if (type === 'licht') {
    return `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F1E8FB"/><stop offset=".55" stop-color="#E6DAF5"/><stop offset="1" stop-color="#D9C6F2"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<path d="M1180 80 L1420 410 L1180 740 L1300 740 L1560 410 L1300 80Z" fill="#7E22CE" fill-opacity=".10"/>`;
  }
  const r = pseudo(seed);
  let streken = '';
  for (let i = 0; i < 40; i += 1) {
    const x = Math.round(i * 40 + r() * 20);
    const w = Math.round(6 + r() * 22);
    streken += `<rect x="${x}" y="0" width="${w}" height="${H}" fill="url(#streep)" opacity="${(0.25 + r() * 0.7).toFixed(2)}"/>`;
  }
  return `<defs>
<radialGradient id="g1" cx=".38" cy=".55" r=".6" gradientTransform="translate(.38 .55) scale(1 1.15) translate(-.38 -.55)"><stop offset="0" stop-color="#7E22CE" stop-opacity=".55"/><stop offset="1" stop-color="#16121C" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx=".7" cy=".8" r=".45"><stop offset="0" stop-color="#7E22CE" stop-opacity=".35"/><stop offset="1" stop-color="#16121C" stop-opacity="0"/></radialGradient>
<linearGradient id="streep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6DAF5" stop-opacity="0"/><stop offset=".45" stop-color="#E6DAF5" stop-opacity=".10"/><stop offset="1" stop-color="#E6DAF5" stop-opacity="0"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="#16121C"/><rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>
${streken}
<g transform="translate(940 110) scale(1.9)" opacity=".14"><path d="M20 40 L220 300 L20 560 L120 560 L340 300 L120 40Z" fill="#E6DAF5"/></g>`;
}

function pin(P, x, y, s, kleur, gat) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M70 0c-38 0-68 30-68 68 0 48 68 112 68 112s68-64 68-112c0-38-30-68-68-68z" fill="${kleur}"/><circle cx="70" cy="68" r="24" fill="${gat}"/></g>`;
}

function regelsKaart(P, x, y, w, h, rijen, open) {
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="${P.kaart}" stroke="${P.rand}" stroke-opacity="${P.randOp}" stroke-width="3"/>`;
  s += `<rect x="${x + 60}" y="${y + 60}" width="260" height="26" rx="13" fill="${P.inkt}" fill-opacity=".85"/>`;
  const breed = [360, 420, 300, 380, 340];
  for (let i = 0; i < rijen; i += 1) {
    const cy = y + 160 + i * 80;
    const klaar = i < rijen - open;
    s += klaar
      ? `<circle cx="${x + 86}" cy="${cy}" r="18" fill="#7E22CE"/><path d="M${x + 77} ${cy}l7 7 12-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<circle cx="${x + 86}" cy="${cy}" r="18" fill="${P.kaart}" stroke="#7E22CE" stroke-width="4"/>`;
    s += `<rect x="${x + 128}" y="${cy - 10}" width="${breed[i % 5]}" height="20" rx="10" fill="${P.inkt}" fill-opacity="${klaar ? 0.18 : 0.10}"/>`;
  }
  return s;
}

const SCENES = {
  adres(P, type) {
    if (type === 'licht') {
      return regelsKaart(P, 470, 190, 620, 520, 4, 1) + `<rect x="530" y="640" width="180" height="34" rx="17" fill="${P.accent}"/>` + pin(P, 990, 150, 1, '#7E22CE', P.accent);
    }
    const ramen = [[600, 340], [684, 340], [768, 340], [600, 412], [684, 412], [768, 412], [600, 484], [768, 484]]
      .map(([x, y]) => `<rect x="${x}" y="${y}" width="56" height="44" rx="6"/>`).join('');
    return `<rect x="560" y="300" width="300" height="340" rx="14" fill="${P.kaart}" stroke="${P.rand}" stroke-opacity="${P.randOp}" stroke-width="6"/>
<g fill="${P.inkt}" fill-opacity="${P.vulOp}">${ramen}</g><rect x="684" y="560" width="56" height="80" rx="6" fill="${P.inkt}" fill-opacity=".55"/>
<path d="M880 470 C 960 470, 980 420, 1050 420" stroke="${P.accent}" stroke-width="6" stroke-dasharray="2 16" fill="none" stroke-linecap="round"/>
<g transform="translate(1028 330) scale(1.3)"><path d="M70 0c-38 0-68 30-68 68 0 48 68 112 68 112s68-64 68-112c0-38-30-68-68-68z" fill="${P.accent}"/><circle cx="70" cy="68" r="24" fill="${P.gat}"/></g>`;
  },
  checklist(P, type) {
    return regelsKaart(P, 470, 190, 620, 520, 4, 1) + `<rect x="530" y="640" width="180" height="34" rx="17" fill="${P.accent}"/>`
      + `<g transform="translate(1010 520)"><circle cx="90" cy="90" r="90" fill="#7E22CE"/><path d="M50 92l28 28 56-60" stroke="${P.accent}" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  },
  dossier(P, type) {
    const kaart = (x, y, o) => `<rect x="${x}" y="${y}" width="420" height="520" rx="26" fill="${P.kaart}" stroke="${P.rand}" stroke-opacity="${o}" stroke-width="3"/>`;
    return kaart(640, 150, P.randOp * 0.5) + kaart(570, 190, P.randOp * 0.8)
      + kaart(500, 230, P.randOp)
      + `<rect x="560" y="290" width="200" height="24" rx="12" fill="${P.inkt}" fill-opacity=".85"/>
<rect x="560" y="360" width="300" height="18" rx="9" fill="${P.inkt}" fill-opacity=".18"/><rect x="560" y="410" width="260" height="18" rx="9" fill="${P.inkt}" fill-opacity=".18"/><rect x="560" y="460" width="320" height="18" rx="9" fill="${P.inkt}" fill-opacity=".18"/>
<circle cx="640" cy="590" r="46" fill="#7E22CE"/><path d="M618 590l16 16 30-34" stroke="${P.accent}" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="710" y="570" width="190" height="40" rx="20" fill="${P.accent}"/>`;
  },
  schild(P, type) {
    return `<path d="M800 130 L1060 230 V470 C1060 620 940 730 800 780 C660 730 540 620 540 470 V230Z" fill="${P.kaart}" stroke="${P.rand}" stroke-opacity="${Math.min(1, P.randOp + 0.2)}" stroke-width="8"/>
<path d="M800 190 L1000 266 V470 C1000 590 910 676 800 718 C690 676 600 590 600 470 V266Z" fill="#7E22CE" fill-opacity="${type === 'licht' ? 0.9 : 0.55}"/>
<path d="M700 450l72 72 140-150" stroke="${P.accent}" stroke-width="28" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  },
  ubo(P, type) {
    const node = (x, y, r, vul) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${vul}" stroke="${P.rand}" stroke-opacity="${P.randOp}" stroke-width="4"/>`;
    const lijn = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${P.rand}" stroke-opacity="${Math.min(1, P.randOp + 0.15)}" stroke-width="6" stroke-linecap="round"/>`;
    return lijn(800, 250, 620, 450) + lijn(800, 250, 980, 450) + lijn(620, 450, 520, 650) + lijn(620, 450, 720, 650) + lijn(980, 450, 980, 650)
      + node(800, 250, 70, P.accent) + node(620, 450, 54, P.kaart) + node(980, 450, 54, P.kaart)
      + node(520, 650, 40, P.kaart) + node(720, 650, 40, P.kaart) + node(980, 650, 40, '#7E22CE')
      + `<path d="M772 250c0-20 12-34 28-34s28 14 28 34c0 14-10 24-28 24s-28-10-28-24z" fill="${P.gat}" opacity=".9"/>`;
  },
  amlr(P, type) {
    const pil = (x, y, w, vul, rand) => `<rect x="${x}" y="${y}" width="${w}" height="150" rx="75" fill="${vul}" stroke="${rand}" stroke-width="4"/>`;
    return pil(360, 375, 340, P.kaart, P.rand) + `<rect x="420" y="438" width="140" height="24" rx="12" fill="${P.inkt}" fill-opacity=".35"/><rect x="420" y="480" width="200" height="20" rx="10" fill="${P.inkt}" fill-opacity=".18"/>`
      + `<path d="M730 450 H870" stroke="${P.accent}" stroke-width="10" stroke-linecap="round" stroke-dasharray="2 20"/><path d="M850 410 L900 450 L850 490" stroke="${P.accent}" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      + pil(930, 375, 340, '#7E22CE', '#7E22CE') + `<rect x="990" y="438" width="140" height="24" rx="12" fill="${P.accent}"/><rect x="990" y="480" width="200" height="20" rx="10" fill="#ffffff" fill-opacity=".35"/>`;
  }
};

function maakSvg({ type, symbool, seed }) {
  const t = type === 'licht' ? 'licht' : 'donker';
  const s = SCENES[symbool] ? symbool : 'adres';
  const P = THEMA[t];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${achtergrond(t, seed)}${SCENES[s](P, t)}</svg>`;
}

function maakPng(opties) {
  const svg = maakSvg(opties);
  return new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
}

module.exports = { maakSvg, maakPng, SYMBOLEN };
