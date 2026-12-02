import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { FCard, sortFrench } from '../engine/french';
import type { CardMove } from '../engine/auto';
import { analyzeMeld, Meld, OPEN_POINTS, Scala40State } from '../engine/scala40';
import { FlyIn, FROM_DECK_TO_HAND, seatVector } from './CardMotion';
import { FrenchCard } from './FrenchCard';
import { PlayingCard } from './PlayingCard';

/** Le combinazioni in tavola escono verso il mazzo, in basso. */
const MELD_OUT = { x: 0, y: 160 };

export type MoveHandler = (m: CardMove) => Promise<string | null> | string | null;

export function Scala40Table({
  state,
  onMove,
  names = ['Tu', 'Computer'],
}: {
  state: Scala40State;
  onMove: MoveHandler;
  names?: string[];
}) {
  const { colors } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [selected, setSelected] = useState<FCard[]>([]);
  const [staged, setStaged] = useState<FCard[][]>([]);
  const [bySuit, setBySuit] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const myTurn = state.turn === 0 && (state.phase === 'draw' || state.phase === 'play');
  const canPlay = myTurn && state.phase === 'play';
  const opened = state.opened[0];

  // A ogni cambio di turno si azzera la selezione.
  useEffect(() => {
    setSelected([]);
    setStaged([]);
    setMessage(null);
  }, [state.turn, state.handNo]);

  const stagedCards = staged.flat();
  const hand = useMemo(
    () => sortFrench(state.hands[0].filter((c) => !stagedCards.includes(c)), bySuit),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.hands, bySuit, staged],
  );
  // Le carte selezionate devono essere ancora in mano.
  const sel = selected.filter((c) => hand.includes(c));

  const run = async (move: CardMove, after?: () => void) => {
    const err = await onMove(move);
    setMessage(err);
    if (!err) {
      setSelected([]);
      after?.();
    }
  };

  const toggle = (c: FCard) => {
    if (!canPlay) return;
    setMessage(null);
    setSelected((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  };

  const stagedValue = staged.reduce((a, g) => a + (analyzeMeld(g)?.value ?? 0), 0);
  const selInfo = sel.length >= 3 ? analyzeMeld(sel) : null;

  const prepare = () => {
    if (!selInfo) return setMessage('Le carte selezionate non formano una combinazione valida');
    setStaged((st) => [...st, sel]);
    setSelected([]);
    setMessage(null);
  };
  const open = () => {
    const groups = selInfo ? [...staged, sel] : staged;
    run({ kind: 'open', groups }, () => setStaged([]));
  };
  const tapMeld = (m: Meld) => {
    if (!canPlay) return;
    if (sel.length !== 1) return setMessage('Seleziona una carta da attaccare, poi tocca la combinazione');
    run({ kind: 'attach', card: sel[0], meldId: m.id });
  };
  const draw = (from: 'stock' | 'discard') => {
    if (!myTurn || state.phase !== 'draw') return;
    run({ kind: 'draw', from });
  };

  let status: string;
  if (message) status = message;
  else if (!myTurn) status = `Tocca a ${names[state.turn] ?? 'Computer'}…`;
  else if (state.phase === 'draw') status = 'Pesca dal mazzo o prendi lo scarto';
  else if (state.mustUse && state.hands[0].includes(state.mustUse)) status = 'Usa la carta presa dagli scarti';
  else if (!opened) status = `Per aprire servono ${OPEN_POINTS} punti · poi scarta una carta`;
  else status = 'Cala, attacca (carta + tocca combinazione) e scarta';

  const top = state.discard[state.discard.length - 1];
  // le carte rimaste in mano escono verso il mazzo solo quando si passa alla smazzata successiva
  const handOver = state.phase === 'handOver' || state.phase === 'gameOver';
  const avail = Math.min(screenW, 520) - 32;
  const rows = hand.length > 8 ? [hand.slice(0, Math.ceil(hand.length / 2)), hand.slice(Math.ceil(hand.length / 2))] : [hand];
  const maxRow = Math.max(1, ...rows.map((r) => r.length));
  // carte un po' sovrapposte (l'angolo con valore e seme resta scoperto) per farle più grandi
  const cw = Math.round(Math.max(44, Math.min(60, avail / (maxRow * 0.78 + 0.22))));
  const step = maxRow > 1 ? Math.min(cw + 4, (avail - cw) / (maxRow - 1)) : 0;

  return (
    <View className="flex-1">
      <View className="flex-1">
        <View className="flex-row items-center justify-between px-3 pt-3">
          <View className={`rounded-full px-3 py-1 ${!myTurn && state.phase !== 'handOver' ? 'bg-amber-400' : 'bg-black/25'}`}>
            <AppText className={`text-xs font-bold ${!myTurn ? 'text-black' : 'text-white'}`}>
              {names[1]} · {state.hands[1].length} carte · {state.opened[1] ? 'aperto' : 'non aperto'}
            </AppText>
          </View>
          <View className="flex-row">
            {state.hands[1].slice(0, 8).map((_, i) => (
              <PlayingCard key={i} faceDown plainBack width={18} style={{ marginLeft: i ? -12 : 0 }} />
            ))}
          </View>
        </View>
        {state.lastAction && (
          <AppText className="px-3 pt-1 text-xs text-white/80" numberOfLines={2}>
            {state.lastAction}
          </AppText>
        )}

        <ScrollView className="flex-1" contentContainerClassName="flex-row flex-wrap gap-2 p-3">
          {state.melds.length === 0 && staged.length === 0 && (
            <AppText className="text-sm text-white/60">Nessuna combinazione in tavola</AppText>
          )}
          {state.melds.map((m) => (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel="Combinazione: tocca per attaccare la carta selezionata"
              onPress={() => tapMeld(m)}
              className={`flex-row rounded-xl p-1 ${m.owner === 0 ? 'bg-sky-300/25' : 'bg-black/20'} ${
                canPlay && sel.length === 1 && opened ? 'border border-amber-300' : ''
              }`}
            >
              {m.cards.map((c, i) => (
                // le carte calate o attaccate arrivano dal posto di chi le ha giocate
                // a fine smazzata le combinazioni vengono raccolte verso il mazzo
                <FlyIn
                  key={c}
                  from={seatVector(m.owner, 2)}
                  delay={i * 40}
                  exitTo={MELD_OUT}
                  exitDelay={i * 25}
                  style={{ marginLeft: i ? -17 : 0 }}
                >
                  <FrenchCard card={c} width={36} />
                </FlyIn>
              ))}
            </Pressable>
          ))}
          {staged.map((g, k) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel="Togli la combinazione preparata"
              onPress={() => setStaged((st) => st.filter((_, i) => i !== k))}
              className="flex-row rounded-xl border-2 border-dashed border-amber-300 p-1"
            >
              {(analyzeMeld(g)?.cards ?? g).map((c, i) => (
                <FrenchCard key={c} card={c} width={36} style={{ marginLeft: i ? -17 : 0 }} />
              ))}
            </Pressable>
          ))}
        </ScrollView>

        <View className="flex-row items-end justify-center gap-5 pb-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pesca dal mazzo"
            onPress={() => draw('stock')}
            className="items-center gap-1 active:opacity-70"
          >
            <PlayingCard faceDown plainBack width={52} />
            <AppText className="text-[11px] font-semibold text-white">Mazzo {state.stock.length}</AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Prendi lo scarto"
            onPress={() => draw('discard')}
            className="items-center gap-1 active:opacity-70"
          >
            {top ? (
              // lo scarto arriva da chi l'ha buttato (il turno è appena passato all'altro)
              <FlyIn key={top} from={seatVector(state.phase === 'draw' ? (state.turn + 1) % 2 : state.turn, 2)}>
                <FrenchCard card={top} width={52} />
              </FlyIn>
            ) : (
              <View style={{ width: 52, height: 81 }} />
            )}
            <AppText className="text-[11px] font-semibold text-white">Scarti</AppText>
          </Pressable>
        </View>
      </View>

      <View className="flex-row items-center gap-2 py-2">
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
        <View className="mb-2 flex-row flex-wrap gap-2">
          {!opened ? (
            <>
              <SmallButton label="Prepara" onPress={prepare} disabled={!selInfo} />
              <SmallButton
                label={`Apri ${stagedValue + (selInfo?.value ?? 0)}/${OPEN_POINTS}`}
                onPress={open}
                disabled={stagedValue + (selInfo?.value ?? 0) < OPEN_POINTS}
                primary
              />
            </>
          ) : (
            <SmallButton label="Cala" onPress={() => run({ kind: 'meld', cards: sel })} disabled={!selInfo} primary />
          )}
          <SmallButton
            label="Scarta"
            onPress={() => run({ kind: 'discard', card: sel[0] }, () => setStaged([]))}
            disabled={sel.length !== 1}
          />
          {state.mustUse && !state.actedThisTurn && state.hands[0].includes(state.mustUse) && (
            <SmallButton label="Rimetti scarto" onPress={() => run({ kind: 'undoDraw' }, () => setStaged([]))} />
          )}
        </View>
      )}

      <View className="items-center gap-1 pb-1">
        {rows.map((row, r) => (
          <View key={r} className="flex-row" style={{ width: avail, justifyContent: 'center' }}>
            {row.map((c, i) => (
              // le carte pescate arrivano dal mazzo; le altre scorrono quando la mano cambia
              <FlyIn
                key={c}
                from={FROM_DECK_TO_HAND}
                delay={(r * row.length + i) * 35}
                exitTo={handOver ? FROM_DECK_TO_HAND : null}
                exitDelay={(r * row.length + i) * 25}
                style={{ marginLeft: i ? step - cw : 0, marginTop: sel.includes(c) ? 0 : 8 }}
              >
                <FrenchCard
                  card={c}
                  width={cw}
                  selected={sel.includes(c)}
                  marked={state.mustUse === c}
                  onPress={() => toggle(c)}
                />
              </FlyIn>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function SmallButton({
  label,
  onPress,
  disabled,
  primary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <Button
      title={label}
      onPress={onPress}
      disabled={disabled}
      variant={primary ? 'primary' : 'secondary'}
      className="min-h-11 flex-1 px-3"
    />
  );
}
