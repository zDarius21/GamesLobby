// Disegna la cartina del mondo di "Indovina la bandiera" (assets/flags/world-map.png) dai confini degli stati
// di Natural Earth (pubblico dominio), in proiezione equirettangolare: x = longitudine, y = latitudine.
// Uso: node scripts/build-world-map.js <ne_50m_admin_0_countries.geojson>
// (https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson)
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

// Tenere allineati con src/features/flags/worldMap.ts
const W = 2048;
const LAT_TOP = 84;
const LAT_BOTTOM = -58;
const H = Math.round((W * (LAT_TOP - LAT_BOTTOM)) / 360);

const SEA = [170, 205, 235];
const LAND = [241, 237, 224];
const BORDER = [140, 140, 140];

const S = 2; // si disegna al doppio e poi si rimpicciolisce (bordi lisci)
const BW = W * S;
const BH = H * S;
const buf = new Uint8Array(BW * BH * 3);
for (let i = 0; i < BW * BH; i++) buf.set(SEA, i * 3);

const px = (lng) => ((lng + 180) / 360) * BW;
const py = (lat) => ((LAT_TOP - lat) / (LAT_TOP - LAT_BOTTOM)) * BH;

/** Riempie un poligono (anello esterno + buchi) con la regola pari-dispari. */
function fill(rings, color) {
  const edges = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = [px(ring[i][0]), py(ring[i][1])];
      const [x2, y2] = [px(ring[i + 1][0]), py(ring[i + 1][1])];
      if (y1 !== y2) edges.push([x1, y1, x2, y2]);
    }
  }
  let minY = Infinity, maxY = -Infinity;
  for (const [, y1, , y2] of edges) {
    minY = Math.min(minY, y1, y2);
    maxY = Math.max(maxY, y1, y2);
  }
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(BH - 1, Math.ceil(maxY)); y++) {
    const yc = y + 0.5;
    const xs = [];
    for (const [x1, y1, x2, y2] of edges) {
      if ((y1 <= yc && y2 > yc) || (y2 <= yc && y1 > yc)) xs.push(x1 + ((yc - y1) * (x2 - x1)) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.round(xs[k]));
      const b = Math.min(BW - 1, Math.round(xs[k + 1]));
      for (let x = a; x <= b; x++) buf.set(color, (y * BW + x) * 3);
    }
  }
}

/** Contorno: segmenti spessi circa 1 pixel della cartina finale. */
function stroke(ring, color) {
  for (let i = 0; i < ring.length - 1; i++) {
    const x1 = px(ring[i][0]), y1 = py(ring[i][1]);
    const x2 = px(ring[i + 1][0]), y2 = py(ring[i + 1][1]);
    // niente righe lungo i bordi della cartina (stati tagliati a ±180°)
    if (Math.abs(ring[i][0]) === 180 && ring[i][0] === ring[i + 1][0]) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x1 + ((x2 - x1) * k) / n);
      const y = Math.round(y1 + ((y2 - y1) * k) / n);
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < BW && yy < BH) buf.set(color, (yy * BW + xx) * 3);
      }
    }
  }
}

const geo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const polys = [];
for (const f of geo.features) {
  const g = f.geometry;
  if (!g) continue;
  if (g.type === 'Polygon') polys.push(g.coordinates);
  else if (g.type === 'MultiPolygon') polys.push(...g.coordinates);
}
for (const p of polys) fill(p, LAND);
for (const p of polys) for (const ring of p) stroke(ring, BORDER);

const png = new PNG({ width: W, height: H });
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < S; dy++)
      for (let dx = 0; dx < S; dx++) {
        const i = ((y * S + dy) * BW + x * S + dx) * 3;
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
      }
    const o = (y * W + x) * 4;
    png.data[o] = r / (S * S);
    png.data[o + 1] = g / (S * S);
    png.data[o + 2] = b / (S * S);
    png.data[o + 3] = 255;
  }
}
const out = path.join(__dirname, '..', 'assets', 'flags', 'world-map.png');
fs.writeFileSync(out, PNG.sync.write(png, { colorType: 2 }));
console.log('ok', W, 'x', H, fs.statSync(out).size, 'byte');

// Riquadro (ovest, sud, est, nord) del territorio principale di ogni stato del gioco: il pezzo più grande,
// così Alaska, Guyana francese o le isole lontane non allargano l'inquadratura.
const area = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(a / 2);
};
const codes = [...fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'flags', 'countries.ts'), 'utf8').matchAll(/"code":"([a-z]{2})"/g)].map((m) => m[1]);
const boxes = {};
for (const f of geo.features) {
  const p = f.properties;
  const code = [p.ISO_A2_EH, p.ISO_A2].find((k) => k && k !== '-99')?.toLowerCase();
  if (!code || !codes.includes(code) || boxes[code] || !f.geometry) continue;
  const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const main = parts.reduce((best, q) => (area(q[0]) > area(best[0]) ? q : best));
  const lngs = main[0].map((c) => c[0]);
  const lats = main[0].map((c) => c[1]);
  boxes[code] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)].map((v) => Math.round(v * 10) / 10);
}
const missing = codes.filter((c) => !boxes[c]);
if (missing.length) throw new Error('confini mancanti: ' + missing.join(' '));
let ts = `/** Riquadri [ovest, sud, est, nord] del territorio principale di ogni stato (FILE GENERATO da scripts/build-world-map.js). */
`;
ts += `export const COUNTRY_BOXES: Record<string, [number, number, number, number]> = {
`;
for (const c of Object.keys(boxes).sort()) ts += `  ${c}: [${boxes[c].join(', ')}],
`;
ts += `};
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', 'features', 'flags', 'countryBoxes.ts'), ts);
console.log('riquadri', Object.keys(boxes).length);
