// Confini dettagliati degli stati piccoli per "Indovina la nazione" (Vaticano, San Marino, Maldive, Tuvalu…), dai
// confini 1:10m di Natural Earth (pubblico dominio). Nella cartina di "Indovina la bandiera" (1:50m, in centesimi di
// grado) sono poligoni di pochi punti o mancano del tutto; qui sono in decimillesimi di grado (circa 11 m).
// Il Vaticano di Natural Earth è un quadratino di 100 m attorno a San Pietro: il suo confine si prende da
// OpenStreetMap (© OpenStreetMap contributors, ODbL), relazione 36989 scaricata da Overpass.
// Uso: node scripts/build-small-shapes.js <ne_10m_admin_0_countries.geojson> <vaticano.json>
// (https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson;
//  vaticano.json: risposta di https://overpass-api.de/api/interpreter alla richiesta "[out:json];relation(36989);out geom;")
// Scrive src/features/country/smallShapes.ts.
const fs = require('fs');
const path = require('path');

// Tenere allineati con src/features/country/orthographic.ts
const LAT_TOP = 84;
const UNIT = 10000; // decimillesimi di grado
/** Stati con il territorio principale più piccolo di così (gradi quadrati) prendono i confini dettagliati. */
const MAX_AREA = 0.4;
/** Tolleranza della semplificazione: 2 decimillesimi di grado, circa 20 m. */
const TOL = 2;

const root = path.join(__dirname, '..', 'src', 'features');
const geo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const codes = [...fs.readFileSync(path.join(root, 'flags', 'countries.ts'), 'utf8').matchAll(/"code":"([a-z]{2})"/g)].map((m) => m[1]);
const boxes = Object.fromEntries(
  [...fs.readFileSync(path.join(root, 'flags', 'countryBoxes.ts'), 'utf8').matchAll(/ {2}(\w\w): \[([^\]]+)\]/g)].map((m) => [m[1], m[2].split(',').map(Number)]),
);
const area = ([w, s, e, n]) => (e - w) * (n - s) * Math.cos((((s + n) / 2) * Math.PI) / 180);
const small = codes.filter((c) => !boxes[c] || area(boxes[c]) < MAX_AREA);

/** Anelli esterni di una relazione di OpenStreetMap: le vie si uniscono testa a coda. */
function osmRings(file) {
  const rel = JSON.parse(fs.readFileSync(file, 'utf8')).elements.find((e) => e.type === 'relation');
  const ways = rel.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry.map((p) => [p.lon, p.lat]));
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const rings = [];
  while (ways.length) {
    let ring = ways.shift();
    while (!same(ring[0], ring[ring.length - 1])) {
      const end = ring[ring.length - 1];
      const i = ways.findIndex((w) => same(w[0], end) || same(w[w.length - 1], end));
      if (i < 0) throw new Error('anello aperto nella relazione di OpenStreetMap');
      const w = ways.splice(i, 1)[0];
      ring = ring.concat((same(w[0], end) ? w : w.slice().reverse()).slice(1));
    }
    rings.push(ring);
  }
  return rings;
}
if (!process.argv[3]) throw new Error('manca il confine del Vaticano da OpenStreetMap (secondo argomento)');
// un poligono per anello (sono tutti esterni)
const OVERRIDE = { va: { type: 'MultiPolygon', coordinates: osmRings(process.argv[3]).map((r) => [r]) } };

const codeOf = (p) => [p.ISO_A2_EH, p.ISO_A2].find((k) => k && k !== '-99')?.toLowerCase() ?? '';
const partsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/** Semplificazione di Douglas-Peucker (come in build-world-map.js). */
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

const out = [];
for (const code of small) {
  const f = OVERRIDE[code] ? { geometry: OVERRIDE[code] } : geo.features.find((x) => codeOf(x.properties) === code && x.geometry);
  if (!f) throw new Error('confini mancanti: ' + code);
  let d = '';
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poly of partsOf(f.geometry)) {
    for (const ring of poly) {
      const q = ring.map(([lng, lat]) => [Math.round((lng + 180) * UNIT), Math.round((LAT_TOP - lat) * UNIT)]);
      // anello chiuso: si divide nel punto più lontano dal primo e si semplificano le due metà
      let k = 0;
      for (let i = 1; i < q.length; i++) if (Math.hypot(q[i][0] - q[0][0], q[i][1] - q[0][1]) > Math.hypot(q[k][0] - q[0][0], q[k][1] - q[0][1])) k = i;
      const s = [...simplify(q.slice(0, k + 1), TOL), ...simplify(q.slice(k), TOL).slice(1)].filter(
        (p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1],
      );
      if (s.length < 4) continue;
      const nums = [];
      for (let i = 1; i < s.length - 1; i++) nums.push(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      d += `M${s[0][0]} ${s[0][1]}l${nums.join(' ')}z`;
      for (const [x, y] of s) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
    }
  }
  if (!d) throw new Error('confini vuoti: ' + code);
  out.push([code, ...box, d.replace(/ -/g, '-')]);
}

let ts = `/**
 * Confini dettagliati degli stati piccoli (FILE GENERATO da scripts/build-small-shapes.js, non modificarlo a mano).
 * Natural Earth 1:10m (pubblico dominio); Vaticano da OpenStreetMap (© OpenStreetMap contributors, ODbL). Proiezione equirettangolare in decimillesimi di grado:
 * x = longitudine + 180, y = 84 - latitudine. Stesso formato di WORLD_FINE in src/features/flags/worldShapes.ts.
 */
import type { WorldShape } from '@/features/flags/worldShapes';

/** Unità dei numeri qui sotto: parti di grado. */
export const SMALL_UNIT = ${UNIT};
export const SMALL_SHAPES: WorldShape[] = ${JSON.stringify(out)};
`;
fs.writeFileSync(path.join(root, 'country', 'smallShapes.ts'), ts);
console.log('stati', out.length, small.join(' '), 'byte', ts.length);
