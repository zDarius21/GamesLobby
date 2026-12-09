// Stati confinanti (confine di terra) per "Indovina la nazione", dai confini 1:10m di Natural Earth (pubblico
// dominio): due stati confinano se hanno in comune almeno due vertici dei loro contorni (Natural Earth disegna una
// volta sola il confine tra due stati, quindi i vertici coincidono). Contano anche i territori d'oltremare
// (la Francia confina con il Brasile attraverso la Guyana francese).
// Uso: node scripts/build-borders.js <ne_10m_admin_0_countries.geojson>
// (https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson)
// Scrive src/features/country/borders.ts.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'src', 'features');
const geo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const codes = new Set([...fs.readFileSync(path.join(root, 'flags', 'countries.ts'), 'utf8').matchAll(/"code":"([a-z]{2})"/g)].map((m) => m[1]));

// Somaliland e Cipro del Nord sono a parte in Natural Earth: qui contano come Somalia e Cipro
const PARENT = { SOL: 'so', CYN: 'cy' };
const codeOf = (p) => PARENT[p.ADM0_A3] ?? [p.ISO_A2_EH, p.ISO_A2].find((k) => k && k !== '-99')?.toLowerCase() ?? '';
const partsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/** Stati che passano per ogni vertice. */
const owners = new Map();
for (const f of geo.features) {
  const code = codeOf(f.properties);
  if (!codes.has(code) || !f.geometry) continue;
  for (const poly of partsOf(f.geometry))
    for (const ring of poly)
      for (const [x, y] of ring) {
        const k = `${x.toFixed(6)},${y.toFixed(6)}`;
        let s = owners.get(k);
        if (!s) owners.set(k, (s = new Set()));
        s.add(code);
      }
}
const shared = new Map();
for (const s of owners.values()) {
  if (s.size < 2) continue;
  const a = [...s].sort();
  for (let i = 0; i < a.length; i++)
    for (let j = i + 1; j < a.length; j++) shared.set(`${a[i]}-${a[j]}`, (shared.get(`${a[i]}-${a[j]}`) ?? 0) + 1);
}
const pairs = [...shared].filter(([, n]) => n >= 2).map(([k]) => k).sort();

let ts = `/**
 * Coppie di stati confinanti, per terra (FILE GENERATO da scripts/build-borders.js, non modificarlo a mano).
 * Natural Earth 1:10m (pubblico dominio); contano anche i territori d'oltremare.
 */
export const BORDER_PAIRS: string[] = ${JSON.stringify(pairs)};
`;
fs.writeFileSync(path.join(root, 'country', 'borders.ts'), ts);
console.log('confini', pairs.length);
