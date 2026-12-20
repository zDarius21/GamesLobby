/**
 * Tavolo della piramide: si tocca una carta libera, poi quella che fa la somma con lei (i Re vanno via da soli).
 * Le carte tolte non spariscono di colpo: una copia scivola verso la compagna, si ingrandisce e svanisce
 * (sopra il tavolo e senza bloccare i tocchi, così si può continuare a giocare subito).
 * Nella modalità Coperta le carte che diventano libere si girano con un'animazione.
 */
import * as Haptics from 'expo-haptics';
import { ComponentType, useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { CARD_RATIO, ITALIAN_RATIO } from '@/features/cards/components/PlayingCard';
import { EmptySlot, safeHaptic, SolitaireCard } from './components';
import { ItalianCard } from './ItalianBoard';
import { FRENCH_PYRAMID, indexOf, ITALIAN_PYRAMID, ItalianPyramidMode, PyramidGame, PyramidMode, PyramidRef, PyramidState, rowOf, rowsFor } from './pyramid';
import { useItalianPyramidStore, usePyramidStore } from './store';

const sameRef = (a: PyramidRef | null, b: PyramidRef) => !!a && a.kind === b.kind && (a.kind === 'waste' || a.i === (b as { i: number }).i);

type CardView = ComponentType<{ card?: string; width: number; faceDown?: boolean; selected?: boolean; onPress?: () => void }>;
type Point = { x: number; y: number };

export function PyramidBoard({ state }: { state: PyramidState<PyramidMode> }) {
  const apply = usePyramidStore((s) => s.apply);
  return <PyramidTable state={state} game={FRENCH_PYRAMID} apply={apply} CardView={SolitaireCard} ratio={CARD_RATIO} />;
}

export function ItalianPyramidBoard({ state }: { state: PyramidState<ItalianPyramidMode> }) {
  const apply = useItalianPyramidStore((s) => s.apply);
  return <PyramidTable state={state} game={ITALIAN_PYRAMID} apply={apply} CardView={ItalianCard} ratio={ITALIAN_RATIO} />;
}

/** Durata dell'animazione di una coppia tolta. */
const GHOST_MS = 480;

/** Copia di una carta tolta che si anima sopra il tavolo. */
interface Ghost {
  id: number;
  card: string;
  /** Dove stava la carta. */
  from: Point;
  /** Dove si incontra con la compagna (per un Re da solo: dove stava). */
  to: Point;
  /** Inclinazione finale, in gradi. */
  tilt: number;
  /** Parte dell'animazione spesa ad avvicinarsi (0: il Re da solo svanisce subito). */
  split: number;
  /** Un luccichio dove si incontrano le carte (uno per mossa). */
  sparkle: boolean;
}

let ghostSeq = 0;

function PyramidTable<M extends string>({
  state,
  game,
  apply,
  CardView,
  ratio,
}: {
  state: PyramidState<M>;
  game: PyramidGame<M>;
  apply: (next: PyramidState<M>) => void;
  CardView: CardView;
  /** Proporzioni delle carte (le italiane sono più alte). */
  ratio: number;
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  // la selezione vale solo per lo stato su cui è stata fatta (annullando una mossa sparisce)
  const [sel, setSel] = useState<{ ref: PyramidRef; state: PyramidState<M> } | null>(null);
  const selected = sel && sel.state === state ? sel.ref : null;
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const reduceMotion = useReducedMotion();
  // posizione degli scarti nel tavolo: fila in basso, colonna degli scarti, riquadro delle carte
  const wasteAt = useRef({ row: { x: 0, y: 0 }, item: { x: 0, y: 0 }, box: { x: 0, y: 0 } });
  const layoutOf = (key: 'row' | 'item' | 'box') => (e: LayoutChangeEvent) => {
    const { x, y } = e.nativeEvent.layout;
    wasteAt.current[key] = { x, y };
  };
  const dropGhost = useCallback((id: number) => setGhosts((g) => g.filter((x) => x.id !== id)), []);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  // misure: tante carte quante file nell'ultima fila, ogni fila scende di mezza carta, sotto mazzo e scarti
  const rows = rowsFor(state.pyramid.length);
  const gap = 4;
  const byWidth = (size.w - gap * (rows - 1)) / rows;
  const byHeight = (size.h - 24) / ((0.5 * (rows - 1) + 2.3) * ratio);
  const w = Math.floor(Math.min(byWidth, byHeight, 84));
  const h = Math.round(w * ratio);
  const step = Math.round(h * 0.5);
  const pyramidHeight = step * (rows - 1) + h;
  const top = Math.max(0, (size.h - pyramidHeight - h - 40) / 3);

  const passes = game.modes[state.mode]?.passes ?? null;
  const covered = !!game.modes[state.mode]?.faceDown;
  const canRedeal = game.canRedeal(state);
  const wasteTop = state.waste.at(-1);
  const wastePrev = state.waste.at(-2);
  const wasteLeft = wastePrev ? w * 0.3 : w * 0.15;

  const leftOf = (i: number) => {
    const r = rowOf(i);
    const rowWidth = (r + 1) * w + r * gap;
    return (size.w - rowWidth) / 2 + (i - indexOf(r, 0)) * (w + gap);
  };

  /** Angolo in alto a sinistra di una carta, rispetto al tavolo. */
  const pointOf = (ref: PyramidRef): Point => {
    if (ref.kind === 'pyramid') return { x: leftOf(ref.i), y: top + rowOf(ref.i) * step };
    const { row, item, box } = wasteAt.current;
    return { x: row.x + item.x + box.x + wasteLeft, y: row.y + item.y + box.y };
  };

  /** Fa partire l'animazione delle carte che si stanno togliendo. */
  const animateRemoval = (refs: PyramidRef[]) => {
    if (reduceMotion) return;
    const from = refs.map(pointOf);
    const to = { x: from.reduce((a, p) => a + p.x, 0) / from.length, y: from.reduce((a, p) => a + p.y, 0) / from.length };
    const pair = refs.length > 1;
    const added: Ghost[] = refs.map((ref, k) => ({
      id: ++ghostSeq,
      card: game.cardAt(state, ref)!,
      from: from[k],
      to,
      tilt: pair ? (k === 0 ? 9 : -9) : 0,
      split: pair ? 0.55 : 0,
      sparkle: k === 0,
    }));
    setGhosts((g) => [...g, ...added]);
  };

  const removeCards = (refs: PyramidRef[]) => {
    safeHaptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    setSel(null);
    animateRemoval(refs);
    apply(game.remove(state, refs));
  };

  const tap = (ref: PyramidRef) => {
    const card = game.cardAt(state, ref);
    if (!card) return;
    if (game.rank(card) === game.target) return removeCards([ref]);
    if (!selected) return setSel({ ref, state });
    if (sameRef(selected, ref)) return setSel(null);
    if (game.canRemove(state, [selected, ref])) return removeCards([selected, ref]);
    safeHaptic(Haptics.selectionAsync());
    setSel({ ref, state });
  };

  const onStock = () => {
    setSel(null);
    apply(game.draw(state));
  };

  return (
    <View className="flex-1" onLayout={onLayout}>
      {w > 0 && (
        <>
          <View style={{ height: pyramidHeight, marginTop: top }}>
            {state.pyramid.map((card, i) => {
              if (!card) return null;
              const free = game.isFree(state, i);
              const ref: PyramidRef = { kind: 'pyramid', i };
              return (
                <View key={i} style={{ position: 'absolute', left: leftOf(i), top: rowOf(i) * step }}>
                  {covered ? (
                    <FlippingCard
                      faceDown={game.isFaceDown(state, i)}
                      CardView={CardView}
                      card={card}
                      width={w}
                      height={h}
                      selected={sameRef(selected, ref)}
                      onPress={free ? () => tap(ref) : undefined}
                    />
                  ) : (
                    <CardView card={card} width={w} selected={sameRef(selected, ref)} onPress={free ? () => tap(ref) : undefined} />
                  )}
                </View>
              );
            })}
          </View>

          <View onLayout={layoutOf('row')} style={{ marginTop: top + 12 }} className="flex-row items-center justify-center gap-4">
            <View className="items-center gap-1">
              {state.stock.length > 0 ? (
                <CardView faceDown width={w} onPress={onStock} />
              ) : (
                <EmptySlot
                  width={w}
                  ratio={ratio}
                  icon={canRedeal ? 'refresh' : 'close'}
                  accessibilityLabel={canRedeal ? 'Gira di nuovo il mazzo' : 'Mazzo finito'}
                  onPress={canRedeal ? onStock : undefined}
                />
              )}
              <Text className="text-[11px] font-semibold text-white/80">
                {state.stock.length} · giro {state.pass}
                {passes ? ` di ${passes}` : ''}
              </Text>
            </View>
            <View onLayout={layoutOf('item')} className="items-center gap-1">
              <View onLayout={layoutOf('box')} style={{ width: w + w * 0.3, height: h }}>
                {wastePrev && (
                  <View style={{ position: 'absolute', left: 0, top: 0, opacity: 0.6 }}>
                    <CardView card={wastePrev} width={w} />
                  </View>
                )}
                <View style={{ position: 'absolute', left: wasteLeft, top: 0 }}>
                  {wasteTop ? (
                    <CardView card={wasteTop} width={w} selected={sameRef(selected, { kind: 'waste' })} onPress={() => tap({ kind: 'waste' })} />
                  ) : (
                    <EmptySlot width={w} ratio={ratio} accessibilityLabel="Scarti vuoti" />
                  )}
                </View>
              </View>
              <Text className="text-[11px] font-semibold text-white/80">scarti {state.waste.length}</Text>
            </View>
          </View>

          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {ghosts.map((g) => (
              <RemovedCard key={g.id} ghost={g} CardView={CardView} width={w} height={h} onDone={dropGhost} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/** Durata della carta che si gira. */
const FLIP_MS = 420;

/**
 * Carta che si gira quando cambia lato: il dorso ruota fino a mettersi di taglio, poi ruota la faccia fino
 * a mostrarsi (e al contrario annullando una mossa). A metà giro la carta si solleva un poco.
 */
function FlippingCard({
  faceDown,
  CardView,
  card,
  width,
  height,
  selected,
  onPress,
}: {
  faceDown: boolean;
  CardView: CardView;
  card: string;
  width: number;
  height: number;
  selected?: boolean;
  onPress?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  // 0: dorso, 1: faccia
  const p = useSharedValue(faceDown ? 0 : 1);

  useEffect(() => {
    const target = faceDown ? 0 : 1;
    p.value = reduceMotion ? target : withTiming(target, { duration: FLIP_MS, easing: Easing.inOut(Easing.quad) });
  }, [faceDown, p, reduceMotion]);

  const backStyle = useAnimatedStyle(() => ({
    opacity: p.value < 0.5 ? 1 : 0,
    transform: [{ perspective: 800 }, { rotateY: `${p.value * 180}deg` }, { scale: 1 + 0.1 * Math.sin(Math.PI * p.value) }],
  }));
  const frontStyle = useAnimatedStyle(() => ({
    opacity: p.value >= 0.5 ? 1 : 0,
    transform: [{ perspective: 800 }, { rotateY: `${(p.value - 1) * 180}deg` }, { scale: 1 + 0.1 * Math.sin(Math.PI * p.value) }],
  }));

  return (
    <View style={{ width, height }}>
      <Animated.View style={frontStyle}>
        <CardView card={card} width={width} selected={selected} onPress={faceDown ? undefined : onPress} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0 }, backStyle]}>
        <CardView faceDown width={width} />
      </Animated.View>
    </View>
  );
}

/** Carta tolta: si avvicina alla compagna inclinandosi, poi si ingrandisce e svanisce con un luccichio. */
function RemovedCard({
  ghost,
  CardView,
  width,
  height,
  onDone,
}: {
  ghost: Ghost;
  CardView: CardView;
  width: number;
  height: number;
  onDone: (id: number) => void;
}) {
  const p = useSharedValue(0);
  const { id, from, to, tilt, split } = ghost;

  useEffect(() => {
    p.value = withTiming(1, { duration: GHOST_MS, easing: Easing.inOut(Easing.quad) });
    const t = setTimeout(() => onDone(id), GHOST_MS + 40);
    return () => clearTimeout(t);
  }, [p, id, onDone]);

  const cardStyle = useAnimatedStyle(() => {
    const move = split > 0 ? Math.min(1, p.value / split) : 1;
    const pop = Math.max(0, (p.value - split) / (1 - split));
    return {
      opacity: 1 - pop,
      transform: [{ translateX: (to.x - from.x) * move }, { translateY: (to.y - from.y) * move }, { rotate: `${tilt * move}deg` }, { scale: 1 + 0.3 * pop }],
    };
  });

  const sparkleSize = width * 1.2;
  const sparkleStyle = useAnimatedStyle(() => {
    const pop = Math.max(0, (p.value - split) / (1 - split));
    return { opacity: Math.sin(Math.PI * pop), transform: [{ scale: 0.4 + 0.9 * pop }] };
  });

  return (
    <>
      <Animated.View style={[{ position: 'absolute', left: from.x, top: from.y }, cardStyle]}>
        <CardView card={ghost.card} width={width} />
      </Animated.View>
      {ghost.sparkle && (
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: to.x + width / 2 - sparkleSize / 2,
              top: to.y + height / 2 - sparkleSize / 2,
              width: sparkleSize,
              height: sparkleSize,
              alignItems: 'center',
              justifyContent: 'center',
            },
            sparkleStyle,
          ]}
        >
          <Text style={{ fontSize: width * 0.8 }}>✨</Text>
        </Animated.View>
      )}
    </>
  );
}
