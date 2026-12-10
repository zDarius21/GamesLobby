/**
 * Tavolo di FreeCell: si tocca una carta (con le carte sotto di lei, se formano una scala) e poi dove
 * metterla; toccando di nuovo la stessa carta va da sola nel posto migliore.
 */
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { LayoutChangeEvent, Pressable, View } from 'react-native';
import { cardHeight, cardStrip, EmptySlot, safeHaptic, SolitaireCard, SUIT_ICONS } from './components';
import {
  bestMove,
  countFor,
  FOUNDATION_SUITS,
  FREECELL_COLUMNS,
  FreecellLoc,
  FreecellState,
  maxMovable,
  play,
  runLength,
} from './freecell';
import { useFreecellStore } from './store';

type Selection = { from: FreecellLoc; count: number; state: FreecellState };

export function FreecellBoard({ state }: { state: FreecellState }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  // la selezione vale solo per lo stato su cui è stata fatta (annullando una mossa sparisce)
  const [sel, setSel] = useState<Selection | null>(null);
  const selected = sel && sel.state === state ? sel : null;
  const apply = useFreecellStore((s) => s.apply);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  const fail = () => safeHaptic(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));

  const moveTo = (from: FreecellLoc, count: number, to: FreecellLoc) => {
    const n = to.kind === 'column' ? countFor(state, from, count, to) : count;
    const next = n > 0 ? play(state, from, n, to) : state;
    setSel(null);
    if (next === state) return false;
    safeHaptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    apply(next);
    return true;
  };

  const auto = (from: FreecellLoc, count: number) => {
    const m = bestMove(state, from, count);
    if (!m || !moveTo(from, m.count, m.to)) {
      setSel(null);
      fail();
    }
  };

  const isSource = (loc: FreecellLoc) => !!selected && selected.from.kind === loc.kind && selected.from.i === loc.i;

  const tapColumnCard = (i: number, k: number) => {
    const col = state.columns[i];
    const count = col.length - k;
    const loc: FreecellLoc = { kind: 'column', i };
    const movable = count <= runLength(col);
    if (selected && !isSource(loc)) {
      if (moveTo(selected.from, selected.count, loc)) return;
      if (movable) setSel({ from: loc, count, state });
      else fail();
      return;
    }
    if (!movable) {
      setSel(null);
      return fail();
    }
    if (selected && selected.count === count) return auto(loc, count);
    safeHaptic(Haptics.selectionAsync());
    setSel({ from: loc, count, state });
  };

  const tapEmptyColumn = (i: number) => {
    if (!selected) return;
    if (!moveTo(selected.from, selected.count, { kind: 'column', i })) fail();
  };

  const tapCell = (i: number) => {
    const loc: FreecellLoc = { kind: 'cell', i };
    const card = state.cells[i];
    if (selected) {
      if (isSource(loc)) return auto(loc, 1);
      if (!card) {
        if (selected.count !== 1 || !moveTo(selected.from, 1, loc)) {
          setSel(null);
          fail();
        }
        return;
      }
    }
    if (!card) return;
    safeHaptic(Haptics.selectionAsync());
    setSel({ from: loc, count: 1, state });
  };

  const tapFoundation = () => {
    if (!selected) return;
    if (selected.count !== 1 || !moveTo(selected.from, 1, { kind: 'foundation', i: 0 })) {
      setSel(null);
      fail();
    }
  };

  // misure: 8 colonne su tutta la larghezza; in alto celle e basi
  const gap = 4;
  const w = Math.floor(Math.min((size.w - gap * (FREECELL_COLUMNS - 1)) / FREECELL_COLUMNS, (size.h - 16) / (1.55 * 3.2), 80));
  const h = cardHeight(w);
  const x = (k: number) => (size.w - FREECELL_COLUMNS * w - (FREECELL_COLUMNS - 1) * gap) / 2 + k * (w + gap);
  const columnsTop = h + 14;
  const columnsHeight = size.h - columnsTop - 4;
  const strip = cardStrip(w);
  const maxStep = Math.max(strip, Math.round(h * 0.3));
  const stepFor = (len: number) => (len <= 1 ? 0 : Math.max(8, Math.min(maxStep, Math.floor((columnsHeight - h) / (len - 1)))));

  return (
    <View className="flex-1" onLayout={onLayout}>
      {w > 0 && (
        <>
          {/* celle libere a sinistra, basi a destra */}
          {state.cells.map((card, i) => (
            <View key={`cell${i}`} style={{ position: 'absolute', left: x(i), top: 4 }}>
              {card ? (
                <SolitaireCard card={card} width={w} selected={isSource({ kind: 'cell', i })} onPress={() => tapCell(i)} />
              ) : (
                <EmptySlot width={w} label="cella" accessibilityLabel={`Cella libera ${i + 1}`} onPress={() => tapCell(i)} />
              )}
            </View>
          ))}
          {FOUNDATION_SUITS.map((suit, i) => {
            const rank = state.foundations[i];
            return (
              <Pressable
                key={suit}
                accessibilityRole="button"
                accessibilityLabel={`Base di ${suit}`}
                onPress={tapFoundation}
                style={{ position: 'absolute', left: x(FREECELL_COLUMNS - 4 + i), top: 4 }}
              >
                {rank > 0 ? (
                  <SolitaireCard card={`${rank}${suit}0`} width={w} />
                ) : (
                  <View pointerEvents="none">
                    <EmptySlot width={w} icon={SUIT_ICONS[suit]} accessibilityLabel="Base vuota" />
                  </View>
                )}
              </Pressable>
            );
          })}
          {state.columns.map((col, i) => {
            const step = stepFor(col.length);
            const loc: FreecellLoc = { kind: 'column', i };
            const source = isSource(loc);
            return (
              <View
                key={`col${i}`}
                style={{ position: 'absolute', left: x(i), top: columnsTop, width: w, height: h + Math.max(0, col.length - 1) * step }}
              >
                {col.length === 0 ? (
                  <EmptySlot
                    width={w}
                    highlight={!!selected && selected.count <= maxMovable(state, true)}
                    accessibilityLabel={`Colonna vuota ${i + 1}`}
                    onPress={() => tapEmptyColumn(i)}
                  />
                ) : (
                  col.map((card, k) => (
                    <View key={card} style={{ position: 'absolute', left: 0, top: k * step }}>
                      <SolitaireCard
                        card={card}
                        width={w}
                        selected={source && k >= col.length - selected!.count}
                        onPress={() => tapColumnCard(i, k)}
                      />
                    </View>
                  ))
                )}
              </View>
            );
          })}
        </>
      )}
    </View>
  );
}
