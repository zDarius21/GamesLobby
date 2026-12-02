// Genera la cartina vettoriale di "Indovina la bandiera" dai confini degli stati di Natural Earth (pubblico dominio),
// in proiezione equirettangolare: x = longitudine + 180, y = 84 - latitudine, in centesimi di grado.
// Uso: node scripts/build-world-map.js <ne_50m_admin_0_countries.geojson>
// (https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson)
// Scrive src/features/flags/worldShapes.ts (forme, in due livelli di dettaglio) e src/features/flags/countryBoxes.ts.
const fs = require('fs');
const path = require('path');

// Tenere allineati con src/features/flags/LocationMap.tsx
const LAT_TOP = 84;
const UNIT = 100; // centesimi di grado

const geo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const flagsDir = path.join(__dirname, '..', 'src', 'features', 'flags');
const codes = [...fs.readFileSync(path.join(flagsDir, 'countries.ts'), 'utf8').matchAll(/"code":"([a-z]{2})"/g)].map((m) => m[1]);
const codeOf = (p) => [p.ISO_A2_EH, p.ISO_A2].find((k) => k && k !== '-99')?.toLowerCase() ?? '';
const partsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/** Semplificazione di Douglas-Peucker (tolleranza in centesimi di grado). */
function simplify(pts, tol) {
  if (pts.length <= 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let best = -1, far = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > far) [far, best] = [d, i];
    }
    if (far > tol && best > 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return Math.abs(a / 2);
};

/** Forme di tutti gli stati (Antartide esclusa: è fuori dalla cartina) con tolleranza e area minima date. */
function shapes(tol, minArea) {
  const out = [];
  for (const f of geo.features) {
    if (!f.geometry) continue;
    const code = codeOf(f.properties);
    if (code === 'aq') continue;
    let d = '';
    let box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const poly of partsOf(f.geometry)) {
      for (const ring of poly) {
        const q = ring.map(([lng, lat]) => [Math.round((lng + 180) * UNIT), Math.round((LAT_TOP - lat) * UNIT)]);
        if (ringArea(q) < minArea) continue;
        // anello chiuso: si divide nel punto più lontano dal primo e si semplificano le due metà
        let k = 0;
        for (let i = 1; i < q.length; i++) if (Math.hypot(q[i][0] - q[0][0], q[i][1] - q[0][1]) > Math.hypot(q[k][0] - q[0][0], q[k][1] - q[0][1])) k = i;
        const s = [...simplify(q.slice(0, k + 1), tol), ...simplify(q.slice(k), tol).slice(1)].filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
        if (s.length < 4) continue;
        // primo punto assoluto, poi spostamenti relativi
        const nums = [];
        for (let i = 1; i < s.length - 1; i++) nums.push(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
        d += `M${s[0][0]} ${s[0][1]}l${nums.join(' ')}z`;
        for (const [x, y] of s) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
      }
    }
    if (d) out.push([codes.includes(code) ? code : '', ...box, d.replace(/ -/g, '-')]);
  }
  return out;
}

const fine = shapes(2, 0);
const coarse = shapes(12, 400);
const count = (list) => list.reduce((n, s) => n + s[5].length, 0);
let ts = `/**
 * Cartina del mondo per "Indovina la bandiera" (FILE GENERATO da scripts/build-world-map.js, non modificarlo a mano).
 * Confini degli stati di Natural Earth (pubblico dominio), proiezione equirettangolare in centesimi di grado:
 * x = longitudine + 180, y = 84 - latitudine. Ogni forma: [codice dello stato o '', x0, y0, x1, y1, percorso SVG].
 */
export type WorldShape = [string, number, number, number, number, string];
`;
ts += `/** Per il mondo intero e le zone grandi. */\nexport const WORLD_COARSE: WorldShape[] = ${JSON.stringify(coarse)};\n`;
ts += `/** Per lo zoom. */\nexport const WORLD_FINE: WorldShape[] = ${JSON.stringify(fine)};\n`;
fs.writeFileSync(path.join(flagsDir, 'worldShapes.ts'), ts);
console.log('forme', fine.length, 'dettaglio', count(fine), 'byte, semplici', count(coarse), 'byte');

// Riquadro (ovest, sud, est, nord) del territorio principale di ogni stato del gioco: il pezzo più grande,
// così Alaska, Guyana francese o le isole lontane non allargano l'inquadratura.
const boxes = {};
for (const f of geo.features) {
  const code = codeOf(f.properties);
  if (!code || !codes.includes(code) || boxes[code] || !f.geometry) continue;
  const main = partsOf(f.geometry).reduce((best, q) => (ringArea(q[0]) > ringArea(best[0]) ? q : best));
  const lngs = main[0].map((c) => c[0]);
  const lats = main[0].map((c) => c[1]);
  boxes[code] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)].map((v) => Math.round(v * 10) / 10);
}
const missing = codes.filter((c) => !boxes[c]);
if (missing.length) throw new Error('confini mancanti: ' + missing.join(' '));
let bx = `/** Riquadri [ovest, sud, est, nord] del territorio principale di ogni stato (FILE GENERATO da scripts/build-world-map.js). */\n`;
bx += `export const COUNTRY_BOXES: Record<string, [number, number, number, number]> = {\n`;
for (const c of Object.keys(boxes).sort()) bx += `  ${c}: [${boxes[c].join(', ')}],\n`;
bx += `};\n`;
fs.writeFileSync(path.join(flagsDir, 'countryBoxes.ts'), bx);
console.log('riquadri', Object.keys(boxes).length);
