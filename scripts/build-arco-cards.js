// Disegna le carte dell'Arcobaleno (nessuna immagine esterna): una PNG per ogni carta in assets/cards/arcobaleno/
// (nome = colore + valore, es. R7.png, BS.png, NQ.png; retro.png) e l'elenco in
// src/features/cards/components/arcoImages.ts.
// Serve il convertitore resvg, che non è tra le dipendenze del progetto:
//   npm install --no-save @resvg/resvg-js && node scripts/build-arco-cards.js
// I simboli di Salta, Inverti e Jolly vengono dal font MaterialCommunityIcons (già nel progetto con @expo/vector-icons),
// i numeri da un font di sistema in grassetto (Arial Black / Segoe UI Black / Arial).
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'assets', 'cards', 'arcobaleno');
const iconsDir = path.join(root, 'node_modules', '@expo', 'vector-icons', 'build', 'vendor', 'react-native-vector-icons');
const GLYPHS = require(path.join(iconsDir, 'glyphmaps', 'MaterialCommunityIcons.json'));
const ICON_FONT = path.join(iconsDir, 'Fonts', 'MaterialCommunityIcons.ttf');

/** Larghezza in pixel delle PNG (altezza × 1,5, come ARCO_RATIO). */
const WIDTH = 240;
const W = 200;
const H = 300;

const PALETTE = {
  R: { fill: '#e53935', dark: '#9f1d1a' },
  G: { fill: '#f2b705', dark: '#a87c00' },
  V: { fill: '#2e9e4f', dark: '#1b6633' },
  B: { fill: '#1e6fd9', dark: '#124a96' },
};
const WILD = { fill: '#1f1b2e', dark: '#0f0c19' };
const COLORS = ['R', 'G', 'V', 'B'];
const VALUES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'I', 'P'];
const NUM_FONT = "'Arial Black', 'Segoe UI Black', Arial, sans-serif";

const icon = (name) => `&#x${GLYPHS[name].toString(16)};`;

/** Cosa va al centro e negli angoli: testo (numeri, +2, +4) o simbolo. */
function glyph(v) {
  if (v === 'S') return { icon: 'cancel' };
  if (v === 'I') return { icon: 'swap-horizontal-bold' };
  if (v === 'J') return { icon: 'palette' };
  if (v === 'P') return { text: '+2' };
  if (v === 'Q') return { text: '+4' };
  return { text: v };
}

/** Testo o simbolo centrato in (x, y). */
function mark(g, x, y, size, fill, extra = '') {
  const font = g.text ? `font-family="${NUM_FONT}" font-weight="900"` : `font-family="Material Design Icons"`;
  const body = g.text ?? icon(g.icon);
  return `<text x="${x}" y="${y}" font-size="${size}" ${font} fill="${fill}" text-anchor="middle" dominant-baseline="central" ${extra}>${body}</text>`;
}

/** Quattro spicchi colorati in un quadrato arrotondato di lato `s` centrato nell'origine. */
function quarters(id, s, r) {
  const h = s / 2;
  return `
    <clipPath id="${id}"><rect x="${-h}" y="${-h}" width="${s}" height="${s}" rx="${r}"/></clipPath>
    <g clip-path="url(#${id})">
      <rect x="${-h}" y="${-h}" width="${h}" height="${h}" fill="${PALETTE.R.fill}"/>
      <rect x="0" y="${-h}" width="${h}" height="${h}" fill="${PALETTE.G.fill}"/>
      <rect x="${-h}" y="0" width="${h}" height="${h}" fill="${PALETTE.V.fill}"/>
      <rect x="0" y="0" width="${h}" height="${h}" fill="${PALETTE.B.fill}"/>
    </g>`;
}

const frame = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect x="0" y="0" width="${W}" height="${H}" rx="20" fill="#f8fafc"/>
  <clipPath id="card"><rect x="9" y="9" width="${W - 18}" height="${H - 18}" rx="13"/></clipPath>
  <g clip-path="url(#card)">${inner}</g>
</svg>`;

function front(color, v) {
  const wild = color === 'N';
  const pal = wild ? WILD : PALETTE[color];
  const g = glyph(v);
  const cornerSize = g.text && g.text.length > 1 ? 30 : 38;
  const corner = (rot) => `
    <g transform="rotate(${rot} ${W / 2} ${H / 2})">
      ${mark(g, 36, 40, cornerSize, '#fff')}
    </g>`;
  const bigSize = g.text ? (g.text.length > 1 ? 70 : 92) : 92;
  const center = wild
    ? `${quarters('q', 128, 32)}${mark(g, 0, 4, bigSize, '#fff', 'stroke="#111827" stroke-width="5" paint-order="stroke"')}`
    : `<rect x="-64" y="-64" width="128" height="128" rx="32" fill="#fff" opacity="0.96"/>${mark(g, 0, 4, bigSize, pal.fill)}`;
  return frame(`
    <rect x="0" y="0" width="${W}" height="${H}" fill="${pal.fill}"/>
    <rect x="-80" y="170" width="380" height="220" fill="${pal.dark}" opacity="0.35" transform="rotate(-28 100 250)"/>
    ${corner(0)}
    ${corner(180)}
    <g transform="translate(${W / 2} ${H / 2}) rotate(-8)">${center}</g>`);
}

function back() {
  return frame(`
    <rect x="0" y="0" width="${W}" height="${H}" fill="${WILD.fill}"/>
    <rect x="-80" y="170" width="380" height="220" fill="${WILD.dark}" opacity="0.5" transform="rotate(-28 100 250)"/>
    <g transform="translate(${W / 2} ${H / 2}) rotate(45)">${quarters('q', 100, 16)}</g>`);
}

function render(svg, file) {
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: WIDTH },
    font: { fontFiles: [ICON_FONT], loadSystemFonts: true, defaultFontFamily: 'Arial' },
  })
    .render()
    .asPng();
  fs.writeFileSync(path.join(outDir, file), png);
}

fs.mkdirSync(outDir, { recursive: true });
const codes = [...COLORS.flatMap((c) => VALUES.map((v) => c + v)), 'NJ', 'NQ'];
for (const code of codes) render(front(code[0], code[1]), `${code}.png`);
render(back(), 'retro.png');

let ts = "/** Immagini delle carte dell'Arcobaleno (FILE GENERATO da scripts/build-arco-cards.js). */\n";
ts += '/** Chiave: colore + valore della carta (es. "R7", "BS", "NQ"), cioè i primi due caratteri del codice. */\n';
ts += 'export const ARCO_CARD_IMAGES: Record<string, number> = {\n';
for (const code of codes) ts += `  ${code}: require('../../../../assets/cards/arcobaleno/${code}.png'),\n`;
ts += '};\n\n';
ts += "export const ARCO_BACK_IMAGE: number = require('../../../../assets/cards/arcobaleno/retro.png');\n";
fs.writeFileSync(path.join(root, 'src', 'features', 'cards', 'components', 'arcoImages.ts'), ts);
console.log(`${codes.length + 1} carte in ${path.relative(root, outDir)}`);
