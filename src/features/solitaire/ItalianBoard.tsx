/**
 * Tavolo del solitario con le carte italiane: in alto mazzo, scarti e basi, sotto le 7 colonne.
 * Si tocca una carta scoperta (con quelle sopra di lei, se formano una scala) e poi dove metterla;
 * toccando di nuovo la stessa carta va da sola nel posto migliore.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { Card, RANK_LABELS, rankOf, suitOf } from '@/features/cards/engine/deck';
import { ITALIAN_RATIO, PlayingCard, SUIT_COLORS, SUIT_ICONS } from '@/features/cards/components/PlayingCard';
import { EmptySlot, safeHaptic } from './components';
import {
  bestMove,
  countFor,
  draw,
  ITALIAN_COLUMNS,
  ITALIAN_FOUNDATIONS,
  ITALIAN_MODES,
  ItalianLoc,
  ItalianState,
  play,
  runLength,
} from './italian';
import { useItalianStore } from './store';

const heightOf = (w: number) => Math.round(w * ITALIAN_RATIO);
const badgeFont = (w: number) => Math.max(11, Math.round(w * 0.26));

/**
 * Carta italiana con un'etichetta in alto (valore e seme): le immagini dei mazzi non hanno gli indici
 * negli angoli e nelle colonne si vede solo la parte in alto delle carte.
 */
function ItalianCard({ card, width, faceDown, selected, onPress }: { card?: Card; width: number; faceDown?: boolean; selected?: boolean; onPress?: () => void }) {
  const font = badgeFont(width);
  const body = (
    <View>
      <PlayingCard card={card} width={width} faceDown={faceDown} highlighted={selected} />
      {card && !faceDown && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 2,
            top: 2,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 1,
            paddingHorizontal: 3,
            borderRadius: 4,
            backgroundColor: 'rgba(255,255,255,0.94)',
          }}
        >
          <Text style={{ color: SUIT_COLORS[suitOf(card)], fontSize: font, lineHeight: font * 1.2, fontWeight: '800' }}>{RANK_LABELS[rankOf(card)]}</Text>
          <MaterialCommunityIcons name={SUIT_ICONS[suitOf(card)]} size={font * 0.85} color={SUIT_COLORS[suitOf(card)]} />
        </View>
      )}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} onPress={onPress} className="active:opacity-80">
      {body}
    </Pressable>
  );
}

type Selection = { from: ItalianLoc; count: number; state: ItalianState };

export function ItalianBoard({ state }: { state: ItalianState }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  // la selezione vale solo per lo stato su cui è stata fatta (annullando una mossa sparisce)
  const [sel, setSel] = useState<Selection | null>(null);
  const selected = sel && sel.state === state ? sel : null;
  const apply = useItalianStore((s) => s.apply);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  const fail = () => safeHaptic(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));

  const moveTo = (from: ItalianLoc, count: number, to: ItalianLoc) => {
    const n = countFor(state, from, count, to);
    const next = n > 0 ? play(state, from, n, to) : state;
    setSel(null);
    if (next === state) return false;
    safeHaptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    apply(next);
    return true;
  };

  const auto = (from: ItalianLoc, count: number) => {
    const m = bestMove(state, from, count);
    if (!m || !moveTo(from, m.count, m.to)) {
      setSel(null);
      fail();
    }
  };

  const isSource = (loc: ItalianLoc) =>
    !!selected && selected.from.kind === loc.kind && (loc.kind !== 'column' || (selected.from as { i: number }).i === loc.i);

  const tapColumnCard = (i: number, k: number) => {
    const col = state.columns[i];
    const count = col.length - k;
    const loc: ItalianLoc = { kind: 'column', i };
    const movable = k >= state.hidden[i] && count <= runLength(state, i);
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

  const tapWaste = () => {
    if (!state.waste.length) return;
    if (isSource({ kind: 'waste' })) return auto({ kind: 'waste' }, 1);
    safeHaptic(Haptics.selectionAsync());
    setSel({ from: { kind: 'waste' }, count: 1, state });
  };

  const tapFoundation = () => {
    if (!selected) return;
    if (selected.count !== 1 || !moveTo(selected.from, 1, { kind: 'foundation' })) {
      setSel(null);
      fail();
    }
  };

  const onStock = () => {
    setSel(null);
    apply(draw(state));
  };

  // misure: 7 colonne su tutta la larghezza; in alto mazzo, scarti e basi
  const gap = 5;
  const w = Math.floor(Math.min((size.w - gap * (ITALIAN_COLUMNS - 1)) / ITALIAN_COLUMNS, (size.h - 16) / (ITALIAN_RATIO * 3.4), 84));
  const h = heightOf(w);
  const x = (k: number) => (size.w - ITALIAN_COLUMNS * w - (ITALIAN_COLUMNS - 1) * gap) / 2 + k * (w + gap);
  const columnsTop = h + 16;
  const columnsHeight = size.h - columnsTop - 4;
  const upStep = Math.max(Math.round(badgeFont(w) * 1.2) + 8, Math.round(h * 0.24));
  const downStep = Math.max(6, Math.round(h * 0.1));
  /** Distanza tra le carte di una colonna, stretta se la colonna è lunga. */
  const stepsFor = (i: number) => {
    const n = state.columns[i].length;
    const down = Math.min(state.hidden[i], n - 1);
    const up = Math.max(0, n - 1 - down);
    const room = columnsHeight - h;
    const need = down * downStep + up * upStep;
    const k = need > room && need > 0 ? room / need : 1;
    return { down: Math.max(3, Math.floor(downStep * k)), up: Math.max(10, Math.floor(upStep * k)) };
  };

  const fan = Math.min(ITALIAN_MODES[state.mode].draw, state.waste.length);
  const shown = state.waste.slice(state.waste.length - fan);
  const fanStep = Math.round(w * 0.32);

  return (
    <View className="flex-1" onLayout={onLayout}>
      {w > 0 && (
        <>
          {/* mazzo */}
          <View style={{ position: 'absolute', left: x(0), top: 4 }}>
            {state.stock.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Mazzo, ${state.stock.length} carte`} onPress={onStock} className="active:opacity-80">
                <PlayingCard faceDown width={w} />
              </Pressable>
            ) : (
              <EmptySlot
                width={w}
                ratio={ITALIAN_RATIO}
                icon={state.waste.length ? 'refresh' : undefined}
                accessibilityLabel={state.waste.length ? 'Rimetti gli scarti nel mazzo' : 'Mazzo finito'}
                onPress={state.waste.length ? onStock : undefined}
              />
            )}
          </View>

          {/* scarti: si vedono le ultime carte girate, si usa solo la cima */}
          <View style={{ position: 'absolute', left: x(1), top: 4, width: w + 2 * fanStep, height: h }}>
            {shown.map((card, k) => {
              const top = k === shown.length - 1;
              return (
                <View key={card} style={{ position: 'absolute', left: k * fanStep, top: 0 }}>
                  <ItalianCard
                    card={card}
                    width={w}
                    selected={top && isSource({ kind: 'waste' })}
                    onPress={top ? tapWaste : undefined}
                  />
                </View>
              );
            })}
          </View>

          {/* basi */}
          {ITALIAN_FOUNDATIONS.map((suit, i) => {
            const rank = state.foundations[i];
            return (
              <Pressable
                key={suit}
                accessibilityRole="button"
                accessibilityLabel="Base"
                onPress={tapFoundation}
                style={{ position: 'absolute', left: x(ITALIAN_COLUMNS - 4 + i), top: 4 }}
              >
                {rank > 0 ? (
                  <ItalianCard card={`${rank}${suit}`} width={w} />
                ) : (
                  <View pointerEvents="none">
                    <EmptySlot width={w} ratio={ITALIAN_RATIO} icon={SUIT_ICONS[suit]} accessibilityLabel="Base vuota" />
                  </View>
                )}
              </Pressable>
            );
          })}

          {/* colonne */}
          {state.columns.map((col, i) => {
            const steps = stepsFor(i);
            const tops: number[] = [];
            let y = 0;
            col.forEach((_, k) => {
              tops.push(y);
              y += k < state.hidden[i] ? steps.down : steps.up;
            });
            const source = isSource({ kind: 'column', i });
            return (
              <View
                key={`col${i}`}
                style={{ position: 'absolute', left: x(i), top: columnsTop, width: w, height: h + (tops.at(-1) ?? 0) }}
              >
                {col.length === 0 ? (
                  <EmptySlot
                    width={w}
                    ratio={ITALIAN_RATIO}
                    label="Re"
                    highlight={!!selected}
                    accessibilityLabel={`Colonna vuota ${i + 1}`}
                    onPress={() => tapEmptyColumn(i)}
                  />
                ) : (
                  col.map((card, k) => {
                    const down = k < state.hidden[i];
                    return (
                      <View key={card} style={{ position: 'absolute', left: 0, top: tops[k] }}>
                        <ItalianCard
                          card={down ? undefined : card}
                          faceDown={down}
                          width={w}
                          selected={source && k >= col.length - selected!.count}
                          onPress={() => tapColumnCard(i, k)}
                        />
                      </View>
                    );
                  })
                )}
              </View>
            );
          })}
        </>
      )}
    </View>
  );
}
