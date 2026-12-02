// Disegna le texture della scacchiera e dei tavoli da gioco (rumore procedurale, nessuna immagine esterna).
// Uso: node scripts/build-textures.js [nome...]   (senza nomi le rifà tutte)
// Scacchiere 1024×1024 in assets/chess/boards/, tavoli 720×1440 in assets/tables/ (JPEG).
// La casa in alto a sinistra è chiara (a8 col Bianco sotto, h1 col Nero sotto).
const path = require('path');
const fs = require('fs');
const Jimp = require('jimp-compact');

const root = path.join(__dirname, '..');

// ---------- rumore ----------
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
/** Somma di ottave, tra 0 e 1. */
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
/** Distanza dal centro della cella più vicina (rumore "a celle", per la grana della pelle). */
function cells(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx + hash(xi + dx, yi + dy, seed);
      const cy = yi + dy + hash(xi + dx, yi + dy, seed + 7);
      best = Math.min(best, Math.hypot(x - cx, y - cy));
    }
  return best;
}
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const shade = (c, k) => c.map((v) => v * k);

async function save(file, w, h, pixel, quality = 82) {
  const img = new Jimp(w, h);
  const d = img.bitmap.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = pixel(x, y);
      const o = (y * w + x) * 4;
      d[o] = clamp(c[0]);
      d[o + 1] = clamp(c[1]);
      d[o + 2] = clamp(c[2]);
      d[o + 3] = 255;
    }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await img.quality(quality).writeAsync(file);
  console.log(path.relative(root, file), Math.round(fs.statSync(file).size / 1024), 'KB');
}

/** Scuro ai bordi dello schermo, per dare profondità al tavolo. */
function vignette(x, y, w, h, strength = 0.5) {
  const dx = (x / w - 0.5) * 2;
  const dy = (y / h - 0.5) * 2;
  const r = Math.min(1.4, Math.sqrt(dx * dx * 0.9 + dy * dy * 0.75));
  return 1 - strength * Math.pow(r / 1.4, 2.2) + 0.06 * Math.max(0, 1 - r);
}

// ---------- venature del legno ----------
/** Valore tra 0 (chiaro) e 1 (scuro) di una venatura che corre lungo l'asse x. */
function woodGrain(x, y, seed, scale = 1) {
  const warp = fbm(x * 0.0025 * scale, y * 0.012 * scale, seed, 4);
  const rings = 0.5 + 0.5 * Math.sin(y * 0.06 * scale + warp * 5.5);
  const fibers = fbm(x * 0.01 * scale, y * 0.6 * scale, seed + 50, 3);
  const pores = fbm(x * 0.05 * scale, y * 1.4 * scale, seed + 90, 2);
  return Math.max(0, Math.min(1, Math.pow(rings, 2.2) * 0.55 + fibers * 0.45 + (pores - 0.5) * 0.18 - 0.05));
}

// ---------- scacchiere ----------
const B = 1024;
const SQ = B / 8;
const isLight = (x, y) => (Math.floor(x / SQ) + Math.floor(y / SQ)) % 2 === 0;
/** Bordo leggermente smussato di ogni casa: luce in alto a sinistra, ombra in basso a destra. */
function bevel(x, y) {
  const u = x % SQ;
  const v = y % SQ;
  if (u < 1.5 || v < 1.5) return 1.07;
  if (u > SQ - 2 || v > SQ - 2) return 0.86;
  return 1;
}

/** Venatura del marmo tra 0 e 1: bande morbide e vene sottili che scorrono in diagonale. */
function marble(x, y, seed) {
  const t = fbm(x * 0.0022, y * 0.0022, seed, 5);
  const d = fbm(x * 0.02, y * 0.02, seed + 3, 3) * 0.6;
  const phase = (x * 0.0016 + y * 0.0026) * 7 + t * 13 + d;
  const soft = Math.pow(0.5 + 0.5 * Math.sin(phase), 5) * 0.4;
  const thin = Math.pow(1 - Math.abs(Math.sin(phase * 0.5 + 1.3)), 26);
  // seconde vene, più leggere e con un altro andamento
  const t2 = fbm(x * 0.003, y * 0.003, seed + 40, 4);
  const thin2 = Math.pow(1 - Math.abs(Math.sin((x * 0.0024 - y * 0.0011) * 6 + t2 * 10)), 30) * 0.55;
  return { soft, thin: Math.min(1, thin + thin2) };
}

const BOARDS = {
  // acero e noce, con la venatura di ogni casa diversa
  noce: (x, y) => {
    const i = Math.floor(x / SQ);
    const j = Math.floor(y / SQ);
    const seed = 11 + i * 17 + j * 31;
    const ox = hash(i, j, 3) * 4000;
    const light = isLight(x, y);
    const g = woodGrain(x + ox, y + hash(i, j, 5) * 4000, seed, light ? 1.15 : 0.9);
    const c = light ? mix([241, 220, 182], [214, 180, 130], g) : mix([150, 99, 60], [84, 50, 29], g);
    return shade(c, bevel(x, y));
  },
  // marmo bianco di Carrara e verde scuro, con le vene che attraversano le case come in una lastra
  marmo: (x, y) => {
    const light = isLight(x, y);
    const { soft, thin } = marble(x, y, light ? 21 : 71);
    const cloud = fbm(x * 0.006, y * 0.006, light ? 30 : 80, 4);
    if (light) {
      let c = mix([247, 246, 242], [221, 220, 217], cloud * 0.7);
      c = mix(c, [176, 178, 184], soft);
      c = mix(c, [120, 123, 132], thin * 0.7);
      return shade(c, bevel(x, y));
    }
    let c = mix([34, 88, 70], [13, 44, 35], cloud);
    c = mix(c, [74, 132, 110], soft);
    c = mix(c, [196, 226, 212], thin * 0.6);
    return shade(c, bevel(x, y));
  },
  // travertino chiaro con i suoi pori e ardesia scura a grana fine
  pietra: (x, y) => {
    const light = isLight(x, y);
    if (light) {
      const cloud = fbm(x * 0.006, y * 0.006, 31, 4);
      const streak = fbm(x * 0.003, y * 0.04, 32, 4);
      let c = mix([232, 221, 197], [206, 191, 160], cloud * 0.7 + Math.max(0, streak - 0.55) * 1.6);
      const pore = cells(x / 9, y / 4.5, 33);
      if (pore < 0.16) c = shade(c, 0.78 + pore * 1.2);
      return shade(c, bevel(x, y));
    }
    const n = fbm(x * 0.008, y * 0.008, 41, 4) * 0.6 + fbm(x * 0.06, y * 0.06, 43, 2) * 0.4;
    const sheen = Math.pow(fbm(x * 0.0015, y * 0.02, 45, 3), 3) * 0.5;
    return shade(mix(mix([78, 88, 96], [44, 52, 59], n), [104, 116, 126], sheen), bevel(x, y));
  },
};

// ---------- tavoli ----------
const TW = 720;
const TH = 1440;

const TABLES = {
  // panno verde da gioco: fibre fini e macchie leggere
  feltro: (x, y) => {
    const fine = noise(x * 0.7, y * 0.7, 3) - 0.5;
    const fiber = fbm(x * 0.15, y * 0.04, 5, 3) - 0.5;
    const mottle = fbm(x * 0.004, y * 0.004, 7, 4) - 0.5;
    const k = 1 + fine * 0.07 + fiber * 0.1 + mottle * 0.16;
    return shade([12, 104, 74], k * vignette(x, y, TW, TH, 0.55));
  },
  // piano in noce a doghe verticali
  noce: (x, y) => {
    const plank = Math.floor(x / 180);
    const px = x % 180;
    const g = woodGrain(y + hash(plank, 0, 9) * 5000, px + plank * 333, 60 + plank * 13, 0.8);
    let c = mix([142, 92, 54], [78, 46, 26], g);
    c = shade(c, 0.92 + hash(plank, 1, 9) * 0.14);
    if (px < 3) c = shade(c, 0.45);
    else if (px < 6) c = shade(c, 1.08);
    return shade(c, vignette(x, y, TW, TH, 0.55));
  },
  // pelle scura con la grana a "bolle" e una cucitura tutto intorno
  pelle: (x, y) => {
    const d = cells(x / 7, y / 7, 81);
    const pebble = Math.min(1, d * 1.35);
    const mottle = fbm(x * 0.006, y * 0.006, 83, 4);
    let c = mix([104, 52, 38], [62, 28, 20], mottle);
    c = shade(c, 0.78 + pebble * 0.3);
    // cucitura a 26 px dal bordo
    const m = 26;
    const onX = Math.abs(x - m) < 1.6 || Math.abs(x - (TW - m)) < 1.6;
    const onY = Math.abs(y - m) < 1.6 || Math.abs(y - (TH - m)) < 1.6;
    const inside = x >= m - 2 && x <= TW - m + 2 && y >= m - 2 && y <= TH - m + 2;
    if (inside && ((onX && Math.floor(y / 9) % 2 === 0) || (onY && Math.floor(x / 9) % 2 === 0))) c = [214, 184, 140];
    return shade(c, vignette(x, y, TW, TH, 0.5));
  },
};

(async () => {
  const only = process.argv.slice(2);
  for (const [name, fn] of Object.entries(BOARDS)) {
    if (only.length && !only.includes(name)) continue;
    await save(path.join(root, 'assets', 'chess', 'boards', `${name}.jpg`), B, B, fn, 84);
  }
  for (const [name, fn] of Object.entries(TABLES)) {
    if (only.length && !only.includes(`tavolo-${name}`) && !only.includes(name)) continue;
    await save(path.join(root, 'assets', 'tables', `${name}.jpg`), TW, TH, fn, 80);
  }
})();
