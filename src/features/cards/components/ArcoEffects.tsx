/**
 * Effetti delle carte speciali dell'Arcobaleno, sopra il tavolo:
 * - +2 e +4 (e la penalità di «Beccato!»): le carte volano dal mazzo a chi deve pescarle, una alla volta,
 *   e sul suo posto compare «+4» (se tocca a te le carte arrivano nella tua mano e «+4» compare sopra);
 * - Inverti: una grande freccia gira intorno agli scarti nel nuovo verso del giro;
 * - Salta: un divieto sul posto di chi salta il turno;
 * - jolly: anelli del colore scelto che si allargano dagli scarti, con il nome del colore.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';
import { ARCO_COLOR_NAMES, ArcoColor, ArcoEvent } from '../engine/arcobaleno';
import { ARCO_PALETTE, ARCO_RATIO, ArcoCardView } from './ArcoCardView';

export type Pt = { x: number; y: number };
/** Dove avvengono gli effetti: mazzo, scarti, la tua mano o il posto di un avversario. */
export type ArcoSpot = 'deck' | 'discard' | 'hand' | number;

type Fx =
  | { id: string; kind: 'draw'; from: Pt; to: Pt; count: number; mine: boolean }
  | { id: string; kind: 'skip'; at: Pt; mine: boolean }
  | { id: string; kind: 'reverse'; at: Pt; direction: 1 | -1 }
  | { id: string; kind: 'color'; at: Pt; color: ArcoColor };

/** Quanto resta a schermo un effetto (a velocità normale). */
const FX_MS = 1500;
const FLY_W = 30;

const buzz = (p: Promise<void>) => p.catch(() => {});

export function ArcoEffects({
  event,
  direction,
  locate,
}: {
  event: ArcoEvent | null;
  /** Verso del giro dopo l'evento (per l'Inverti). */
  direction: 1 | -1;
  /** Centro di un punto del tavolo, rispetto al tavolo. */
  locate: (spot: ArcoSpot) => Promise<Pt | null>;
}) {
  const f = useAnimFactor();
  const [fx, setFx] = useState<Fx[]>([]);
  // gli eventi già successi quando si apre il tavolo non si animano
  const seen = useRef(event?.no ?? 0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    const e = event;
    if (!e || e.no <= seen.current) return;
    seen.current = e.no;
    const spot = (p: number): ArcoSpot => (p === 0 ? 'hand' : p);
    (async () => {
      const add: Fx[] = [];
      if ((e.type === 'drawPenalty' || e.type === 'caught') && e.target !== undefined && e.count) {
        const [from, to] = await Promise.all([locate('deck'), locate(spot(e.target))]);
        if (from && to) add.push({ id: `${e.no}-draw`, kind: 'draw', from, to, count: e.count, mine: e.target === 0 });
        if (e.type === 'drawPenalty' && e.target === 0) buzz(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
      }
      if ((e.type === 'color' || e.type === 'drawPenalty') && e.color) {
        const at = await locate('discard');
        if (at) add.push({ id: `${e.no}-color`, kind: 'color', at, color: e.color });
      }
      if (e.type === 'skip' && e.target !== undefined) {
        const at = await locate(spot(e.target));
        if (at) add.push({ id: `${e.no}-skip`, kind: 'skip', at, mine: e.target === 0 });
        if (e.target === 0) buzz(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      }
      if (e.type === 'reverse') {
        const at = await locate('discard');
        if (at) add.push({ id: `${e.no}-reverse`, kind: 'reverse', at, direction });
      }
      if (add.length === 0) return;
      setFx((cur) => [...cur, ...add]);
      const ids = new Set(add.map((x) => x.id));
      timers.current.push(setTimeout(() => setFx((cur) => cur.filter((x) => !ids.has(x.id))), FX_MS * f + 600));
    })();
  }, [event]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {fx.map((x) => {
        switch (x.kind) {
          case 'draw':
            return <DrawFx key={x.id} {...x} f={f} />;
          case 'skip':
            return (
              <Badge key={x.id} at={x.mine ? { x: x.at.x, y: x.at.y - 60 } : { x: x.at.x, y: x.at.y + 8 }} bg="#111827" f={f}>
                <MaterialCommunityIcons name="cancel" size={26} color="#f87171" />
                <Text style={styles.badgeText}>{x.mine ? 'SALTI IL TURNO' : 'SALTA'}</Text>
              </Badge>
            );
          case 'reverse':
            return <ReverseFx key={x.id} at={x.at} direction={x.direction} f={f} />;
          case 'color':
            return <ColorFx key={x.id} at={x.at} color={x.color} f={f} />;
        }
      })}
    </View>
  );
}

/** +2 / +4: le carte volano dal mazzo al posto di chi pesca, con «+N» sul posto. */
function DrawFx({ from, to, count, mine, f }: { from: Pt; to: Pt; count: number; mine: boolean; f: number }) {
  return (
    <>
      {/* nella tua mano le carte arrivano già volando dal mazzo: qui solo per gli avversari */}
      {!mine &&
        Array.from({ length: count }, (_, i) => <FlyingBack key={i} from={from} to={to} delay={i * 150 * f} f={f} />)}
      <Badge
        at={mine ? { x: to.x, y: to.y - 80 } : { x: to.x, y: to.y + 10 }}
        bg="#e11d48"
        delay={mine ? 0 : count * 150 * f}
        f={f}
        big
      >
        <Text style={[styles.badgeText, { fontSize: 30 }]}>+{count}</Text>
      </Badge>
    </>
  );
}

/** Una carta coperta che va dal mazzo a un posto lungo un arco. */
function FlyingBack({ from, to, delay, f }: { from: Pt; to: Pt; delay: number; f: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: 520 * f, easing: Easing.inOut(Easing.cubic) }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const h = FLY_W * ARCO_RATIO;
  const style = useAnimatedStyle(() => {
    const p = t.value;
    const x = from.x + (to.x - from.x) * p;
    const y = from.y + (to.y - from.y) * p - Math.sin(Math.PI * p) * 50;
    return {
      opacity: p === 0 ? 0 : p > 0.8 ? (1 - p) / 0.2 : 1,
      transform: [
        { translateX: x - FLY_W / 2 },
        { translateY: y - h / 2 },
        { rotate: `${(1 - p) * -25}deg` },
        { scale: 1.15 - 0.45 * p },
      ],
    };
  });
  return (
    <Animated.View style={[styles.origin, style]}>
      <ArcoCardView faceDown width={FLY_W} />
    </Animated.View>
  );
}

/** Etichetta che salta fuori, resta un attimo e svanisce. */
function Badge({
  at,
  bg,
  delay = 0,
  big = false,
  f,
  children,
}: {
  at: Pt;
  bg: string;
  delay?: number;
  big?: boolean;
  f: number;
  children: ReactNode;
}) {
  const s = useSharedValue(0);
  const o = useSharedValue(1);
  useEffect(() => {
    s.value = withDelay(
      delay,
      withSequence(
        withTiming(big ? 1.35 : 1.2, { duration: 190 * f, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 150 * f }),
      ),
    );
    o.value = withDelay(delay + 1000 * f, withTiming(0, { duration: 280 * f }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));
  return (
    <View style={[styles.center, { left: at.x - 110, top: at.y - 40, width: 220, height: 80 }]}>
      <Animated.View style={[styles.badge, { backgroundColor: bg, paddingHorizontal: big ? 18 : 12 }, style]}>{children}</Animated.View>
    </View>
  );
}

/** Inverti: una grande freccia gira intorno agli scarti nel nuovo verso del giro. */
function ReverseFx({ at, direction, f }: { at: Pt; direction: 1 | -1; f: number }) {
  const SIZE = 180;
  const r = useSharedValue(0);
  const o = useSharedValue(0);
  const s = useSharedValue(0.5);
  useEffect(() => {
    // 1 = antiorario (come i posti)
    r.value = withTiming(direction === 1 ? -360 : 360, { duration: 1100 * f, easing: Easing.inOut(Easing.cubic) });
    s.value = withTiming(1, { duration: 320 * f, easing: Easing.out(Easing.back(2)) });
    o.value = withSequence(withTiming(1, { duration: 160 * f }), withDelay(800 * f, withTiming(0, { duration: 320 * f })));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ rotate: `${r.value}deg` }, { scale: s.value }] }));
  return (
    <>
      <View style={[styles.center, { left: at.x - SIZE / 2, top: at.y - SIZE / 2, width: SIZE, height: SIZE }]}>
        <Animated.View style={style}>
          <MaterialCommunityIcons name={direction === 1 ? 'rotate-left' : 'rotate-right'} size={SIZE} color="rgba(255,255,255,0.9)" />
        </Animated.View>
      </View>
      <Badge at={{ x: at.x, y: at.y + SIZE / 2 + 6 }} bg="#4f46e5" f={f}>
        <MaterialCommunityIcons name="swap-horizontal" size={22} color="#fff" />
        <Text style={styles.badgeText}>CAMBIO GIRO</Text>
      </Badge>
    </>
  );
}

/** Jolly: anelli del colore scelto che si allargano dagli scarti. */
function ColorFx({ at, color, f }: { at: Pt; color: ArcoColor; f: number }) {
  const fill = ARCO_PALETTE[color].fill;
  return (
    <>
      {[0, 1, 2].map((i) => (
        <Ring key={i} at={at} color={fill} delay={i * 160 * f} f={f} />
      ))}
      <Badge at={{ x: at.x, y: at.y - 95 }} bg={fill} f={f}>
        <MaterialCommunityIcons name="palette" size={20} color="#fff" />
        <Text style={styles.badgeText}>{ARCO_COLOR_NAMES[color].toUpperCase()}</Text>
      </Badge>
    </>
  );
}

function Ring({ at, color, delay, f }: { at: Pt; color: string; delay: number; f: number }) {
  const SIZE = 120;
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration: 900 * f, easing: Easing.out(Easing.cubic) }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({
    opacity: p.value === 0 ? 0 : 0.9 * (1 - p.value),
    transform: [{ scale: 0.4 + 2.2 * p.value }],
  }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: at.x - SIZE / 2, top: at.y - SIZE / 2, width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
        { borderWidth: 10, borderColor: color },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  origin: { position: 'absolute', left: 0, top: 0 },
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingVertical: 6,
    borderWidth: 3,
    borderColor: '#fff',
  },
  badgeText: { color: '#fff', fontSize: 16, fontWeight: '900', letterSpacing: 1 },
});
