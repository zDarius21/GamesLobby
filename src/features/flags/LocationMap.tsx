import { Ionicons } from '@expo/vector-icons';
import { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, PanResponder, Pressable, Text, View } from 'react-native';
import Animated, { Easing, SharedValue, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useAnimFactor } from '@/ui/animationSpeed';
import { COUNTRY_BOXES } from './countryBoxes';
import { countryOf, proximity } from './engine';
import { WORLD_COARSE, WORLD_FINE } from './worldShapes';

// Proiezione di scripts/build-world-map.js (tenere allineati i valori): x = lng + 180, y = 84 - lat, in gradi;
// le forme sono in centesimi di grado.
const LAT_TOP = 84;
const LAT_BOTTOM = -58;
const WORLD_W = 360;
const WORLD_H = LAT_TOP - LAT_BOTTOM;
const UNIT = 100;
/** Zoom massimo: gradi di longitudine visibili. */
const MIN_SPAN = 3;
/** Sopra questa larghezza (in gradi) bastano le forme semplificate. */
const COARSE_SPAN = 45;

const SEA = '#aacdeb';
const LAND = '#f1ede0';
const BORDER = '#8c8c8c';
const TARGET = '#fcd34d';
const TARGET_BORDER = '#b45309';

/** Inquadratura: centro (in gradi, x 0..360, y 0..142) e gradi di longitudine visibili. */
type Cam = { cx: number; cy: number; span: number };

const toMap = (lat: number, lng: number) => ({ x: lng + 180, y: LAT_TOP - Math.max(LAT_BOTTOM, Math.min(LAT_TOP, lat)) });

function clampCam(c: Cam, w: number, h: number): Cam {
  const span = Math.min(WORLD_W, Math.max(MIN_SPAN, c.span));
  const vh = (span * h) / w;
  return {
    span,
    cx: Math.min(WORLD_W - span / 2, Math.max(span / 2, c.cx)),
    cy: vh >= WORLD_H ? WORLD_H / 2 : Math.min(WORLD_H - vh / 2, Math.max(vh / 2, c.cy)),
  };
}

/** Inquadratura iniziale: lo stato intero con un po' di contorno. */
function countryCam(code: string, w: number, h: number): Cam {
  const c = countryOf(code);
  const [west, south, east, north] = COUNTRY_BOXES[code] ?? [c.lng - 1, c.lat - 1, c.lng + 1, c.lat + 1];
  const p = toMap(c.lat, c.lng);
  return clampCam({ cx: p.x, cy: p.y, span: Math.max(24, (east - west) * 2.6, ((north - south) * 2.6 * w) / h) }, w, h);
}

function proxColor(p: number): string {
  if (p >= 90) return '#d97706';
  if (p >= 70) return '#f59e0b';
  return '#64748b';
}

/** Segnaposto che segue la cartina mentre la si sposta, senza cambiare grandezza. */
function Marker({ x, y, size, s, tx, ty, children }: { x: number; y: number; size: number; s: SharedValue<number>; tx: SharedValue<number>; ty: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x * s.value + tx.value - size / 2 }, { translateY: y * s.value + ty.value - size / 2 }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      {children}
    </Animated.View>
  );
}

/** Spillo dello stato da indovinare, con un alone che pulsa. */
function PinDot() {
  const f = useAnimFactor();
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1400 * f, easing: Easing.out(Easing.quad) }), -1, false);
  }, [pulse, f]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.6 * (1 - pulse.value),
    transform: [{ scale: 0.6 + pulse.value * 1.8 }],
  }));
  return (
    <>
      <Animated.View style={[{ position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: '#dc2626' }, ring]} />
      <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: '#dc2626', borderWidth: 3, borderColor: '#fff' }} />
    </>
  );
}

function MapButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}>
      {({ pressed }) => (
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? 'rgba(15,23,42,0.9)' : 'rgba(15,23,42,0.7)' }}>
          <Ionicons name={icon} size={19} color="#fff" />
        </View>
      )}
    </Pressable>
  );
}

/**
 * Dove si trova lo stato: cartina vettoriale ingrandita sulla sua zona, con lo stato colorato, lo spillo e i puntini
 * degli stati provati. Si sposta trascinando, si ingrandisce pizzicando o con un doppio tocco.
 */
export function LocationMap({ code, guesses = [], width: W, height: H }: { code: string; guesses?: string[]; width: number; height: number }) {
  const c = countryOf(code);
  const home = useMemo(() => countryCam(code, W, H), [code, W, H]);
  const [cam, setCam] = useState(home);
  const [touched, setTouched] = useState(false);
  useEffect(() => setCam(home), [home]);

  // Spostamento in corso, applicato sopra l'inquadratura confermata: punto a schermo = punto * s + t.
  const s = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const live = useRef({ s: 1, tx: 0, ty: 0 });
  useLayoutEffect(() => {
    live.current = { s: 1, tx: 0, ty: 0 };
    s.value = 1;
    tx.value = 0;
    ty.value = 0;
  }, [cam, s, tx, ty]);

  const camRef = useRef(cam);
  camRef.current = cam;
  const scale = W / cam.span; // pixel per grado
  const x0 = cam.cx - cam.span / 2;
  const y0 = cam.cy - (cam.span * H) / W / 2;
  /** Da gradi a pixel della cartina confermata. */
  const toScreen = (p: { x: number; y: number }) => ({ x: (p.x - x0) * scale, y: (p.y - y0) * scale });

  /** Ingrandimento ammesso rispetto all'inquadratura confermata. */
  const clampScale = (ns: number) => Math.min(camRef.current.span / MIN_SPAN, Math.max(camRef.current.span / WORLD_W, ns));

  /** Applica uno spostamento tenendo il mondo dentro la cornice. */
  const apply = (ns: number, ntx: number, nty: number) => {
    const k = camRef.current;
    const sc = W / k.span;
    const lx = k.cx - k.span / 2;
    const ty0 = k.cy - (k.span * H) / W / 2;
    ns = clampScale(ns);
    const left = -lx * sc * ns;
    const right = (WORLD_W - lx) * sc * ns;
    ntx = Math.min(-left, Math.max(W - right, ntx));
    const top = -ty0 * sc * ns;
    const bottom = (WORLD_H - ty0) * sc * ns;
    nty = bottom - top >= H ? Math.min(-top, Math.max(H - bottom, nty)) : H / 2 - (top + bottom) / 2;
    live.current = { s: ns, tx: ntx, ty: nty };
    s.value = ns;
    tx.value = ntx;
    ty.value = nty;
  };

  /** Conferma lo spostamento: nuova inquadratura (e cartina ridisegnata nitida). */
  const commit = () => {
    const k = camRef.current;
    const { s: ls, tx: ltx, ty: lty } = live.current;
    if (ls === 1 && ltx === 0 && lty === 0) return;
    const per = k.span / W; // gradi per pixel
    const lx = k.cx - k.span / 2;
    const ly = k.cy - (k.span * H) / W / 2;
    setCam(clampCam({ span: k.span / ls, cx: lx + ((W / 2 - ltx) / ls) * per, cy: ly + ((H / 2 - lty) / ls) * per }, W, H));
  };

  const applyRef = useRef(apply);
  applyRef.current = apply;
  const commitRef = useRef(commit);
  const clampRef = useRef(clampScale);
  clampRef.current = clampScale;
  commitRef.current = commit;

  const gesture = useRef({ n: 0, s0: 1, tx0: 0, ty0: 0, x0: 0, y0: 0, d0: 1, ox: 0, oy: 0, moved: 0, start: 0, lastTap: 0, tapX: 0, tapY: 0 });
  const responder = useMemo(() => {
    const g = gesture.current;
    const points = (e: GestureResponderEvent) => {
      const t = e.nativeEvent.touches.length ? e.nativeEvent.touches : [e.nativeEvent];
      return t.map((p) => ({ x: p.pageX - g.ox, y: p.pageY - g.oy }));
    };
    const rebase = (pts: { x: number; y: number }[]) => {
      g.n = pts.length;
      g.s0 = live.current.s;
      g.tx0 = live.current.tx;
      g.ty0 = live.current.ty;
      if (pts.length >= 2) {
        g.x0 = (pts[0].x + pts[1].x) / 2;
        g.y0 = (pts[0].y + pts[1].y) / 2;
        g.d0 = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
      } else {
        g.x0 = pts[0].x;
        g.y0 = pts[0].y;
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        g.ox = e.nativeEvent.pageX - e.nativeEvent.locationX;
        g.oy = e.nativeEvent.pageY - e.nativeEvent.locationY;
        g.moved = 0;
        g.start = Date.now();
        rebase(points(e));
        setTouched(true);
        return true; // su Android impedisce alla pagina di scorrere mentre si sposta la cartina
      },
      onPanResponderMove: (e) => {
        const pts = points(e);
        if (pts.length !== g.n) return rebase(pts);
        if (pts.length >= 2) {
          const mx = (pts[0].x + pts[1].x) / 2;
          const my = (pts[0].y + pts[1].y) / 2;
          const ns = clampRef.current((g.s0 * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / g.d0);
          // il punto sotto le dita resta sotto le dita
          g.moved = Infinity;
          applyRef.current(ns, mx - ((g.x0 - g.tx0) / g.s0) * ns, my - ((g.y0 - g.ty0) / g.s0) * ns);
        } else {
          g.moved = Math.max(g.moved, Math.hypot(pts[0].x - g.x0, pts[0].y - g.y0));
          applyRef.current(g.s0, g.tx0 + pts[0].x - g.x0, g.ty0 + pts[0].y - g.y0);
        }
      },
      onPanResponderRelease: (e) => {
        const now = Date.now();
        if (g.moved < 8 && now - g.start < 300) {
          // doppio tocco: ingrandisce il doppio attorno al punto toccato
          const x = e.nativeEvent.pageX - g.ox;
          const y = e.nativeEvent.pageY - g.oy;
          if (now - g.lastTap < 350 && Math.hypot(x - g.tapX, y - g.tapY) < 30) {
            g.lastTap = 0;
            const { s: ls, tx: ltx, ty: lty } = live.current;
            const ns = clampRef.current(ls * 2);
            applyRef.current(ns, x - ((x - ltx) / ls) * ns, y - ((y - lty) / ls) * ns);
          } else {
            g.lastTap = now;
            g.tapX = x;
            g.tapY = y;
            return;
          }
        }
        commitRef.current();
      },
      onPanResponderTerminate: () => commitRef.current(),
    });
  }, []);

  // Cartina disegnata su un'area doppia della cornice, così spostandosi non si vede subito il vuoto.
  const map = useMemo(() => {
    const vh = (cam.span * H) / W;
    const rx = (cam.cx - cam.span) * UNIT;
    const ry = (cam.cy - vh) * UNIT;
    const rw = cam.span * 2 * UNIT;
    const rh = vh * 2 * UNIT;
    const shapes = cam.span > COARSE_SPAN ? WORLD_COARSE : WORLD_FINE;
    const px = (cam.span * UNIT) / W; // unità per pixel
    const visible = shapes.filter(([, a, b, cc, d]) => cc >= rx && a <= rx + rw && d >= ry && b <= ry + rh);
    const target = visible.filter((sh) => sh[0] === code);
    return (
      <Svg width={W * 2} height={H * 2} viewBox={`${rx} ${ry} ${rw} ${rh}`} style={{ position: 'absolute', left: -W / 2, top: -H / 2 }}>
        {visible
          .filter((sh) => sh[0] !== code)
          .map((sh, i) => (
            <Path key={i} d={sh[5]} fill={LAND} fillRule="evenodd" stroke={BORDER} strokeWidth={0.7 * px} strokeLinejoin="round" />
          ))}
        {target.map((sh, i) => (
          <Path key={`t${i}`} d={sh[5]} fill={TARGET} fillRule="evenodd" stroke={TARGET_BORDER} strokeWidth={1.4 * px} strokeLinejoin="round" />
        ))}
      </Svg>
    );
  }, [cam, code, W, H]);

  const liveStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: s.value }] }));
  const pin = toScreen(toMap(c.lat, c.lng));
  const atHome = cam.cx === home.cx && cam.cy === home.cy && cam.span === home.span;
  const world = cam.span >= WORLD_W;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Cartina: ${c.name}`}
      style={{ width: W, height: H, borderRadius: 16, overflow: 'hidden', backgroundColor: SEA }}
      {...responder.panHandlers}
    >
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: [0, 0, 0] }, liveStyle]}>
        {map}
      </Animated.View>
      {guesses
        .filter((g) => g !== code)
        .map((g) => {
          const gc = countryOf(g);
          const q = toScreen(toMap(gc.lat, gc.lng));
          return (
            <Marker key={g} x={q.x} y={q.y} size={12} s={s} tx={tx} ty={ty}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: proxColor(proximity(gc, c)), borderWidth: 1.5, borderColor: '#fff' }} />
            </Marker>
          );
        })}
      <Marker x={pin.x} y={pin.y} size={44} s={s} tx={tx} ty={ty}>
        <PinDot />
      </Marker>
      {!touched && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 8, bottom: 8, borderRadius: 999, backgroundColor: 'rgba(15,23,42,0.7)', paddingHorizontal: 10, paddingVertical: 5 }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '600' }}>Trascina e pizzica per lo zoom</Text>
        </View>
      )}
      <View style={{ position: 'absolute', right: 8, bottom: 8, flexDirection: 'row', gap: 8 }}>
        {!world && <MapButton icon="globe-outline" label="Mostra il mondo intero" onPress={() => setCam(clampCam({ cx: WORLD_W / 2, cy: WORLD_H / 2, span: WORLD_W }, W, H))} />}
        {!atHome && <MapButton icon="locate" label={`Torna a ${c.name}`} onPress={() => setCam(home)} />}
      </View>
    </View>
  );
}
