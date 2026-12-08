import { buildRingSet, coarseRings, GlobeView, graticulePath, parseRings, projectPoint, ringsPath, unproject } from '../orthographic';

const view = (lat: number, lng: number, zoom = 1): GlobeView => ({ lat, lng, r: 150 * zoom, cx: 160, cy: 160, w: 320, h: 320 });

/** Tutti i punti di un percorso SVG. */
const points = (d: string) => [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe('mappamondo', () => {
  it('legge i percorsi dei confini (relativi, più anelli)', () => {
    // x = lng + 180, y = 84 - lat, in centesimi di grado
    const rings = parseRings('M19000 4000l100 0 0 100zM0 0l10 0 0 10z');
    expect(rings).toHaveLength(2);
    expect(rings[0]).toEqual([
      [10, 44],
      [11, 44],
      [11, 43],
    ]);
  });

  it('il centro della vista finisce al centro, il punto opposto dietro', () => {
    const v = view(42, 12);
    const c = projectPoint(42, 12, v);
    expect(c.front).toBe(true);
    expect(c.x).toBeCloseTo(160);
    expect(c.y).toBeCloseTo(160);
    expect(projectPoint(-42, -168, v).front).toBe(false);
    // il nord sta in alto
    expect(projectPoint(60, 12, v).y).toBeLessThan(160);
    // l'est sta a destra
    expect(projectPoint(42, 30, v).x).toBeGreaterThan(160);
  });

  it('dal punto toccato si torna a latitudine e longitudine', () => {
    const v = view(30, -60, 2);
    for (const [lat, lng] of [
      [30, -60],
      [45, -40],
      [10, -80],
    ]) {
      const p = projectPoint(lat, lng, v);
      const back = unproject(p.x, p.y, v)!;
      expect(back.lat).toBeCloseTo(lat, 6);
      expect(back.lng).toBeCloseTo(lng, 6);
    }
    expect(unproject(0, 0, view(0, 0))).toBeNull(); // fuori dal globo
  });

  it('nessun punto disegnato fuori dal disco del globo', () => {
    for (const [lat, lng] of [
      [42, 12],
      [-30, -60],
      [70, 100],
      [0, 180],
      [-60, 30],
    ]) {
      const v = view(lat, lng);
      const d = ringsPath(coarseRings(), null, v);
      expect(d.length).toBeGreaterThan(1000);
      for (const [x, y] of points(d)) expect(Math.hypot(x - v.cx, y - v.cy)).toBeLessThanOrEqual(v.r + 0.2);
      for (const [x, y] of points(graticulePath(v))) expect(Math.hypot(x - v.cx, y - v.cy)).toBeLessThanOrEqual(v.r + 0.2);
    }
  });

  it('una forma metà davanti e metà dietro si chiude sul bordo del globo', () => {
    // quadrato sull'equatore tra -20° e 20° di longitudine, visto da 90° est: metà è dietro
    const set = buildRingSet([['zz', 0, 0, 0, 0, 'M16000 7400l4000 0 0 1000-4000 0z']]);
    const v = view(0, 90);
    const pts = points(ringsPath(set, null, v, 0));
    expect(pts.length).toBeGreaterThan(4);
    const onEdge = pts.filter(([x, y]) => Math.abs(Math.hypot(x - v.cx, y - v.cy) - v.r) < 0.2);
    expect(onEdge.length).toBeGreaterThanOrEqual(2);
    // tutto a sinistra (ovest) del centro
    for (const [x] of pts) expect(x).toBeLessThanOrEqual(v.cx);
    // e del tutto dietro: niente
    expect(ringsPath(set, null, view(0, -150))).toBe('');
  });
});
