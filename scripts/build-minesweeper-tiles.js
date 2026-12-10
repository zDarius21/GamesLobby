// Disegna le caselle del campo minato (rumore procedurale, nessuna immagine esterna).
// Uso: node scripts/build-minesweeper-tiles.js
// Per ogni tema: casella coperta e scoperta, in due toni (a, b) che si alternano a scacchiera.
// PNG 96×96 in assets/minesweeper/<tema>/, e l'elenco in src/features/minesweeper/tileImages.ts.
const path = require('path');
const fs = require('fs');
const Jimp = require('jimp-compact');

const root = path.join(__dirname, '..');
const SIZE = 96;

// ---------- rumore (come in build-textures.js) ----------
function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Rumore che si ripete ogni `period` celle: le caselle si affiancano senza cuciture. */
function noise(x, y, seed, period) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = fade(x - xi);
  const yf = fade(y - yi);
  const w = (v) => ((v % period) + period) % period;
  const a = hash(w(xi), w(yi), seed);
  const b = hash(w(xi + 1), w(yi), seed);
  const c = hash(w(xi), w(yi + 1), seed);
  const d = hash(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
/** Somma di ottave, tra 0 e 1, ripetibile sul lato della casella (u, v tra 0 e 1). */
function fbm(u, v, seed, base = 4, oct = 4) {
  let val = 0;
  let amp = 0.5;
  let tot = 0;
  let f = base;
  for (let o = 0; o < oct; o++) {
    val += noise(u * f, v * f, seed + o * 101, f) * amp;
    tot += amp;
    f *= 2;
    amp *= 0.5;
  }
  return val / tot;
}
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

/** Rilievo: chiaro in alto a sinistra, scuro in basso a destra, largo `w` (tra 0 e 1). */
function bevel(u, v, w) {
  const edge = Math.min(u, v, 1 - u, 1 - v);
  if (edge > w) return 0;
  // in alto o a sinistra la luce, in basso o a destra l'ombra (lungo la diagonale si sceglie il più vicino)
  const lit = u < v ? u < 1 - v : v < 1 - u;
  return lit ? 1 : -1;
}

/**
 * Ogni tema: `hidden` e `open` danno il colore in (u, v) per il tono 0 o 1.
 * I semi cambiano tra i due toni, così le caselle vicine non sono identiche.
 */
const THEMES = {
  // grigio a rilievo, come i campi minati di una volta
  classico: {
    hidden: (u, v, t) => {
      const base = mix([192, 192, 192], [200, 200, 200], fbm(u, v, 3 + t) * 0.6);
      const b = bevel(u, v, 0.1);
      return b > 0 ? mix(base, [255, 255, 255], 0.85) : b < 0 ? mix(base, [110, 110, 110], 0.85) : base;
    },
    open: (u, v, t) => {
      const base = mix([189, 189, 189], [196, 196, 196], fbm(u, v, 9 + t) * 0.5);
      // righe sottili sui bordi in alto e a sinistra: la griglia
      return u < 0.025 || v < 0.025 ? [128, 128, 128] : base;
    },
  },
  // erba a due toni e terra, come un prato tagliato
  prato: {
    hidden: (u, v, t) => {
      const base = t ? [162, 209, 73] : [170, 215, 81];
      const blades = fbm(u * 1.2, v * 6, 21 + t, 6);
      const c = mix(base.map((x) => x * 0.9), base.map((x) => Math.min(255, x * 1.07)), blades);
      return bevel(u, v, 0.05) > 0 ? mix(c, [255, 255, 255], 0.18) : c;
    },
    open: (u, v, t) => {
      const base = t ? [215, 184, 153] : [229, 194, 159];
      const grain = fbm(u, v, 31 + t, 8);
      let c = mix(base.map((x) => x * 0.92), base.map((x) => Math.min(255, x * 1.05)), grain);
      const speck = hash(Math.floor(u * 48), Math.floor(v * 48), 41 + t);
      if (speck > 0.96) c = c.map((x) => x * 0.82);
      return c;
    },
  },
  // neve soffice sopra, ghiaccio sotto
  neve: {
    hidden: (u, v, t) => {
      const base = t ? [236, 244, 252] : [246, 250, 255];
      const soft = fbm(u, v, 51 + t, 3);
      let c = mix([214, 228, 242], base, 0.55 + 0.45 * soft);
      const sparkle = hash(Math.floor(u * 40), Math.floor(v * 40), 61 + t);
      if (sparkle > 0.985) c = [255, 255, 255];
      const b = bevel(u, v, 0.06);
      return b < 0 ? mix(c, [170, 196, 222], 0.5) : c;
    },
    open: (u, v, t) => {
      const base = t ? [176, 214, 236] : [188, 222, 242];
      const streak = fbm(u * 0.6 + v * 0.4, v * 0.6 - u * 0.4, 71 + t, 4);
      const crack = Math.pow(1 - Math.abs(Math.sin((u * 3 + v * 2 + fbm(u, v, 81 + t, 3) * 4) * Math.PI)), 30);
      return mix(mix(base.map((x) => x * 0.94), base, streak), [240, 250, 255], crack * 0.5);
    },
  },
};
const THEME_NAMES = Object.keys(THEMES);

async function render(theme, kind, tone) {
  const img = new Jimp(SIZE, SIZE);
  const d = img.bitmap.data;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const c = THEMES[theme][kind]((x + 0.5) / SIZE, (y + 0.5) / SIZE, tone);
      const o = (y * SIZE + x) * 4;
      d[o] = clamp(c[0]);
      d[o + 1] = clamp(c[1]);
      d[o + 2] = clamp(c[2]);
      d[o + 3] = 255;
    }
  const file = path.join(root, 'assets/minesweeper', theme, `${kind}-${tone ? 'b' : 'a'}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await img.writeAsync(file);
}

async function main() {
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
