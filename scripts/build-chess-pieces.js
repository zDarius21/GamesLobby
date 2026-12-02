// Converte i set di pezzi in SVG (assets/chess/pieces-src/<set>/*.svg) in PNG da 192 px (assets/chess/pieces/<set>/),
// usati dall'app, e scrive src/features/chess/pieceImages.ts.
// Serve il convertitore resvg, che non è tra le dipendenze del progetto:
//   npm install --no-save @resvg/resvg-js && node scripts/build-chess-pieces.js
// Provenienza e licenze dei set: assets/chess/CREDITI.md
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const SIZE = 192;
const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'assets', 'chess', 'pieces-src');
const outDir = path.join(root, 'assets', 'chess', 'pieces');
const PIECES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

const sets = fs.readdirSync(srcDir).filter((d) => fs.statSync(path.join(srcDir, d)).isDirectory()).sort();
let ts = '/** Immagini dei set di pezzi disegnati (FILE GENERATO da scripts/build-chess-pieces.js). */\n';
ts += 'export const PIECE_IMAGES: Record<string, Record<string, number>> = {\n';
for (const set of sets) {
  fs.mkdirSync(path.join(outDir, set), { recursive: true });
  ts += `  ${set}: {\n`;
  for (const p of PIECES) {
    const svg = fs.readFileSync(path.join(srcDir, set, `${p}.svg`), 'utf8');
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: SIZE } }).render().asPng();
    fs.writeFileSync(path.join(outDir, set, `${p}.png`), png);
    ts += `    ${p}: require('../../../assets/chess/pieces/${set}/${p}.png'),\n`;
  }
  ts += '  },\n';
  console.log(set, 'ok');
}
ts += '};\n';
fs.writeFileSync(path.join(root, 'src', 'features', 'chess', 'pieceImages.ts'), ts);
