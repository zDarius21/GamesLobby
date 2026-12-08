/**
 * Mappamondo: i confini di "Indovina la bandiera" trasformati in punti sulla sfera e disegnati in proiezione
 * ortografica (il globo visto da lontano). Le parti dietro il globo si tagliano sul bordo, seguendone la curva.
 * Solo calcoli, niente React: così si può provare con i test.
 */
import { WORLD_COARSE, WORLD_FINE, WorldShape } from '@/features/flags/worldShapes';
import { SMALL_SHAPES, SMALL_UNIT } from './smallShapes';

const RAD = Math.PI / 180;
// Proiezione dei dati (vedi scripts/build-world-map.js): x = lng + 180, y = 84 - lat, in centesimi di grado.
const LAT_TOP = 84;
const UNIT = 100;

/** Anelli (contorni chiusi) di un insieme di forme, come punti sulla sfera unitaria. */
export interface RingSet {
  /** x, y, z di tutti i punti, uno dopo l'altro. */
  xyz: Float64Array;
  /** Primo punto e numero di punti di ogni anello. */
  start: Int32Array;
  len: Int32Array;
  /** Centro dell'anello sulla sfera e raggio (radianti): per saltare subito quelli fuori vista. */
  center: Float64Array;
  radius: Float64Array;
  /** Riquadro [ovest, sud, est, nord] in gradi. */
  box: Float64Array;
  /** Codice dello stato di ogni anello ('' se non è nel gioco). */
  code: string[];
  /** Anelli di ogni stato. */
  byCode: Map<string, number[]>;
}

/** Inquadratura: centro del globo (gradi), raggio e centro in pixel, dimensioni della cornice. */
export interface GlobeView {
  lat: number;
  lng: number;
  r: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** Legge un percorso "Mx yl dx dy … z" (uno o più anelli) in anelli di [lng, lat]; `unit` = parti di grado. */
export function parseRings(d: string, unit = UNIT): [number, number][][] {
  const rings: [number, number][][] = [];
  for (const part of d.split('M')) {
    const nums = part.match(/-?\d+/g);
    if (!nums || nums.length < 6) continue;
    let x = Number(nums[0]);
    let y = Number(nums[1]);
    const ring: [number, number][] = [[x / unit - 180, LAT_TOP - y / unit]];
    for (let i = 2; i + 1 < nums.length; i += 2) {
      x += Number(nums[i]);
      y += Number(nums[i + 1]);
      ring.push([x / unit - 180, LAT_TOP - y / unit]);
    }
    rings.push(ring);
  }
  return rings;
}

/** Da latitudine e longitudine (gradi) al punto sulla sfera. */
export function toVec(lat: number, lng: number): [number, number, number] {
  const p = lat * RAD;
  const l = lng * RAD;
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
}

/** Un anello letto dai dati: codice dello stato e punti [lng, lat]. */
export type RawRing = { code: string; pts: [number, number][] };

export function rawRings(shapes: WorldShape[], unit = UNIT): RawRing[] {
  const all: RawRing[] = [];
  for (const s of shapes) for (const pts of parseRings(s[5], unit)) all.push({ code: s[0], pts });
  return all;
}

export function buildRingSet(shapes: WorldShape[], unit = UNIT): RingSet {
  return ringSetFrom(rawRings(shapes, unit));
}

function ringSetFrom(all: RawRing[]): RingSet {
  const total = all.reduce((n, r) => n + r.pts.length, 0);
  const set: RingSet = {
    xyz: new Float64Array(total * 3),
    start: new Int32Array(all.length),
    len: new Int32Array(all.length),
    center: new Float64Array(all.length * 3),
    radius: new Float64Array(all.length),
    box: new Float64Array(all.length * 4),
    code: [],
    byCode: new Map(),
  };
  let k = 0;
  all.forEach((ring, i) => {
    set.start[i] = k;
    set.len[i] = ring.pts.length;
    set.code.push(ring.code);
    if (ring.code) {
      const list = set.byCode.get(ring.code);
      if (list) list.push(i);
      else set.byCode.set(ring.code, [i]);
    }
    let sx = 0, sy = 0, sz = 0;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [lng, lat] of ring.pts) {
      const v = toVec(lat, lng);
      set.xyz[k * 3] = v[0];
      set.xyz[k * 3 + 1] = v[1];
      set.xyz[k * 3 + 2] = v[2];
      sx += v[0];
      sy += v[1];
      sz += v[2];
      w = Math.min(w, lng);
      e = Math.max(e, lng);
      s = Math.min(s, lat);
      n = Math.max(n, lat);
      k++;
    }
    const m = Math.hypot(sx, sy, sz) || 1;
    const c = [sx / m, sy / m, sz / m];
    set.center.set(c, i * 3);
    let far = 0;
    for (let j = set.start[i]; j < k; j++) {
      const dot = c[0] * set.xyz[j * 3] + c[1] * set.xyz[j * 3 + 1] + c[2] * set.xyz[j * 3 + 2];
      far = Math.max(far, Math.acos(Math.max(-1, Math.min(1, dot))));
    }
    set.radius[i] = far;
    set.box.set([w, s, e, n], i * 4);
  });
  return set;
}

// Si costruiscono alla prima richiesta (qualche decina di millisecondi).
let coarse: RingSet | null = null;
let fine: RingSet | null = null;
/** Per il globo intero. */
export const coarseRings = () => (coarse ??= buildRingSet(WORLD_COARSE));
/** Per lo zoom e per le sagome. */
export const fineRings = () => {
  if (!fine) {
    fine = ringSetFrom(withSmallShapes(rawRings(WORLD_FINE), rawRings(SMALL_SHAPES, SMALL_UNIT)));
  }
  return fine;
};

const boxOf = (pts: [number, number][]) => {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of pts) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return [w, s, e, n];
};

/**
 * Gli stati piccoli con i confini dettagliati al posto di quelli della cartina delle bandiere. Se uno di loro sta
 * dentro un altro stato (Vaticano e San Marino nell'Italia), anche il buco nell'altro stato prende i confini
 * dettagliati: altrimenti con lo zoom si vedrebbe il mare attorno.
 */
export function withSmallShapes(base: RawRing[], small: RawRing[]): RawRing[] {
  const detailed = new Set(small.map((r) => r.code));
  const old = base.filter((r) => detailed.has(r.code)).map((r) => ({ code: r.code, box: boxOf(r.pts) }));
  const out: RawRing[] = [];
  for (const r of base) {
    if (detailed.has(r.code)) continue;
    const b = boxOf(r.pts);
    // il buco ha lo stesso riquadro dello stato che ci sta dentro
    const hole = old.find((o) => o.box.every((v, i) => Math.abs(v - b[i]) < 0.015));
    if (hole) out.push(...small.filter((x) => x.code === hole.code).map((x) => ({ code: r.code, pts: x.pts })));
    else out.push(r);
  }
  return [...out, ...small];
}

/** Centro (gradi) e raggio (gradi d'arco) del territorio principale di uno stato, dai suoi confini. */
export function countryFocus(code: string): { lat: number; lng: number; radius: number } | null {
  const set = fineRings();
  const rings = set.byCode.get(code);
  if (!rings) return null;
  const near = mainRings(set, rings);
  // centro: media dei centri pesata con l'area (circa il raggio al quadrato)
  let x = 0, y = 0, z = 0;
  for (const i of near) {
    const w = set.radius[i] ** 2 + 1e-12;
    x += set.center[i * 3] * w;
    y += set.center[i * 3 + 1] * w;
    z += set.center[i * 3 + 2] * w;
  }
  const m = Math.hypot(x, y, z) || 1;
  const c = [x / m, y / m, z / m];
  let radius = 0;
  for (const i of near) {
    const dot = c[0] * set.center[i * 3] + c[1] * set.center[i * 3 + 1] + c[2] * set.center[i * 3 + 2];
    radius = Math.max(radius, Math.acos(Math.max(-1, Math.min(1, dot))) + set.radius[i]);
  }
  return { lat: Math.asin(c[2]) / RAD, lng: Math.atan2(c[1], c[0]) / RAD, radius: radius / RAD };
}

/** Rotazione dell'inquadratura: dal punto sulla sfera alle coordinate sullo schermo (z > 0 = davanti). */
function rotation(v: GlobeView) {
  const l = v.lng * RAD;
  const p = v.lat * RAD;
  return { sl: Math.sin(l), cl: Math.cos(l), sp: Math.sin(p), cp: Math.cos(p) };
}

/** Punto a schermo di una latitudine e longitudine; `front` dice se è sulla faccia visibile. */
export function projectPoint(lat: number, lng: number, v: GlobeView): { x: number; y: number; front: boolean } {
  const [X, Y, Z] = toVec(lat, lng);
  const { sl, cl, sp, cp } = rotation(v);
  const c = X * cl + Y * sl;
  const px = Y * cl - X * sl;
  const py = cp * Z - sp * c;
  const pz = sp * Z + cp * c;
  return { x: v.cx + v.r * px, y: v.cy - v.r * py, front: pz > 0 };
}

/** Il contrario: dal punto toccato sullo schermo a latitudine e longitudine (null fuori dal globo). */
export function unproject(x: number, y: number, v: GlobeView): { lat: number; lng: number } | null {
  const sx = (x - v.cx) / v.r;
  const sy = (v.cy - y) / v.r;
  const q = sx * sx + sy * sy;
  if (q > 1) return null;
  const sz = Math.sqrt(1 - q);
  const { sl, cl, sp, cp } = rotation(v);
  const X = -sl * sx - sp * cl * sy + cp * cl * sz;
  const Y = cl * sx - sp * sl * sy + cp * sl * sz;
  const Z = cp * sy + sp * sz;
  return { lat: Math.asin(Math.max(-1, Math.min(1, Z))) / RAD, lng: Math.atan2(Y, X) / RAD };
}

/** Semiampiezza (radianti) della parte di globo che sta nella cornice. */
function viewCone(v: GlobeView): number {
  const half = Math.hypot(Math.max(v.cx, v.w - v.cx), Math.max(v.cy, v.h - v.cy));
  return half >= v.r ? Math.PI / 2 : Math.asin(half / v.r);
}

/** Angolo tra -π e π. */
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const fmt = (n: number) => Math.round(n * 10) / 10;

let scratch = new Float64Array(3 * 1024);

/**
 * Percorso SVG degli anelli scelti (tutti se `rings` è null), visti dall'inquadratura.
 * `step`: distanza minima in pixel tra due punti disegnati (i punti più vicini si saltano).
 */
export function ringsPath(set: RingSet, rings: Iterable<number> | null, v: GlobeView, step = 1.2): string {
  const { sl, cl, sp, cp } = rotation(v);
  // direzione dello sguardo sulla sfera
  const vx = cp * cl, vy = cp * sl, vz = sp;
  const cone = viewCone(v);
  const out: string[] = [];
  let lx = 0, ly = 0;
  const point = (px: number, py: number, force: boolean, cmd: string) => {
    const x = v.cx + v.r * px;
    const y = v.cy - v.r * py;
    if (!force && Math.abs(x - lx) + Math.abs(y - ly) < step) return;
    out.push(`${cmd}${fmt(x)} ${fmt(y)}`);
    lx = x;
    ly = y;
  };
  /** Arco sul bordo del globo da `a0`, lungo `delta` radianti (con il segno). */
  const arc = (a0: number, delta: number) => {
    const n = Math.ceil(Math.abs(delta) / 0.08);
    for (let i = 1; i < n; i++) {
      const a = a0 + (delta * i) / n;
      point(Math.cos(a), Math.sin(a), false, 'L');
    }
  };

  const list = rings ?? Array.from({ length: set.len.length }, (_, i) => i);
  for (const i of list) {
    const c0 = set.center[i * 3] * vx + set.center[i * 3 + 1] * vy + set.center[i * 3 + 2] * vz;
    const dist = Math.acos(Math.max(-1, Math.min(1, c0)));
    if (dist > Math.min(Math.PI / 2, cone) + set.radius[i]) continue; // dietro il globo o fuori dalla cornice

    const n = set.len[i];
    if (scratch.length < n * 3) scratch = new Float64Array(n * 3);
    const P = scratch;
    let first = -1;
    for (let k = 0; k < n; k++) {
      const j = (set.start[i] + k) * 3;
      const X = set.xyz[j], Y = set.xyz[j + 1], Z = set.xyz[j + 2];
      const c = X * cl + Y * sl;
      P[k * 3] = Y * cl - X * sl;
      P[k * 3 + 1] = cp * Z - sp * c;
      const z = sp * Z + cp * c;
      P[k * 3 + 2] = z;
      if (z > 0 && first < 0) first = k;
    }
    if (first < 0) continue;

    point(P[first * 3], P[first * 3 + 1], true, 'M');
    let exitAng = 0;
    let acc = 0;
    let prev = 0;
    for (let s = 1; s <= n; s++) {
      const a = ((first + s - 1) % n) * 3;
      const b = ((first + s) % n) * 3;
      const za = P[a + 2], zb = P[b + 2];
      if (za > 0 && zb > 0) {
        if (s < n) point(P[b], P[b + 1], false, 'L');
      } else if (za > 0) {
        // esce dalla faccia visibile: punto sul bordo
        const t = za / (za - zb);
        const ex = P[a] + t * (P[b] - P[a]);
        const ey = P[a + 1] + t * (P[b + 1] - P[a + 1]);
        exitAng = Math.atan2(ey, ex);
        point(Math.cos(exitAng), Math.sin(exitAng), true, 'L');
        prev = exitAng;
        acc = 0;
        if (P[b] !== 0 || P[b + 1] !== 0) {
          const ang = Math.atan2(P[b + 1], P[b]);
          acc += wrap(ang - prev);
          prev = ang;
        }
      } else if (zb <= 0) {
        // resta dietro: si segue il giro attorno al globo, per sapere da che parte va l'arco sul bordo
        if (P[b] !== 0 || P[b + 1] !== 0) {
          const ang = Math.atan2(P[b + 1], P[b]);
          acc += wrap(ang - prev);
          prev = ang;
        }
      } else {
        // rientra: arco sul bordo, poi il punto di rientro
        const t = za / (za - zb);
        const ex = P[a] + t * (P[b] - P[a]);
        const ey = P[a + 1] + t * (P[b + 1] - P[a + 1]);
        const entAng = Math.atan2(ey, ex);
        acc += wrap(entAng - prev);
        arc(exitAng, acc);
        point(Math.cos(entAng), Math.sin(entAng), true, 'L');
        if (s < n) point(P[b], P[b + 1], false, 'L');
      }
    }
    out.push('Z');
  }
  return out.join('');
}

/** Linee di latitudine e longitudine ogni 30°, come punti sulla sfera. */
const GRATICULE: Float64Array[] = (() => {
  const lines: Float64Array[] = [];
  const line = (pts: [number, number][]) => {
    const a = new Float64Array(pts.length * 3);
    pts.forEach(([lat, lng], i) => a.set(toVec(lat, lng), i * 3));
    lines.push(a);
  };
  for (let lng = -180; lng < 180; lng += 30) line(Array.from({ length: 81 }, (_, i) => [-80 + i * 2, lng]));
  for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 181 }, (_, i) => [lat, -180 + i * 2]));
  return lines;
})();

/** Percorso SVG del reticolo (solo i tratti sulla faccia visibile). */
export function graticulePath(v: GlobeView): string {
  const { sl, cl, sp, cp } = rotation(v);
  const out: string[] = [];
  for (const a of GRATICULE) {
    let pen = false;
    for (let k = 0; k < a.length; k += 3) {
      const X = a[k], Y = a[k + 1], Z = a[k + 2];
      const c = X * cl + Y * sl;
      const z = sp * Z + cp * c;
      if (z <= 0) {
        pen = false;
        continue;
      }
      const x = v.cx + v.r * (Y * cl - X * sl);
      const y = v.cy - v.r * (cp * Z - sp * c);
      out.push(`${pen ? 'L' : 'M'}${fmt(x)} ${fmt(y)}`);
      pen = true;
    }
  }
  return out.join('');
}

/**
 * Territorio principale di uno stato: il pezzo più grande (per primo) e quelli che gli stanno vicini, così le
 * isole davanti alla costa ci sono ma l'Alaska o la Guyana francese no. "Vicino" vuol dire a meno di `gap` gradi
 * di mare da un pezzo già preso, a catena (così l'Indonesia resta intera). Le isole minuscole entrano solo se
 * sono a meno di `smallGap` gradi e non allungano la catena (le Ryukyu non trascinano la sagoma del Giappone).
 */
export function mainRings(set: RingSet, rings: number[], gap = 6, smallGap = 2): number[] {
  const main = rings.reduce((a, b) => (set.radius[b] > set.radius[a] ? b : a));
  const small = (i: number) => set.radius[i] < 0.1 * set.radius[main];
  // al massimo 40 punti per anello: per le distanze bastano
  const sample = (i: number) => {
    const n = set.len[i];
    const every = Math.max(1, Math.floor(n / 40));
    const out: number[] = [];
    for (let k = 0; k < n; k += every) out.push(set.start[i] + k);
    return out;
  };
  const samples = new Map(rings.map((i) => [i, sample(i)]));
  const centerAngle = (a: number, b: number) => {
    let dot = 0;
    for (let k = 0; k < 3; k++) dot += set.center[a * 3 + k] * set.center[b * 3 + k];
    return Math.acos(Math.max(-1, Math.min(1, dot)));
  };
  const close = (a: number, b: number) => {
    const maxGap = (small(b) ? smallGap : gap) * RAD;
    const cosGap = Math.cos(maxGap);
    if (centerAngle(a, b) - set.radius[a] - set.radius[b] > maxGap) return false;
    for (const p of samples.get(a)!)
      for (const q of samples.get(b)!) {
        const dot = set.xyz[p * 3] * set.xyz[q * 3] + set.xyz[p * 3 + 1] * set.xyz[q * 3 + 1] + set.xyz[p * 3 + 2] * set.xyz[q * 3 + 2];
        if (dot >= cosGap) return true;
      }
    return false;
  };
  const taken = [main];
  let rest = rings.filter((i) => i !== main);
  for (let k = 0; k < taken.length; k++) {
    const from = taken[k];
    if (small(from)) continue;
    const next = rest.filter((i) => close(from, i));
    if (next.length === 0) continue;
    taken.push(...next);
    rest = rest.filter((i) => !next.includes(i));
  }
  return taken;
}

/**
 * Sagoma del territorio principale di uno stato (più le isole vicine), vista dall'alto del suo centro e
 * adattata a un riquadro `w`×`h`. Restituisce null se lo stato non ha confini.
 */
export function silhouettePath(code: string, w: number, h: number, pad = 6): string | null {
  const set = fineRings();
  const rings = set.byCode.get(code);
  if (!rings) return null;
  const near = mainRings(set, rings);
  const m = near[0];
  const [mx, my, mz] = set.center.subarray(m * 3, m * 3 + 3);
  const view: GlobeView = { lat: Math.asin(mz) / RAD, lng: Math.atan2(my, mx) / RAD, r: 1, cx: 0, cy: 0, w: 1, h: 1 };
  // ingombro con raggio 1, poi raggio e centro per riempire il riquadro
  const { sl, cl, sp, cp } = rotation(view);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of near) {
    for (let k = set.start[i]; k < set.start[i] + set.len[i]; k++) {
      const X = set.xyz[k * 3], Y = set.xyz[k * 3 + 1], Z = set.xyz[k * 3 + 2];
      const c = X * cl + Y * sl;
      if (sp * Z + cp * c <= 0) continue;
      const x = Y * cl - X * sl;
      const y = -(cp * Z - sp * c);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (!isFinite(x0)) return null;
  const r = Math.min((w - 2 * pad) / Math.max(1e-6, x1 - x0), (h - 2 * pad) / Math.max(1e-6, y1 - y0));
  return ringsPath(set, near, { ...view, r, cx: w / 2 - r * ((x0 + x1) / 2), cy: h / 2 - r * ((y0 + y1) / 2), w, h }, 0.6);
}
