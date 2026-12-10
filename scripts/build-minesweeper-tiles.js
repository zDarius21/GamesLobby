// Disegna le caselle del campo minato (nessuna immagine esterna).
// Uso: node scripts/build-minesweeper-tiles.js
// Per ogni tema: casella coperta e scoperta, in due toni (a, b) che si alternano a scacchiera.
// PNG 128×128 in assets/minesweeper/<tema>/, e l'elenco in src/features/minesweeper/tileImages.ts.
const path = require('path');
const fs = require('fs');
const Jimp = require('jimp-compact');

const root = path.join(__dirname, '..');
const SIZE = 128;
/** Campioni per lato in ogni pixel (bordi lisci). */
const SS = 3;

const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Distanza con segno da un rettangolo arrotondato (negativa dentro), con u, v tra 0 e 1. */
function roundRect(u, v, inset, radius) {
  const hx = 0.5 - inset;
  const qx = Math.abs(u - 0.5) - (hx - radius);
  const qy = Math.abs(v - 0.5) - (hx - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

/** Granello leggero e ripetibile (per non avere colori del tutto piatti). */
function grain(u, v, seed) {
  let h = (Math.floor(u * 64) * 374761393 + Math.floor(v * 64) * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5;
}

/**
 * Ogni tema: `hidden` e `open` danno il colore in (u, v) per il tono 0 o 1.
 * Le caselle si affiancano senza cuciture: niente bordi esterni che raddoppiano tra due caselle vicine.
 */
const THEMES = {
  // grigio a rilievo, nitido, come i campi minati di una volta
  classico: {
    hidden: (u, v) => {
      const face = hex('#c9c9c9');
      const b = 0.09;
      const edge = Math.min(u, v, 1 - u, 1 - v);
      if (edge < b) {
        // in alto e a sinistra la luce, in basso e a destra l'ombra; agli angoli decide la diagonale
        const lit = u < v ? u < 1 - v : v < 1 - u;
        return lit ? hex('#f7f7f7') : hex('#7d7d7d');
      }
      // leggera sfumatura sulla faccia
      return mix(face, hex('#d4d4d4'), (1 - v) * 0.5);
    },
    open: (u, v) => {
      if (u < 1 / 64 || v < 1 / 64) return hex('#8e8e8e');
      return hex('#bdbdbd');
    },
  },
  // prato tagliato: due verdi pieni, terra chiara sotto
  prato: {
    hidden: (u, v, t) => {
      const top = hex(t ? '#a6d64f' : '#b2dd5c');
      const bottom = hex(t ? '#97ca42' : '#a3d14f');
      let c = mix(top, bottom, smooth(0, 1, v));
      // bordo in basso un filo più scuro: l'erba sembra un po' più alta della terra
      if (v > 0.93) c = c.map((x) => x * 0.9);
      return c.map((x) => x + grain(u, v, 3 + t) * 4);
    },
    open: (u, v, t) => {
      const base = hex(t ? '#e2c09c' : '#ebcca8');
      // ombra dell'erba vicina in alto: la terra sembra più bassa
      const shade = 1 - 0.1 * (1 - smooth(0, 0.12, v));
      return base.map((x) => x * shade + grain(u, v, 7 + t) * 5);
    },
  },
  // tema scuro: tessere arrotondate su fondo blu notte
  notte: {
    hidden: (u, v, t) => {
      const bg = hex('#0b1222');
      const d = roundRect(u, v, 0.045, 0.2);
      if (d > 0) return bg;
      const top = hex(t ? '#5b6b8c' : '#63749a');
      const bottom = hex(t ? '#3f4c69' : '#44526f');
      let c = mix(top, bottom, smooth(0.05, 0.95, v));
      // filo di luce sul bordo in alto
      const rim = 1 - smooth(0, 0.05, -d);
      c = mix(c, hex('#9fb0d4'), rim * 0.8 * (1 - smooth(0.15, 0.6, v)));
      // bordo morbido verso il fondo
      return mix(c, bg, smooth(-0.012, 0, d));
    },
    open: (u, v, t) => {
      const c = hex(t ? '#1a2336' : '#1e283d');
      // righe sottilissime tra le caselle
      if (u < 1 / 64 || v < 1 / 64) return hex('#121a2b');
      return c;
    },
  },
};
const THEME_NAMES = Object.keys(THEMES);

async function render(theme, kind, tone) {
  const img = new Jimp(SIZE, SIZE);
  const d = img.bitmap.data;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const c = THEMES[theme][kind]((x + (sx + 0.5) / SS) / SIZE, (y + (sy + 0.5) / SS) / SIZE, tone);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      const o = (y * SIZE + x) * 4;
      const n = SS * SS;
      d[o] = clamp(r / n);
      d[o + 1] = clamp(g / n);
      d[o + 2] = clamp(b / n);
      d[o + 3] = 255;
    }
  const file = path.join(root, 'assets/minesweeper', theme, `${kind}-${tone ? 'b' : 'a'}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await img.writeAsync(file);
}

async function main() {
  // via i temi che non ci sono più
  const dir = path.join(root, 'assets/minesweeper');
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    if (fs.statSync(path.join(dir, f)).isDirectory() && !THEME_NAMES.includes(f)) fs.rmSync(path.join(dir, f), { recursive: true });
  let ts = '/** Caselle del campo minato (FILE GENERATO da scripts/build-minesweeper-tiles.js). */\n';
  ts += 'export const TILE_IMAGES: Record<string, { hidden: [number, number]; open: [number, number] }> = {\n';
  for (const theme of THEME_NAMES) {
    for (const kind of ['hidden', 'open']) for (const tone of [0, 1]) await render(theme, kind, tone);
    const req = (kind) =>
      `[require('../../../assets/minesweeper/${theme}/${kind}-a.png'), require('../../../assets/minesweeper/${theme}/${kind}-b.png')]`;
    ts += `  ${theme}: {\n    hidden: ${req('hidden')},\n    open: ${req('open')},\n  },\n`;
  }
  ts += '};\n';
  fs.writeFileSync(path.join(root, 'src/features/minesweeper/tileImages.ts'), ts);
  console.log(`${THEME_NAMES.length} temi, ${THEME_NAMES.length * 4} caselle`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
