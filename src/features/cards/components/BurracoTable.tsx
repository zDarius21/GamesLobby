import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { seatNames, teamNames } from '../catalog';
import type { CardMove } from '../engine/auto';
import {
  analyzeBurracoMeld,
  BurracoMeld,
  BurracoState,
  isBurraco,
  isCleanMeld,
  sortBurracoHand,
  teamHasBurraco,
} from '../engine/burraco';
import { FCard } from '../engine/french';
import { FlyIn, FROM_DECK_TO_HAND, seatVector } from './CardMotion';
import { FrenchCard } from './FrenchCard';
import { PlayingCard } from './PlayingCard';

/** Le combinazioni in tavola escono verso il mazzo, in basso. */
const MELD_OUT = { x: 0, y: 160 };

export type MoveHandler = (m: CardMove) => Promise<string | null> | string | null;

/** Tavolo del Burraco: combinazioni delle due squadre, mazzo, scarti (tutti visibili), pozzetti e la mano. */
export function BurracoTable({
  state,
  onMove,
  names: given,
}: {
  state: BurracoState;
  onMove: MoveHandler;
  /** Nomi dei posti (0 = tu). */
  names?: string[];
}) {
  const { width: screenW } = useWindowDimensions();
  const n = state.numPlayers;
  const names = given ?? seatNames('burraco', n);
  // nomi delle due squadre: in due i giocatori, in quattro Noi e Loro
  const teams = n === 2 ? [names[0], names[1]] : teamNames('burraco', 4);
  const [selected, setSelected] = useState<FCard[]>([]);
  const [bySuit, setBySuit] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const myTurn = state.turn === 0 && (state.phase === 'draw' || state.phase === 'play');
  const canPlay = myTurn && state.phase === 'play';

  // A ogni cambio di turno si azzera la selezione.
  useEffect(() => {
    setSelected([]);
    setMessage(null);
  }, [state.turn, state.handNo]);

  const hand = useMemo(() => sortBurracoHand(state.hands[0], bySuit), [state.hands, bySuit]);
  // Le carte selezionate devono essere ancora in mano (dopo il pozzetto la mano cambia tutta).
  const sel = selected.filter((c) => hand.includes(c));
  const taken = state.lastTake?.player === 0 ? state.lastTake.cards : [];

  const run = async (move: CardMove) => {
    const err = await onMove(move);
    setMessage(err);
    if (!err) setSelected([]);
  };

  const toggle = (c: FCard) => {
    if (!canPlay) return;
    setMessage(null);
    setSelected((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  };

  const selInfo = sel.length >= 3 ? analyzeBurracoMeld(sel) : null;

  const tapMeld = (m: BurracoMeld) => {
    if (!canPlay) return;
    if (m.team !== 0) return setMessage('Puoi attaccare solo alle combinazioni della tua squadra');
    if (sel.length === 0) return setMessage('Seleziona le carte da attaccare, poi tocca la combinazione');
    run({ kind: 'attachCards', cards: sel, meldId: m.id });
  };
  const draw = (from: 'stock' | 'discard') => {
    if (!myTurn || state.phase !== 'draw') return;
    run({ kind: 'draw', from });
  };

  const pozzettoMine = state.pozzettoBy[0] >= 0;
  const burracoMine = teamHasBurraco(state, 0);
  let status: string;
  if (message) status = message;
  else if (!myTurn) status = state.phase === 'draw' || state.phase === 'play' ? `Tocca a ${names[state.turn] ?? '…'}…` : '';
  else if (state.phase === 'draw') status = 'Pesca dal mazzo o prendi tutti gli scarti';
  else if (selInfo) status = `${selInfo.kind === 'run' ? 'Scala' : 'Tris'} da ${sel.length} carte: tocca Cala`;
  else if (pozzettoMine && burracoMine) status = "Puoi chiudere: cala tutto e scarta l'ultima carta";
  else if (pozzettoMine) status = 'Per chiudere serve un burraco (7 carte)';
  else status = 'Cala, attacca (carte + tocca la combinazione) e scarta';

  const handOver = state.phase === 'handOver' || state.phase === 'gameOver';
  const avail = Math.min(screenW, 520) - 32;
  // mani grandi (dopo aver preso gli scarti) su più file, un po' sovrapposte
  const perRow = hand.length <= 9 ? Math.max(1, hand.length) : Math.ceil(hand.length / Math.ceil(hand.length / 11));
  const rows: FCard[][] = [];
  for (let i = 0; i < hand.length; i += perRow) rows.push(hand.slice(i, i + perRow));
  const maxRow = Math.max(1, ...rows.map((r) => r.length));
  const cw = Math.round(Math.max(40, Math.min(rows.length > 2 ? 48 : 58, avail / (maxRow * 0.78 + 0.22))));
  const step = maxRow > 1 ? Math.min(cw + 4, (avail - cw) / (maxRow - 1)) : 0;
  // dalla terza fila in su le file si sovrappongono (resta scoperto l'angolo con valore e seme)
  const rowOverlap = rows.length > 2 ? -Math.round(cw * 0.75) : 0;

  // gli altri giocatori in alto, nell'ordine in cui sono seduti (sinistra, di fronte, destra)
  const others = n === 2 ? [1] : [3, 2, 1];

  return (
    <View className="flex-1">
      <View className="flex-1">
        <View className="flex-row flex-wrap items-center justify-center gap-1.5 px-1 pt-2">
          {others.map((p) => {
            const active = state.turn === p && !handOver;
            return (
              <View key={p} className={`flex-row items-center gap-1 rounded-full px-3 py-1 ${active ? 'bg-amber-400' : 'bg-black/25'}`}>
                <AppText className={`text-xs font-bold ${active ? 'text-black' : 'text-white'}`} numberOfLines={1}>
                  {names[p]}
                  {n === 4 && p === 2 && names[2] !== 'Compagno' ? ' (compagno)' : ''}
                </AppText>
                <AppText className={`text-xs ${active ? 'text-black' : 'text-white/80'}`}>· {state.hands[p].length}</AppText>
              </View>
            );
          })}
        </View>
        <View className="flex-row justify-center gap-3 pt-1">
          {[0, 1].map((t) => (
            <AppText key={t} className="text-[11px] text-white/80">
              {teams[t]}: pozzetto {state.pozzettoBy[t] >= 0 ? 'preso ✓' : 'da prendere'}
            </AppText>
          ))}
        </View>
        {state.lastAction && (state.lastAction.player !== 0 || /pozzetto/.test(state.lastAction.text)) && (
          <AppText className="px-3 pt-1 text-center text-xs text-white/85" numberOfLines={2}>
            {state.lastAction.player === 0
              ? 'Hai preso il pozzetto!'
              : `${names[state.lastAction.player]}: ${state.lastAction.text}`}
          </AppText>
        )}

        <ScrollView className="flex-1" contentContainerClassName="gap-2 p-2">
          {[0, 1].map((t) => {
            const melds = state.melds.filter((m) => m.team === t);
            return (
              <View key={t} className="gap-1.5">
                <AppText className="text-[11px] font-semibold uppercase tracking-wide text-white/70">
                  {t === 0 && n === 2 ? 'Le tue combinazioni' : t === 0 ? 'Le nostre combinazioni' : `Combinazioni di ${teams[1]}`}
                </AppText>
                {melds.length === 0 ? (
                  <AppText className="text-xs text-white/50">Ancora nessuna</AppText>
                ) : (
                  <View className="flex-row flex-wrap gap-2">
                    {melds.map((m) => {
                      const burraco = isBurraco(m);
                      return (
                        <Pressable
                          key={m.id}
                          accessibilityRole="button"
                          accessibilityLabel={
                            t === 0 ? 'Combinazione: tocca per attaccare le carte selezionate' : 'Combinazione degli avversari'
                          }
                          onPress={() => tapMeld(m)}
                          className={`items-start rounded-xl p-1 ${t === 0 ? 'bg-sky-300/25' : 'bg-black/20'} ${
                            burraco ? 'border-2 border-amber-300' : canPlay && t === 0 && sel.length > 0 ? 'border border-amber-200' : ''
                          }`}
                        >
                          <View className="flex-row">
                            {m.cards.map((c, i) => (
                              // le carte calate arrivano dal posto di chi le ha giocate; a fine smazzata escono verso il mazzo
                              <FlyIn
                                key={c}
                                from={seatVector(t === 0 ? 0 : 1, 2)}
                                delay={i * 30}
                                exitTo={MELD_OUT}
                                exitDelay={i * 20}
                                style={{ marginLeft: i ? -18 : 0 }}
                              >
                                <FrenchCard card={c} width={32} />
                              </FlyIn>
                            ))}
                          </View>
                          {burraco && (
                            <AppText className="px-1 text-[10px] font-bold text-amber-200">
                              Burraco {isCleanMeld(m) ? 'pulito' : 'sporco'}
                            </AppText>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>

        <View className="flex-row items-end justify-center gap-4 px-1 pb-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pesca dal mazzo"
            onPress={() => draw('stock')}
            className="items-center gap-1 active:opacity-70"
          >
            <PlayingCard faceDown plainBack width={46} />
            <AppText className="text-[11px] font-semibold text-white">Mazzo {state.stock.length}</AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Prendi tutti gli scarti (${state.discard.length})`}
            onPress={() => draw('discard')}
            className="flex-1 items-center gap-1 active:opacity-70"
          >
            <View className="flex-row" style={{ minHeight: 71 }}>
              {state.discard.slice(-9).map((c, i) => (
                <FlyIn key={c} from={{ x: 0, y: -120 }} style={{ marginLeft: i ? -26 : 0 }}>
                  <FrenchCard card={c} width={46} />
                </FlyIn>
              ))}
            </View>
            <AppText className="text-[11px] font-semibold text-white">
              Scarti {state.discard.length}
              {state.discard.length > 9 ? ' (si vedono le ultime 9)' : ''}
            </AppText>
          </Pressable>
          <View className="items-center gap-1">
            <View className="flex-row gap-1">
              {[0, 1].map((t) =>
                state.pozzetti[t].length > 0 ? (
                  <PlayingCard key={t} faceDown plainBack width={22} />
                ) : (
                  <View key={t} style={{ width: 22, height: 34 }} />
                ),
              )}
            </View>
            <AppText className="text-[10px] text-white/80">Pozzetti</AppText>
          </View>
        </View>
      </View>

      <View className="flex-row items-center gap-2 py-1.5">
        <AppText className="flex-1 text-sm font-semibold text-white/90" numberOfLines={2}>
          {status}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={bySuit ? 'Ordina per valore' : 'Ordina per seme'}
          onPress={() => setBySuit((v) => !v)}
          hitSlop={8}
          className="flex-row items-center gap-1 rounded-full bg-black/25 px-3 py-1.5"
        >
          <Ionicons name="swap-vertical" size={14} color="#fff" />
          <AppText className="text-xs font-semibold text-white">{bySuit ? 'Seme' : 'Valore'}</AppText>
        </Pressable>
      </View>

      {canPlay && (
        <View className="mb-2 flex-row gap-2">
          <Button
            title="Cala"
            onPress={() => run({ kind: 'meld', cards: sel })}
            disabled={!selInfo}
            className="min-h-11 flex-1 px-3"
          />
          <Button
            title="Scarta"
            variant="secondary"
            onPress={() => run({ kind: 'discard', card: sel[0] })}
            disabled={sel.length !== 1}
            className="min-h-11 flex-1 px-3"
          />
          {sel.length > 0 && (
            <Button title="Annulla" variant="ghost" onPress={() => setSelected([])} className="min-h-11 px-3" />
          )}
        </View>
      )}

      <View className="items-center pb-1">
        {rows.map((row, r) => (
          <View key={r} className="flex-row" style={{ width: avail, justifyContent: 'center', marginTop: r ? rowOverlap : 0 }}>
            {row.map((c, i) => (
              // le carte pescate arrivano dal mazzo; le altre scorrono quando la mano cambia
              <FlyIn
                key={c}
                from={FROM_DECK_TO_HAND}
                delay={Math.min(i, 10) * 30}
                exitTo={handOver ? FROM_DECK_TO_HAND : null}
                exitDelay={Math.min(i, 10) * 20}
                style={{ marginLeft: i ? step - cw : 0, marginTop: sel.includes(c) ? 0 : 8 }}
              >
                <FrenchCard card={c} width={cw} selected={sel.includes(c)} marked={taken.includes(c)} onPress={() => toggle(c)} />
              </FlyIn>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
