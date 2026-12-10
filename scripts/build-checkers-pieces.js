// Disegna le pedine della dama (rumore procedurale, nessuna immagine esterna).
// Uso: node scripts/build-checkers-pieces.js
// Per ogni stile: pedina e dama, bianche e nere (w, W, b, B), PNG 192×192 con trasparenza in
// assets/checkers/pieces/<stile>/, e l'elenco in src/features/checkers/pieceImages.ts.
const path = require('path');
const fs = require('fs');
const Jimp = require('jimp-compact');

const root = path.join(__dirname, '..');
const SIZE = 192;
/** Campioni per lato in ogni pixel (bordi lisci). */
const SS = 3;

// ---------- rumore (come in build-textures.js) ----------
function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function noise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = fade(x - xi);
  const yf = fade(y - yi);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
function fbm(x, y, seed, oct = 5) {
  let v = 0;
  let amp = 0.5;
  let tot = 0;
  for (let o = 0; o < oct; o++) {
    v += noise(x, y, seed + o * 101) * amp;
    tot += amp;
    x *= 2.03;
    y *= 2.03;
    amp *= 0.5;
  }
  return v / tot;
}
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- materiali: colore della superficie nel punto (u, v), tra -1 e 1 ----------
/**
 * `gloss`: quanto è lucido il riflesso in alto a sinistra; `crown`: colore della corona della dama.
 * I semi del rumore cambiano tra pedina e dama, così due pezzi vicini non sembrano fotocopie.
 */
const STYLES = {
  classiche: {
    gloss: 0.55,
    w: { crown: [196, 150, 40], color: (u, v, s) => mix([238, 235, 228], [226, 222, 214], fbm(u * 3, v * 3, s)) },
    b: { crown: [214, 170, 60], color: (u, v, s) => mix([44, 44, 48], [30, 30, 34], fbm(u * 3, v * 3, s)) },
  },
  legno: {
    gloss: 0.25,
    w: { crown: [120, 72, 30], color: (u, v, s) => wood(u, v, s, [232, 196, 146], [196, 150, 98]) },
    b: { crown: [226, 182, 90], color: (u, v, s) => wood(u, v, s, [104, 62, 36], [66, 36, 20]) },
  },
  marmo: {
    gloss: 0.4,
    w: { crown: [180, 140, 50], color: (u, v, s) => marble(u, v, s, [240, 238, 233], [150, 150, 155], 0.75) },
    b: { crown: [222, 184, 96], color: (u, v, s) => marble(u, v, s, [38, 42, 46], [205, 190, 160], 0.6) },
  },
  avorio: {
    gloss: 0.3,
    w: { crown: [150, 105, 50], color: (u, v, s) => streaks(u, v, s, [244, 232, 204], [224, 206, 168]) },
    b: { crown: [216, 176, 92], color: (u, v, s) => streaks(u, v, s, [52, 36, 30], [30, 20, 16]) },
  },
  pietra: {
    gloss: 0.08,
    w: { crown: [140, 104, 60], color: (u, v, s) => stone(u, v, s, [218, 204, 174], [178, 160, 128]) },
    b: { crown: [210, 178, 110], color: (u, v, s) => stone(u, v, s, [80, 88, 96], [48, 54, 60]) },
  },
  metallo: {
    gloss: 0.8,
    w: { crown: [190, 150, 60], color: (u, v, s) => brushed(u, v, s, [214, 218, 224], [168, 174, 182]) },
    b: { crown: [222, 180, 80], color: (u, v, s) => brushed(u, v, s, [72, 76, 84], [42, 45, 52]) },
  },
};
const STYLE_NAMES = Object.keys(STYLES);

/** Venature del legno: anelli allungati e un po' storti. */
function wood(u, v, s, light, dark) {
  const warp = fbm(u * 1.5, v * 1.5, s) * 2.2;
  const ring = 0.5 + 0.5 * Math.sin((u * 0.6 + v * 2.4 + warp) * 9);
  const fine = fbm(u * 2, v * 22, s + 9);
  return mix(dark, light, 0.25 + 0.55 * ring * (0.7 + 0.3 * fine) + 0.15 * fine);
}
/** Marmo: fondo leggermente nuvoloso con vene sottili. */
function marble(u, v, s, base, vein, strength) {
  const cloud = fbm(u * 2, v * 2, s);
  const t = Math.abs(Math.sin((u * 1.2 + v * 0.8) * 3 + fbm(u * 2.5, v * 2.5, s + 3) * 9));
  const veinT = Math.pow(1 - t, 14) * strength + Math.pow(1 - Math.abs(Math.sin((u - v) * 5 + cloud * 7)), 40) * 0.35;
  return mix(mix(base, vein, cloud * 0.12), vein, Math.min(1, veinT));
}
/** Avorio ed ebano: fibre fitte e parallele, poco contrastate. */
function streaks(u, v, s, light, dark) {
  const f = fbm(u * 1.2, v * 30, s);
  return mix(dark, light, 0.35 + 0.65 * f);
}
/** Pietra: grana fine con puntini chiari e scuri. */
function stone(u, v, s, light, dark) {
  const g = fbm(u * 6, v * 6, s);
  const speck = hash(Math.floor((u + 1) * 70), Math.floor((v + 1) * 70), s);
  let c = mix(dark, light, 0.3 + 0.6 * g);
  if (speck > 0.94) c = c.map((x) => x * 0.72);
  else if (speck < 0.05) c = c.map((x) => Math.min(255, x * 1.18));
  return c;
}
/** Metallo spazzolato: righe concentriche, come una moneta. */
function brushed(u, v, s, light, dark) {
  const r = Math.hypot(u, v);
  const a = Math.atan2(v, u);
  const lines = fbm(r * 60, a * 2, s);
  const sheen = 0.5 + 0.5 * Math.cos(a * 2 + 0.8);
  return mix(dark, light, 0.25 + 0.45 * sheen + 0.3 * lines);
}

// ---------- forma della pedina ----------
const R = 0.94; // raggio della pedina rispetto al riquadro (resta un filo di margine)
/** Da dove arriva la luce: in alto a sinistra. */
const LIGHT = [-0.6, -0.8];

/** Corona della dama (dentro il cerchio di raggio 1): vero se il punto è dentro. */
const CROWN = [
  [-0.62, 0.32],
  [-0.7, -0.32],
  [-0.34, -0.02],
  [0, -0.5],
  [0.34, -0.02],
  [0.7, -0.32],
  [0.62, 0.32],
];
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function crown(x, y) {
  if (inPoly(x, y, CROWN)) return true;
  if (y >= 0.36 && y <= 0.52 && Math.abs(x) <= 0.62) return true; // fascia
  // perle in cima alle punte
  for (const [px, py] of [
    [-0.7, -0.38],
    [0, -0.56],
    [0.7, -0.38],
  ])
    if (Math.hypot(x - px, y - py) < 0.1) return true;
  return false;
}
const CROWN_SCALE = 0.5; // la corona occupa la metà interna della pedina

/** Colore e copertura di un punto (u, v) del riquadro, tra -1 e 1. */
function sample(style, side, king, u, v, seed) {
  const d = Math.hypot(u, v);
  if (d > R) return null;
  const rr = d / R;
  const spec = STYLES[style];
  const mat = spec[side];
  let c = mat.color(u, v, seed);
  const nx = d > 0 ? u / d : 0;
  const ny = d > 0 ? v / d : 0;
  const facing = nx * LIGHT[0] + ny * LIGHT[1]; // > 0: la parte del bordo verso la luce
  let k = 1;

  // bordo smussato: chiaro verso la luce, scuro dall'altra parte, più scuro proprio sul bordo
  const bevel = smooth(0.82, 0.9, rr);
  k += bevel * facing * 0.32;
  k *= 1 - 0.3 * smooth(0.95, 1, rr);
  // solco inciso e anello rilevato, come le pedine vere
  const groove = Math.exp(-Math.pow((rr - 0.8) / 0.018, 2));
  k *= 1 - 0.35 * groove;
  const ring = (rr - 0.62) / 0.03;
  if (Math.abs(ring) < 1.6) k += Math.sign(ring) * -facing * 0.18 * Math.exp(-ring * ring * 0.6);
  // faccia superiore appena bombata
  if (rr < 0.6) k += (-(u * LIGHT[0] + v * LIGHT[1]) / R) * -0.08;

  // corona della dama, in rilievo
  if (king) {
    const cx = u / (R * CROWN_SCALE);
    const cy = v / (R * CROWN_SCALE);
    const e = 0.06;
    const inside = crown(cx, cy);
    const lit = (crown(cx + LIGHT[0] * e, cy + LIGHT[1] * e) ? 1 : 0) - (crown(cx - LIGHT[0] * e, cy - LIGHT[1] * e) ? 1 : 0);
    if (inside) {
      c = mix(c, mat.crown, 0.85);
      k += 0.1;
    }
    // ombra e luce sui bordi della corona (la luce arriva da in alto a sinistra)
    k += -lit * 0.28;
  }

  c = c.map((x) => x * k);
  // riflesso lucido in alto a sinistra
  const g = spec.gloss * Math.exp(-(Math.pow(u + 0.38, 2) + Math.pow(v + 0.42, 2)) / 0.07);
  c = mix(c, [255, 255, 255], Math.min(0.85, g * 0.7));
  return c;
}

async function render(style, code) {
  const side = code.toLowerCase();
  const king = code === code.toUpperCase();
  const seed = (STYLE_NAMES.indexOf(style) + 1) * 31 + (king ? 7 : 0) + (side === 'b' ? 3 : 0);
  const img = new Jimp(SIZE, SIZE);
  const d = img.bitmap.data;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const u = ((x + (sx + 0.5) / SS) / SIZE) * 2 - 1;
          const v = ((y + (sy + 0.5) / SS) / SIZE) * 2 - 1;
          const c = sample(style, side, king, u, v, seed);
          if (!c) continue;
          r += c[0];
          g += c[1];
          b += c[2];
          n++;
        }
      const o = (y * SIZE + x) * 4;
      if (n) {
        d[o] = clamp(r / n);
        d[o + 1] = clamp(g / n);
        d[o + 2] = clamp(b / n);
      }
      d[o + 3] = clamp((n / (SS * SS)) * 255);
    }
  const file = path.join(root, 'assets/checkers/pieces', style, `${FILE[code]}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await img.writeAsync(file);
}

/**
 * Nome del file: le dame finiscono con "k" (wk, bk), le pedine no (w, b).
 * Nomi diversi da maiuscole e minuscole: su Windows w.png e W.png sarebbero lo stesso file.
 */
const FILE = { w: 'w', b: 'b', W: 'wk', B: 'bk' };

async function main() {
  for (const style of STYLE_NAMES)
    for (const code of ['w', 'W', 'b', 'B']) {
      await render(style, code);
    }
  let ts = '/** Immagini delle pedine della dama (FILE GENERATO da scripts/build-checkers-pieces.js). */\n';
  ts += 'export const PIECE_IMAGES: Record<string, Record<string, number>> = {\n';
  for (const style of STYLE_NAMES) {
    ts += `  ${style}: {\n`;
    for (const code of ['w', 'W', 'b', 'B'])
      ts += `    ${code}: require('../../../assets/checkers/pieces/${style}/${FILE[code]}.png'),\n`;
    ts += '  },\n';
  }
  ts += '};\n';
  fs.writeFileSync(path.join(root, 'src/features/checkers/pieceImages.ts'), ts);
  console.log(`${STYLE_NAMES.length} stili, ${STYLE_NAMES.length * 4} immagini`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
