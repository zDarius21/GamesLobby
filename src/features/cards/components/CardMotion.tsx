/**
 * Animazioni delle carte:
 * - la carta giocata vola dal posto di chi la lancia e si posa morbida, un po' storta;
 * - le carte pescate/distribuite arrivano dal mazzo una dopo l'altra, le altre scorrono per fare spazio;
 * - le carte prese si raccolgono in un mazzetto e scivolano verso chi le prende;
 * - le carte comuni del poker si girano;
 * - a fine mano le carte rimaste sul tavolo vengono raccolte e scivolano via (`sweepOut`).
 */
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';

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

/**
 * Transizione con cui le carte già presenti scorrono quando la fila cambia.
 * `f`: moltiplicatore delle durate (velocità delle animazioni scelta nel profilo), così per tutte le funzioni sotto.
 */
export const slide = (f = 1) => LinearTransition.duration(Math.round(260 * f)).easing(Easing.out(Easing.cubic));

/**
 * Uscita a fine mano: la carta viene raccolta verso `to` (rimpicciolendosi e girandosi un po')
 * e sfuma. `delay` permette di toglierle una dopo l'altra.
 */
export function sweepOut(to: Vec, delay = 0, f = 1) {
  const d = delay * f;
  return () => {
    'worklet';
    const t = { duration: 460 * f, easing: Easing.inOut(Easing.cubic) };
    const turn = to.x > 0 ? 18 : to.x < 0 ? -18 : 10;
    return {
      initialValues: {
        opacity: 1,
        transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }],
      },
      animations: {
        opacity: withDelay(d + 280 * f, withTiming(0, { duration: 180 * f })),
        transform: [
          { translateX: withDelay(d, withTiming(to.x, t)) },
          { translateY: withDelay(d, withTiming(to.y, t)) },
          { rotate: withDelay(d, withTiming(`${turn}deg`, t)) },
          { scale: withDelay(d, withTiming(0.6, t)) },
        ],
      },
    };
  };
}

/**
 * Uscita di una presa: le carte si stringono verso il centro del gruppo (`offset` = distanza di questa carta
 * dal centro), poi il mazzetto scivola verso chi ha preso (`to`, misurato dal centro del gruppo) e sfuma.
 * Parte dalla posizione reale della carta, quindi non ci sono salti.
 */
export function collectTo(to: Vec, offset: Vec, index = 0, f = 1) {
  return () => {
    'worklet';
    const gather = { duration: 190 * f, easing: Easing.out(Easing.quad) };
    const fly = { duration: 460 * f, easing: Easing.inOut(Easing.cubic) };
    const pause = (70 + index * 25) * f;
    const turn = to.x > 0 ? 22 : to.x < 0 ? -22 : 8;
    return {
      initialValues: {
        opacity: 1,
        transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }],
      },
      animations: {
        opacity: withDelay(gather.duration + pause + fly.duration * 0.6, withTiming(0, { duration: fly.duration * 0.4 })),
        transform: [
          { translateX: withSequence(withTiming(-offset.x * 0.85, gather), withDelay(pause, withTiming(to.x - offset.x, fly))) },
          {
            translateY: withSequence(
              withTiming(-offset.y * 0.85 - index * 2, gather),
              withDelay(pause, withTiming(to.y - offset.y, fly)),
            ),
          },
          { rotate: withSequence(withTiming(`${(index % 3) * 3 - 3}deg`, gather), withDelay(pause, withTiming(`${turn}deg`, fly))) },
          { scale: withSequence(withTiming(0.97, gather), withDelay(pause, withTiming(0.55, fly))) },
        ],
      },
    };
  };
}

/** Contenitore che fa uscire il contenuto con `sweepOut` quando viene rimosso. */
export function Leave({ to, delay = 0, children, style }: { to: Vec; delay?: number; children: ReactNode; style?: ViewStyle }) {
  const f = useAnimFactor();
  const exiting = useMemo(() => sweepOut(to, delay, f), [to.x, to.y, delay, f]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View exiting={exiting} style={style}>
      {children}
    </Animated.View>
  );
}

/**
 * La carta entra volando da `from`: parte un po' ruotata e rimpicciolita, segue un arco
 * e si posa senza rimbalzi. `delay` permette di distribuire le carte una alla volta.
 * Con `exitTo`, quando viene tolta esce scivolando in quella direzione (fine mano).
 */
export function FlyIn({
  from,
  children,
  delay = 0,
  duration = 300,
  spin = true,
  fromScale = 0.7,
  exitTo,
  exitDelay = 0,
  collect,
  style,
  onLayout,
}: {
  from: Vec;
  children: ReactNode;
  delay?: number;
  duration?: number;
  spin?: boolean;
  /** Grandezza di partenza rispetto a quella finale (es. la carta del mazzo, più piccola o più grande). */
  fromScale?: number;
  exitTo?: Vec | null;
  exitDelay?: number;
  /** Uscita come presa (vince su `exitTo`). */
  collect?: { to: Vec; offset: Vec; index: number } | null;
  style?: ViewStyle;
  /** Posizione e misure nel contenitore (per mettere altre carte sopra questa). */
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const { x, y } = from;
  const f = useAnimFactor();
  const entering = useMemo(() => {
    const dur = duration * f;
    const del = delay * f;
    return () => {
      'worklet';
      const t = { duration: dur, easing: Easing.out(Easing.cubic) };
      // arco: la carta "si alza" appena a metà volo (scala > 1) poi si posa
      return {
        initialValues: {
          opacity: 0.85,
          transform: [
            { translateX: x },
            { translateY: y },
            { rotate: spin ? `${x > 0 ? -35 : x < 0 ? 35 : y > 0 ? 20 : -20}deg` : '0deg' },
            { scale: fromScale },
          ],
        },
        animations: {
          opacity: withDelay(del, withTiming(1, { duration: dur * 0.3 })),
          transform: [
            { translateX: withDelay(del, withTiming(0, t)) },
            { translateY: withDelay(del, withTiming(0, t)) },
            { rotate: withDelay(del, withTiming('0deg', t)) },
            {
              scale: withDelay(
                del,
                withSequence(
                  withTiming(1.05, { duration: dur * 0.55, easing: Easing.out(Easing.quad) }),
                  withTiming(1, { duration: dur * 0.45, easing: Easing.inOut(Easing.quad) }),
                ),
              ),
            },
          ],
        },
      };
    };
  }, [x, y, delay, duration, spin, fromScale, f]);
  const exiting = useMemo(
    () =>
      collect ? collectTo(collect.to, collect.offset, collect.index, f) : exitTo ? sweepOut(exitTo, exitDelay, f) : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exitTo?.x, exitTo?.y, exitDelay, collect?.to.x, collect?.to.y, collect?.offset.x, collect?.offset.y, collect?.index, f],
  );
  const layout = useMemo(() => slide(f), [f]);
  return (
    <Animated.View entering={entering} exiting={exiting} layout={layout} style={style} onLayout={onLayout}>
      {children}
    </Animated.View>
  );
}

/** La carta si gira (usata per le carte comuni del poker). */
export function FlipIn({
  children,
  delay = 0,
  exitTo,
  exitDelay = 0,
}: {
  children: ReactNode;
  delay?: number;
  exitTo?: Vec;
  exitDelay?: number;
}) {
  const f = useAnimFactor();
  const entering = useMemo(() => {
    const del = delay * f;
    const turn = { duration: 360 * f, easing: Easing.out(Easing.cubic) };
    const fade = 120 * f;
    return () => {
      'worklet';
      return {
        initialValues: { opacity: 0, transform: [{ perspective: 600 }, { rotateY: '90deg' }, { translateY: -40 }] },
        animations: {
          opacity: withDelay(del, withTiming(1, { duration: fade })),
          transform: [
            { perspective: 600 },
            { rotateY: withDelay(del, withTiming('0deg', turn)) },
            { translateY: withDelay(del, withTiming(0, turn)) },
          ],
        },
      };
    };
  }, [delay, f]);
  const exiting = useMemo(
    () => (exitTo ? sweepOut(exitTo, exitDelay, f) : undefined),
    [exitTo?.x, exitTo?.y, exitDelay, f], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <Animated.View entering={entering} exiting={exiting}>
      {children}
    </Animated.View>
  );
}

/** Contenitore per una carta in mano: scorre quando la mano cambia. */
export function Slot({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const f = useAnimFactor();
  const layout = useMemo(() => slide(f), [f]);
  return (
    <Animated.View layout={layout} style={style}>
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
  const f = useAnimFactor();
  useEffect(() => {
    if (prev.current === eventKey) return;
    prev.current = eventKey;
    if (!payload) return;
    setGhost({ id: eventKey, to: payload.to, items: payload.items, spread: payload.spread ?? 56 });
    const t = setTimeout(() => setGhost((g) => (g?.id === eventKey ? null : g)), 1150 * f);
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
  const f = useAnimFactor();
  useEffect(() => {
    // 1) le carte si stringono in un mazzetto, 2) il mazzetto scivola verso chi prende
    gather.value = withTiming(1, { duration: 240 * f, easing: Easing.out(Easing.quad) });
    fly.value = withDelay((260 + index * 25) * f, withTiming(1, { duration: 480 * f, easing: Easing.inOut(Easing.cubic) }));
  }, [gather, fly, index, f]);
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
