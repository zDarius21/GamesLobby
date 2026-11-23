/**
 * Animazioni delle carte:
 * - la carta giocata vola dal posto di chi la lancia e atterra con un piccolo rimbalzo, un po' storta;
 * - le carte pescate/distribuite arrivano dal mazzo una dopo l'altra, le altre scorrono per fare spazio;
 * - le carte prese si raccolgono in un mazzetto e scivolano verso chi le prende;
 * - le carte comuni del poker si girano.
 */
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export type Vec = { x: number; y: number };

/** Direzione (in punti) da cui arriva / verso cui va un posto relativo (0 = tu, in basso). */
export function seatVector(seat: number, players: number): Vec {
  if (players === 2) return seat === 0 ? { x: 0, y: 340 } : { x: 0, y: -340 };
  return [
    { x: 0, y: 340 },
    { x: 240, y: 0 },
    { x: 0, y: -340 },
    { x: -240, y: 0 },
  ][seat % 4];
}

/** Dal mazzo (al centro del tavolo) verso la mano del giocatore. */
export const FROM_DECK_TO_HAND: Vec = { x: 0, y: -300 };
/** Dal mazzo verso la mano dell'avversario in alto. */
export const FROM_DECK_TO_TOP: Vec = { x: 0, y: 180 };

/** Piccola inclinazione "naturale" (sempre uguale per la stessa carta). */
export function tiltFor(card: string, max = 7): number {
  let h = 0;
  for (let i = 0; i < card.length; i++) h = (h * 31 + card.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 1000) / 1000 - 0.5) * 2 * max;
}

/** Transizione con cui le carte già presenti scorrono quando la fila cambia. */
export const SLIDE = LinearTransition.springify().damping(18).stiffness(160);

/**
 * La carta entra volando da `from`: parte un po' ruotata e rimpicciolita, segue un arco
 * e atterra con un leggero rimbalzo. `delay` permette di distribuire le carte una alla volta.
 */
export function FlyIn({
  from,
  children,
  delay = 0,
  duration = 380,
  spin = true,
  style,
}: {
  from: Vec;
  children: ReactNode;
  delay?: number;
  duration?: number;
  spin?: boolean;
  style?: ViewStyle;
}) {
  const { x, y } = from;
  const entering = useMemo(
    () => () => {
      'worklet';
      const t = { duration, easing: Easing.out(Easing.cubic) };
      const land = { damping: 13, stiffness: 170, mass: 0.7 };
      // arco: la carta "si alza" a metà volo (scala > 1) poi atterra
      return {
        initialValues: {
          opacity: 0.2,
          transform: [
            { translateX: x },
            { translateY: y },
            { rotate: spin ? `${x > 0 ? -35 : x < 0 ? 35 : y > 0 ? 20 : -20}deg` : '0deg' },
            { scale: 0.7 },
          ],
        },
        animations: {
          opacity: withDelay(delay, withTiming(1, { duration: duration * 0.5 })),
          transform: [
            { translateX: withDelay(delay, withTiming(0, t)) },
            { translateY: withDelay(delay, withTiming(0, t)) },
            { rotate: withDelay(delay, withTiming('0deg', t)) },
            { scale: withDelay(delay, withSequence(withTiming(1.12, { duration: duration * 0.6 }), withSpring(1, land))) },
          ],
        },
      };
    },
    [x, y, delay, duration, spin],
  );
  return (
    <Animated.View entering={entering} layout={SLIDE} style={style}>
      {children}
    </Animated.View>
  );
}

/** La carta si gira (usata per le carte comuni del poker). */
export function FlipIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const entering = useMemo(
    () => () => {
      'worklet';
      return {
        initialValues: { opacity: 0, transform: [{ perspective: 600 }, { rotateY: '90deg' }, { translateY: -40 }] },
        animations: {
          opacity: withDelay(delay, withTiming(1, { duration: 120 })),
          transform: [
            { perspective: 600 },
            { rotateY: withDelay(delay, withTiming('0deg', { duration: 360, easing: Easing.out(Easing.back(1.5)) })) },
            { translateY: withDelay(delay, withSpring(0, { damping: 14 })) },
          ],
        },
      };
    },
    [delay],
  );
  return <Animated.View entering={entering}>{children}</Animated.View>;
}

/** Contenitore per una carta in mano: scorre quando la mano cambia. */
export function Slot({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <Animated.View layout={SLIDE} style={style}>
      {children}
    </Animated.View>
  );
}

interface Ghost {
  id: string;
  to: Vec;
  items: ReactNode[];
  spread: number;
}

/**
 * Carte prese che volano via verso chi le ha prese. Si attiva quando `eventKey` cambia
 * (non al primo montaggio) e `payload` non è nullo. `spread`: distanza iniziale tra le carte.
 */
export function useCaptureGhost(eventKey: string, payload: { to: Vec; items: ReactNode[]; spread?: number } | null) {
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const prev = useRef(eventKey);
  useEffect(() => {
    if (prev.current === eventKey) return;
    prev.current = eventKey;
    if (!payload) return;
    setGhost({ id: eventKey, to: payload.to, items: payload.items, spread: payload.spread ?? 56 });
    const t = setTimeout(() => setGhost((g) => (g?.id === eventKey ? null : g)), 1150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventKey]);
  if (!ghost) return null;
  return (
    <View
      key={ghost.id}
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}
    >
      {ghost.items.map((item, i) => (
        <GhostCard key={i} index={i} count={ghost.items.length} spread={ghost.spread} to={ghost.to}>
          {item}
        </GhostCard>
      ))}
    </View>
  );
}

function GhostCard({
  index,
  count,
  spread,
  to,
  children,
}: {
  index: number;
  count: number;
  spread: number;
  to: Vec;
  children: ReactNode;
}) {
  const gather = useSharedValue(0);
  const fly = useSharedValue(0);
  useEffect(() => {
    // 1) le carte si stringono in un mazzetto, 2) il mazzetto scivola verso chi prende
    gather.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.quad) });
    fly.value = withDelay(300 + index * 25, withTiming(1, { duration: 520, easing: Easing.in(Easing.cubic) }));
  }, [gather, fly, index]);
  const offset = (index - (count - 1) / 2) * spread;
  const style = useAnimatedStyle(() => ({
    position: 'absolute',
    opacity: 1 - fly.value * 0.9,
    transform: [
      { translateX: offset * (1 - 0.88 * gather.value) + to.x * fly.value },
      { translateY: -index * 2 * gather.value + to.y * fly.value },
      { rotate: `${(index - (count - 1) / 2) * 4 * gather.value + (to.x >= 0 ? 1 : -1) * 25 * fly.value}deg` },
      { scale: 1 - 0.08 * gather.value - 0.35 * fly.value },
    ],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
