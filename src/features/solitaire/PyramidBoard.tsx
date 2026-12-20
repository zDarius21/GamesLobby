/** Tavolo della piramide: si tocca una carta libera, poi quella che fa la somma con lei (i Re vanno via da soli). */
import * as Haptics from 'expo-haptics';
import { ComponentType, useState } from 'react';
import { LayoutChangeEvent, Text, View } from 'react-native';
import { CARD_RATIO, ITALIAN_RATIO } from '@/features/cards/components/PlayingCard';
import { EmptySlot, safeHaptic, SolitaireCard } from './components';
import { ItalianCard } from './ItalianBoard';
import { FRENCH_PYRAMID, indexOf, ITALIAN_PYRAMID, ItalianPyramidMode, PyramidGame, PyramidMode, PyramidRef, PyramidState, rowOf, rowsFor } from './pyramid';
import { useItalianPyramidStore, usePyramidStore } from './store';

const sameRef = (a: PyramidRef | null, b: PyramidRef) => !!a && a.kind === b.kind && (a.kind === 'waste' || a.i === (b as { i: number }).i);

type CardView = ComponentType<{ card?: string; width: number; faceDown?: boolean; selected?: boolean; onPress?: () => void }>;

export function PyramidBoard({ state }: { state: PyramidState<PyramidMode> }) {
  const apply = usePyramidStore((s) => s.apply);
  return <PyramidTable state={state} game={FRENCH_PYRAMID} apply={apply} CardView={SolitaireCard} ratio={CARD_RATIO} />;
}

export function ItalianPyramidBoard({ state }: { state: PyramidState<ItalianPyramidMode> }) {
  const apply = useItalianPyramidStore((s) => s.apply);
  return <PyramidTable state={state} game={ITALIAN_PYRAMID} apply={apply} CardView={ItalianCard} ratio={ITALIAN_RATIO} />;
}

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

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  const tap = (ref: PyramidRef) => {
    const card = game.cardAt(state, ref);
    if (!card) return;
    if (game.rank(card) === game.target) {
      safeHaptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      setSel(null);
      return apply(game.remove(state, [ref]));
    }
    if (!selected) return setSel({ ref, state });
    if (sameRef(selected, ref)) return setSel(null);
    if (game.canRemove(state, [selected, ref])) {
      safeHaptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      setSel(null);
      return apply(game.remove(state, [selected, ref]));
    }
    safeHaptic(Haptics.selectionAsync());
    setSel({ ref, state });
  };

  const onStock = () => {
    setSel(null);
    apply(game.draw(state));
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
  const canRedeal = game.canRedeal(state);
  const wasteTop = state.waste.at(-1);
  const wastePrev = state.waste.at(-2);

  return (
    <View className="flex-1" onLayout={onLayout}>
      {w > 0 && (
        <>
          <View style={{ height: pyramidHeight, marginTop: top }}>
            {state.pyramid.map((card, i) => {
              if (!card) return null;
              const r = rowOf(i);
              const c = i - indexOf(r, 0);
              const rowWidth = (r + 1) * w + r * gap;
              const free = game.isFree(state, i);
              const ref: PyramidRef = { kind: 'pyramid', i };
              return (
                <View key={i} style={{ position: 'absolute', left: (size.w - rowWidth) / 2 + c * (w + gap), top: r * step }}>
                  <CardView card={card} width={w} selected={sameRef(selected, ref)} onPress={free ? () => tap(ref) : undefined} />
                </View>
              );
            })}
          </View>

          <View style={{ marginTop: top + 12 }} className="flex-row items-center justify-center gap-4">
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
            <View className="items-center gap-1">
              <View style={{ width: w + w * 0.3, height: h }}>
                {wastePrev && (
                  <View style={{ position: 'absolute', left: 0, top: 0, opacity: 0.6 }}>
                    <CardView card={wastePrev} width={w} />
                  </View>
                )}
                <View style={{ position: 'absolute', left: wastePrev ? w * 0.3 : w * 0.15, top: 0 }}>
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
        </>
      )}
    </View>
  );
}
