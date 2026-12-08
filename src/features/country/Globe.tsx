import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, PanResponder, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { countryOf } from '@/features/flags/engine';
import { animFactor } from '@/ui/animationSpeed';
import { mainCenter, mainRadius } from './engine';
import { coarseRings, fineRings, GlobeView, graticulePath, projectPoint, ringsPath, unproject } from './orthographic';

const SPACE = '#0f172a';
const SEA = '#aacdeb';
const LAND = '#f1ede0';
const BORDER = '#8c8c8c';
/** Ingrandimento massimo (rispetto al globo intero): abbastanza per vedere bene anche il Vaticano. */
const MAX_ZOOM = 3000;
/** Di quanto ingrandiscono e rimpiccioliscono i tasti + e −. */
const ZOOM_STEP = 2.5;
/** Da questo ingrandimento in su si usano i confini dettagliati. */
const FINE_ZOOM = 3;

/** Inquadratura: centro del globo (gradi) e ingrandimento (1 = globo intero nella cornice). */
export type GlobeCam = { lat: number; lng: number; zoom: number };

/** Il globo intero, con Europa e Africa davanti. */
export const WORLD_CAM: GlobeCam = { lat: 25, lng: 12, zoom: 1 };

/** Stato da colorare sul globo. */
export interface GlobeMark {
  code: string;
  color: string;
  /** Scrive anche il nome sopra lo stato. */
  label?: boolean;
}

const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
const clampZoom = (z: number) => Math.max(1, Math.min(MAX_ZOOM, z));
const normLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** Inquadratura che mostra bene uno stato, con un po' di mondo attorno. */
export function camFor(code: string, maxZoom = 8): GlobeCam {
  const { lat, lng } = mainCenter(code);
  const r = (mainRadius(code) * Math.PI) / 180;
  return { lat, lng, zoom: clampZoom(Math.min(maxZoom, 0.3 / Math.sin(Math.min(r, Math.PI / 2)))) };
}

/** Colore del bordo: lo stesso colore, più scuro. */
function darker(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * 0.55);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function GlobeButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}>
      {({ pressed }) => (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.18)',
          }}
        >
          <Ionicons name={icon} size={19} color="#fff" />
        </View>
      )}
    </Pressable>
  );
}

/**
 * Mappamondo: si gira trascinando, si ingrandisce pizzicando, con un doppio tocco o con i tasti.
 * Gli stati in `marks` sono colorati; quando cambia `focus` il globo gira (con un'animazione) su quell'inquadratura.
 */
export function Globe({
  width: W,
  height: H,
  marks,
  focus,
}: {
  width: number;
  height: number;
  marks: GlobeMark[];
  /** Inquadratura da raggiungere; `key` diverso = si rifà il viaggio anche verso lo stesso punto. */
  focus?: GlobeCam & { key: string | number };
}) {
  const [cam, setCam] = useState<GlobeCam>(() => (focus ? { lat: focus.lat, lng: focus.lng, zoom: focus.zoom } : WORLD_CAM));
  const [moving, setMoving] = useState(false);
  const [touched, setTouched] = useState(false);
  const camRef = useRef(cam);
  camRef.current = cam;

  // un solo aggiornamento per fotogramma
  const pending = useRef<GlobeCam | null>(null);
  const frame = useRef<number | null>(null);
  const schedule = (c: GlobeCam) => {
    pending.current = c;
    camRef.current = c;
    if (frame.current == null)
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (pending.current) setCam(pending.current);
      });
  };

  // viaggio animato verso un'inquadratura
  const flight = useRef<number | null>(null);
  const stopFlight = () => {
    if (flight.current != null) cancelAnimationFrame(flight.current);
    flight.current = null;
  };
  const flyTo = (to: GlobeCam) => {
    stopFlight();
    const from = camRef.current;
    const dLng = normLng(to.lng - from.lng);
    const dur = 900 * animFactor();
    const t0 = Date.now();
    // se la strada è lunga rispetto a quello che si vede, a metà viaggio si allontana e poi si avvicina
    const cosLat = Math.cos((((from.lat + to.lat) / 2) * Math.PI) / 180);
    const dist = (Math.hypot(dLng * cosLat, to.lat - from.lat) * Math.PI) / 180;
    const midZoom = clampZoom(Math.min(from.zoom, to.zoom, 1.2 / Math.max(dist, 1e-9)));
    // lo zoom cambia in scala logaritmica (da 1 a 3000 non deve sembrare un salto)
    const lerpLog = (a: number, b: number, k: number) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k);
    setMoving(true);
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / Math.max(1, dur));
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const zoom = e < 0.5 ? lerpLog(from.zoom, midZoom, e * 2) : lerpLog(midZoom, to.zoom, e * 2 - 1);
      const c = {
        lat: from.lat + (to.lat - from.lat) * e,
        lng: normLng(from.lng + dLng * e),
        zoom: clampZoom(zoom),
      };
      camRef.current = c;
      setCam(c);
      if (t < 1) flight.current = requestAnimationFrame(step);
      else {
        flight.current = null;
        setMoving(false);
      }
    };
    if (dur <= 0) {
      camRef.current = to;
      setCam(to);
      setMoving(false);
    } else flight.current = requestAnimationFrame(step);
  };
  const flyRef = useRef(flyTo);
  flyRef.current = flyTo;

  // la prima inquadratura è già quella giusta: si vola solo quando cambia
  const focusKey = focus?.key;
  const firstKey = useRef(focusKey);
  useEffect(() => {
    if (focusKey === firstKey.current) return;
    firstKey.current = undefined;
    if (focus) flyRef.current({ lat: focus.lat, lng: focus.lng, zoom: focus.zoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  useEffect(
    () => () => {
      stopFlight();
      if (frame.current != null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const R0 = Math.min(W, H) / 2 - 10;
  const viewOf = (c: GlobeCam): GlobeView => ({ lat: c.lat, lng: c.lng, r: R0 * c.zoom, cx: W / 2, cy: H / 2, w: W, h: H });
  const viewRef = useRef(viewOf);
  viewRef.current = viewOf;

  const gesture = useRef({ n: 0, x0: 0, y0: 0, d0: 1, cam0: cam, ox: 0, oy: 0, moved: 0, start: 0, lastTap: 0, tapX: 0, tapY: 0 });
  const responder = useMemo(() => {
    const g = gesture.current;
    const points = (e: GestureResponderEvent) => {
      const t = e.nativeEvent.touches.length ? e.nativeEvent.touches : [e.nativeEvent];
      return t.map((p) => ({ x: p.pageX - g.ox, y: p.pageY - g.oy }));
    };
    const rebase = (pts: { x: number; y: number }[]) => {
      g.n = pts.length;
      g.cam0 = camRef.current;
      g.x0 = pts.length >= 2 ? (pts[0].x + pts[1].x) / 2 : pts[0].x;
      g.y0 = pts.length >= 2 ? (pts[0].y + pts[1].y) / 2 : pts[0].y;
      g.d0 = pts.length >= 2 ? Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) : 1;
    };
    /** Gira il globo di uno spostamento in pixel, partendo da un'inquadratura. */
    const turn = (c: GlobeCam, dx: number, dy: number, zoom = c.zoom): GlobeCam => {
      const r = viewRef.current(c).r;
      const deg = 180 / Math.PI / Math.max(r, 1);
      return { lat: clampLat(c.lat + dy * deg), lng: normLng(c.lng - (dx * deg) / Math.max(0.2, Math.cos((c.lat * Math.PI) / 180))), zoom };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        stopFlight();
        g.ox = e.nativeEvent.pageX - e.nativeEvent.locationX;
        g.oy = e.nativeEvent.pageY - e.nativeEvent.locationY;
        g.moved = 0;
        g.start = Date.now();
        rebase(points(e));
        setTouched(true);
        return true; // su Android impedisce alla pagina di scorrere mentre si gira il globo
      },
      onPanResponderMove: (e) => {
        const pts = points(e);
        if (pts.length !== g.n) return rebase(pts);
        if (g.moved > 4) setMoving(true);
        if (pts.length >= 2) {
          g.moved = Infinity;
          const mx = (pts[0].x + pts[1].x) / 2;
          const my = (pts[0].y + pts[1].y) / 2;
          const zoom = clampZoom((g.cam0.zoom * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / g.d0);
          schedule(turn({ ...g.cam0, zoom }, mx - g.x0, my - g.y0));
        } else {
          g.moved = Math.max(g.moved, Math.hypot(pts[0].x - g.x0, pts[0].y - g.y0));
          if (g.moved > 4) schedule(turn(g.cam0, pts[0].x - g.x0, pts[0].y - g.y0));
        }
      },
      onPanResponderRelease: (e) => {
        setMoving(false);
        const now = Date.now();
        if (g.moved >= 8 || now - g.start >= 300) return;
        // doppio tocco: porta il punto toccato al centro e ingrandisce il doppio
        const x = e.nativeEvent.pageX - g.ox;
        const y = e.nativeEvent.pageY - g.oy;
        if (now - g.lastTap < 350 && Math.hypot(x - g.tapX, y - g.tapY) < 30) {
          g.lastTap = 0;
          const c = camRef.current;
          const p = unproject(x, y, viewRef.current(c));
          flyRef.current({ lat: clampLat(p?.lat ?? c.lat), lng: p?.lng ?? c.lng, zoom: clampZoom(c.zoom * 2) });
        } else {
          g.lastTap = now;
          g.tapX = x;
          g.tapY = y;
        }
      },
      onPanResponderTerminate: () => setMoving(false),
    });
  }, []);

  const view = viewOf(cam);
  const step = moving ? 2.4 : 1;
  const land = useMemo(
    () => ringsPath(cam.zoom >= FINE_ZOOM ? fineRings() : coarseRings(), null, viewOf(cam), step),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cam, step, W, H],
  );
  const grid = useMemo(() => graticulePath(viewOf(cam)), [cam, W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  const marked = useMemo(
    () =>
      marks.map((m) => {
        const rings = fineRings().byCode.get(m.code) ?? [];
        const c = mainCenter(m.code);
        const p = projectPoint(c.lat, c.lng, viewOf(cam));
        const size = view.r * ((mainRadius(m.code) * Math.PI) / 180);
        return { ...m, d: ringsPath(fineRings(), rings, viewOf(cam), step * 0.8), p, size };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [marks, cam, step, W, H],
  );

  const world = cam.zoom <= 1.01;
  const label = marks.length ? `Mappamondo con ${marks.map((m) => countryOf(m.code).name).join(', ')}` : 'Mappamondo';

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: W, height: H, borderRadius: 16, overflow: 'hidden', backgroundColor: SPACE }}
      {...responder.panHandlers}
    >
      <Svg width={W} height={H}>
        <Defs>
          <RadialGradient id="globeShade" cx={view.cx - view.r * 0.35} cy={view.cy - view.r * 0.4} r={view.r * 1.45} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.22} />
            <Stop offset="0.55" stopColor="#ffffff" stopOpacity={0} />
            <Stop offset="1" stopColor="#0f172a" stopOpacity={0.35} />
          </RadialGradient>
        </Defs>
        <Circle cx={view.cx} cy={view.cy} r={view.r + 5} fill="none" stroke="#60a5fa" strokeOpacity={0.25} strokeWidth={6} />
        <Circle cx={view.cx} cy={view.cy} r={view.r} fill={SEA} />
        <Path d={grid} stroke="#ffffff" strokeOpacity={0.55} strokeWidth={0.6} fill="none" />
        <Path d={land} fill={LAND} fillRule="evenodd" stroke={BORDER} strokeWidth={0.6} strokeLinejoin="round" />
        {marked.map((m) => (
          <Path key={m.code} d={m.d} fill={m.color} fillRule="evenodd" stroke={darker(m.color)} strokeWidth={1} strokeLinejoin="round" />
        ))}
        {/* gli stati troppo piccoli per vedersi hanno anche un cerchietto */}
        {marked
          .filter((m) => m.p.front && m.size < 5)
          .map((m) => (
            <Circle key={`dot-${m.code}`} cx={m.p.x} cy={m.p.y} r={5} fill={m.color} stroke={darker(m.color)} strokeWidth={1.5} />
          ))}
        <Circle cx={view.cx} cy={view.cy} r={view.r} fill="url(#globeShade)" />
        {marked
          .filter((m) => m.label && m.p.front)
          .map((m) => {
            const y = m.p.y + (m.size < 5 ? -10 : 4);
            const name = countryOf(m.code).name;
            return (
              <G key={`label-${m.code}`}>
                <SvgText x={m.p.x} y={y} fontSize={11} fontWeight="bold" textAnchor="middle" stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" fill="#ffffff">
                  {name}
                </SvgText>
                <SvgText x={m.p.x} y={y} fontSize={11} fontWeight="bold" textAnchor="middle" fill="#1e293b">
                  {name}
                </SvgText>
              </G>
            );
          })}
      </Svg>
      {!touched && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 8, bottom: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 10, paddingVertical: 5 }}
        >
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '600' }}>Trascina per girarlo, pizzica per lo zoom</Text>
        </View>
      )}
      <View style={{ position: 'absolute', right: 8, top: 8, gap: 8 }}>
        <GlobeButton icon="add" label="Ingrandisci" onPress={() => flyTo({ ...camRef.current, zoom: clampZoom(camRef.current.zoom * ZOOM_STEP) })} />
        <GlobeButton icon="remove" label="Rimpicciolisci" onPress={() => flyTo({ ...camRef.current, zoom: clampZoom(camRef.current.zoom / ZOOM_STEP) })} />
        {!world && <GlobeButton icon="globe-outline" label="Mostra il globo intero" onPress={() => flyTo({ ...camRef.current, zoom: 1 })} />}
      </View>
    </View>
  );
}
