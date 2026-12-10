/** Tavolo della piramide: si tocca una carta libera, poi quella che fa 13 con lei (i Re vanno via da soli). */
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { LayoutChangeEvent, Text, View } from 'react-native';
import { fRank } from '@/features/cards/engine/french';
import { cardHeight, EmptySlot, safeHaptic, SolitaireCard } from './components';
import {
  canRedeal,
  canRemove,
  cardAt,
  draw,
  indexOf,
  isFree,
  PYRAMID_MODES,
  PYRAMID_ROWS,
  PyramidRef,
  PyramidState,
  remove,
  rowOf,
} from './pyramid';
import { usePyramidStore } from './store';

const sameRef = (a: PyramidRef | null, b: PyramidRef) => !!a && a.kind === b.kind && (a.kind === 'waste' || a.i === (b as { i: number }).i);

export function PyramidBoard({ state }: { state: PyramidState }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  // la selezione vale solo per lo stato su cui è stata fatta (annullando una mossa sparisce)
  const [sel, setSel] = useState<{ ref: PyramidRef; state: PyramidState } | null>(null);
  const selected = sel && sel.state === state ? sel.ref : null;
  const apply = usePyramidStore((s) => s.apply);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  const tap = (ref: PyramidRef) => {
    const card = cardAt(state, ref);
    if (!card) return;
    if (fRank(card) === 13) {
      safeHaptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      setSel(null);
      return apply(remove(state, [ref]));
    }
    if (!selected) return setSel({ ref, state });
    if (sameRef(selected, ref)) return setSel(null);
    if (canRemove(state, [selected, ref])) {
      safeHaptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      setSel(null);
      return apply(remove(state, [selected, ref]));
    }
    safeHaptic(Haptics.selectionAsync());
    setSel({ ref, state });
  };

  const onStock = () => {
    setSel(null);
    apply(draw(state));
  };

  // misure: 7 carte nell'ultima fila, ogni fila scende di mezza carta, sotto mazzo e scarti
  const gap = 4;
  const byWidth = (size.w - gap * (PYRAMID_ROWS - 1)) / PYRAMID_ROWS;
  const byHeight = (size.h - 24) / (5.3 * 1.55);
  const w = Math.floor(Math.min(byWidth, byHeight, 84));
  const h = cardHeight(w);
  const step = Math.round(h * 0.5);
  const pyramidHeight = step * (PYRAMID_ROWS - 1) + h;
  const top = Math.max(0, (size.h - pyramidHeight - h - 40) / 3);

  const passes = PYRAMID_MODES[state.mode].passes;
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
              const free = isFree(state, i);
              const ref: PyramidRef = { kind: 'pyramid', i };
              return (
                <View key={i} style={{ position: 'absolute', left: (size.w - rowWidth) / 2 + c * (w + gap), top: r * step }}>
                  <SolitaireCard card={card} width={w} selected={sameRef(selected, ref)} onPress={free ? () => tap(ref) : undefined} />
                </View>
              );
            })}
          </View>

          <View style={{ marginTop: top + 12 }} className="flex-row items-center justify-center gap-4">
            <View className="items-center gap-1">
              {state.stock.length > 0 ? (
                <SolitaireCard faceDown width={w} onPress={onStock} />
              ) : (
                <EmptySlot
                  width={w}
                  icon={canRedeal(state) ? 'refresh' : 'close'}
                  accessibilityLabel={canRedeal(state) ? 'Gira di nuovo il mazzo' : 'Mazzo finito'}
                  onPress={canRedeal(state) ? onStock : undefined}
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
                    <SolitaireCard card={wastePrev} width={w} />
                  </View>
                )}
                <View style={{ position: 'absolute', left: wastePrev ? w * 0.3 : w * 0.15, top: 0 }}>
                  {wasteTop ? (
                    <SolitaireCard
                      card={wasteTop}
                      width={w}
                      selected={sameRef(selected, { kind: 'waste' })}
                      onPress={() => tap({ kind: 'waste' })}
                    />
                  ) : (
                    <EmptySlot width={w} accessibilityLabel="Scarti vuoti" />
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
