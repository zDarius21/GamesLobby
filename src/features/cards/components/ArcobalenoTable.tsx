import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { AppText, Button } from '@/ui/components';
import { seatNames } from '../catalog';
import type { CardMove } from '../engine/auto';
import {
  ARCO_COLOR_NAMES,
  ARCO_COLORS,
  ArcoAction,
  ArcoCard,
  ArcoColor,
  ArcoEvent,
  arcoLegalPlays,
  arcoPlayError,
  arcoTop,
  ArcobalenoState,
  canCallLast,
  canCatch,
  CAUGHT_PENALTY,
  isArcoWild,
  sortArcoHand,
} from '../engine/arcobaleno';
import { ARCO_PALETTE, ARCO_RATIO, ArcoCardView } from './ArcoCardView';
import { ArcoEffects, ArcoSpot, Pt } from './ArcoEffects';
import { FlyIn, FROM_DECK_TO_HAND, Vec } from './CardMotion';
import { TurnTimer } from './TurnTimer';

export type MoveHandler = (m: CardMove) => Promise<string | null> | string | null;

const safe = (p: Promise<void>) => p.catch(() => {});

/** Gli avversari in alto, da sinistra a destra come sono seduti (il giro va da te a destra, di fronte, a sinistra). */
// Avversari da sinistra a destra: il giro (antiorario) va da te a destra, poi verso sinistra. Online si arriva a 8
// giocatori: sopra i 4 avversari stanno su due righe da 4.
const opponentsOrder = (n: number) => Array.from({ length: n - 1 }, (_, i) => n - 1 - i);
const SEATS_PER_ROW = 4;

// Carte in mano: larghezza massima, larghezza sotto cui si passa a due righe, larghezza minima prima della terza
// riga, e quanta parte di ogni carta resta scoperta.
const HAND_CARD_MAX = 64;
const HAND_ONE_ROW_MIN = 60;
const HAND_CARD_MIN = 40;
const HAND_VISIBLE = 0.6;

/** Descrizione dell'ultimo evento, per la riga sotto gli scarti. */
function describe(e: ArcoEvent, names: string[]): string {
  const me = e.player === 0;
  const who = names[e.player] ?? '…';
  const tgtMe = e.target === 0;
  const tgt = e.target === undefined ? '' : (names[e.target] ?? '…');
  switch (e.type) {
    case 'call':
      return me ? 'Hai detto «Ultima!»' : `${who} ha detto «Ultima!»`;
    case 'caught':
      return tgtMe
        ? `${who} ti ha beccato: peschi ${e.count} carte`
        : me
          ? `Hai beccato ${tgt}: pesca ${e.count} carte`
          : `${who} ha beccato ${tgt}: pesca ${e.count} carte`;
    case 'skip':
      return tgtMe ? 'Salti il turno' : `${tgt} salta il turno`;
    case 'reverse':
      return me ? 'Hai invertito il giro' : `${who} inverte il giro`;
    case 'drawPenalty': {
      const col = e.color ? ` · colore ${ARCO_COLOR_NAMES[e.color].toLowerCase()}` : '';
      return (tgtMe ? `Peschi ${e.count} carte e salti il turno` : `${tgt} pesca ${e.count} carte e salta il turno`) + col;
    }
    case 'color':
      return me
        ? `Hai scelto il ${ARCO_COLOR_NAMES[e.color!].toLowerCase()}`
        : `${who} sceglie il ${ARCO_COLOR_NAMES[e.color!].toLowerCase()}`;
    case 'draw':
      if (!e.count) return me ? 'Mazzo finito: passi' : `${who}: mazzo finito, passa`;
      return me ? 'Hai pescato una carta' : `${who} pesca una carta`;
    case 'pass':
      return me ? 'Hai passato' : `${who} passa`;
  }
}

/** Fa pulsare il contenuto (tasti da non dimenticare). */
function Pulse({ active, children }: { active: boolean; children: React.ReactNode }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = active
      ? withRepeat(withSequence(withTiming(1.08, { duration: 420 }), withTiming(1, { duration: 420 })), -1)
      : withTiming(1, { duration: 150 });
  }, [active, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Tavolo dell'Arcobaleno. */
export function ArcobalenoTable({
  state,
  onMove,
  names: given,
}: {
  state: ArcobalenoState;
  onMove: MoveHandler;
  /** Nomi dei posti (0 = tu). */
  names?: string[];
}) {
  const { width: screenW } = useWindowDimensions();
  const n = state.numPlayers;
  const names = given ?? seatNames('arcobaleno', n);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingWild, setPendingWild] = useState<ArcoCard | null>(null);
  const [busy, setBusy] = useState(false);

  const playing = state.phase === 'playing';
  const myTurn = playing && state.turn === 0;
  const hand = useMemo(() => sortArcoHand(state.hands[0]), [state.hands]);
  const legal = useMemo(() => new Set(arcoLegalPlays(state, 0)), [state]);
  const top = arcoTop(state);
  const callable = canCallLast(state, 0);
  const catchable = canCatch(state, 0);
  const iCalled = state.called[0] && hand.length === 1;

  useEffect(() => {
    setMessage(null);
    setPendingWild(null);
  }, [state.turn, state.handNo]);

  const run = async (action: ArcoAction) => {
    if (busy) return;
    setBusy(true);
    try {
      const err = await onMove({ kind: 'arco', action });
      setMessage(err);
    } finally {
      setBusy(false);
    }
  };

  const tapCard = (c: ArcoCard) => {
    if (!myTurn) return setMessage('Aspetta il tuo turno');
    const err = arcoPlayError(state, 0, c);
    if (err) return setMessage(err);
    if (isArcoWild(c)) return setPendingWild(c);
    run({ type: 'play', card: c });
  };

  // ---------- Avvisi grandi: «Ultima!» e «Beccato!» ----------
  const [popup, setPopup] = useState<ArcoEvent | null>(null);
  // gli eventi già successi quando si apre il tavolo non si mostrano
  const seen = useRef(state.lastEvent?.no ?? 0);
  useEffect(() => {
    const e = state.lastEvent;
    if (!e || e.no <= seen.current) return;
    seen.current = e.no;
    if (e.type === 'call' || e.type === 'caught') {
      setPopup(e);
      safe(
        e.type === 'caught' && e.target === 0
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
          : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
      );
    }
  }, [state.lastEvent]);
  useEffect(() => {
    if (!popup) return;
    const t = setTimeout(() => setPopup(null), 1800);
    return () => clearTimeout(t);
  }, [popup]);

  // ---------- Dove stanno mazzo, scarti, mano e avversari (per gli effetti delle carte speciali) ----------
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const deckRef = useRef<ComponentRef<typeof View>>(null);
  const discardRef = useRef<ComponentRef<typeof View>>(null);
  const handRef = useRef<ComponentRef<typeof View>>(null);
  const seatRefs = useRef<Record<number, ComponentRef<typeof View> | null>>({});
  const locate = useCallback(
    (spot: ArcoSpot) =>
      new Promise<Pt | null>((resolve) => {
        const node =
          spot === 'deck' ? deckRef.current : spot === 'discard' ? discardRef.current : spot === 'hand' ? handRef.current : seatRefs.current[spot];
        const root = rootRef.current;
        if (!node || !root) return resolve(null);
        node.measureLayout(
          root,
          (x, y, w, h) => resolve({ x: x + w / 2, y: y + h / 2 }),
          () => resolve(null),
        );
      }),
    [],
  );

  // ---------- Misure ----------
  const avail = Math.min(screenW, 520) - 24;
  // La mano sta su una riga finché le carte restano grandi, poi va su due righe (tre se sono tantissime) e solo
  // se non basta le carte si rimpiccioliscono. Di ogni carta si vede almeno il 60% (il valore è in alto a sinistra).
  const fitWidth = (perRow: number) => avail / (1 + (perRow - 1) * HAND_VISIBLE);
  let rowCount = 1;
  while (rowCount < 3 && fitWidth(Math.ceil(hand.length / rowCount)) < (rowCount === 1 ? HAND_ONE_ROW_MIN : HAND_CARD_MIN)) rowCount++;
  const perRow = Math.max(1, Math.ceil(hand.length / rowCount));
  const rows: ArcoCard[][] = [];
  for (let i = 0; i < hand.length; i += perRow) rows.push(hand.slice(i, i + perRow));
  const maxRow = Math.max(1, ...rows.map((r) => r.length));
  const cw = Math.round(Math.max(34, Math.min(HAND_CARD_MAX, fitWidth(maxRow))));
  const step = maxRow > 1 ? Math.min(cw + 4, (avail - cw) / (maxRow - 1)) : 0;
  // la riga davanti copre il fondo di quella dietro, che resta leggibile (valore e simbolo)
  const rowOverlap = rows.length > 1 ? -Math.round(cw * ARCO_RATIO * 0.4) : 0;
  const pileW = Math.min(84, Math.round(screenW * 0.2));

  const others = opponentsOrder(n);
  const compact = others.length > SEATS_PER_ROW;
  // da dove arriva la carta in cima agli scarti
  const fromSeat = (p: number): Vec => {
    if (p === 0) return { x: 0, y: 280 };
    if (p < 0) return { x: -pileW, y: 0 };
    const i = others.indexOf(p);
    if (compact) {
      const col = i % SEATS_PER_ROW;
      return { x: (col - (SEATS_PER_ROW - 1) / 2) * (screenW / SEATS_PER_ROW), y: -250 + Math.floor(i / SEATS_PER_ROW) * 70 };
    }
    return { x: (i - (others.length - 1) / 2) * 120, y: -220 };
  };

  const handOver = !playing;
  let status: string;
  if (message) status = message;
  else if (handOver) status = '';
  else if (!myTurn) status = `Tocca a ${names[state.turn] ?? '…'}…`;
  else if (state.drawn) status = 'Puoi giocare la carta pescata oppure passare';
  else if (legal.size === 0) status = 'Nessuna carta da giocare: pesca';
  else status = `Gioca una carta ${ARCO_COLOR_NAMES[state.color].toLowerCase()} o dello stesso valore, oppure pesca`;

  const pal = ARCO_PALETTE[state.color];
  const exposedName = state.exposed !== null ? names[state.exposed] : '';

  return (
    <View ref={rootRef} className="flex-1">
      {/* ---------- Avversari ---------- */}
      <View className="flex-row flex-wrap items-start justify-around px-1 pt-2" style={compact ? { rowGap: 6 } : undefined}>
        {others.map((p) => {
          const active = state.turn === p && playing;
          const count = state.hands[p].length;
          const shown = Math.min(count, compact ? 5 : 8);
          const mini = compact ? 18 : 22;
          return (
            <View
              key={p}
              ref={(v) => {
                seatRefs.current[p] = v;
              }}
              className="items-center gap-1"
              style={compact ? { width: `${100 / SEATS_PER_ROW}%` } : { minWidth: 80 }}
            >
              <View className="flex-row" style={{ height: mini * ARCO_RATIO }}>
                {Array.from({ length: shown }).map((_, i) => (
                  <View key={i} style={{ marginLeft: i ? -Math.round(mini * 0.68) : 0 }}>
                    <ArcoCardView faceDown width={mini} />
                  </View>
                ))}
              </View>
              <View
                className={`flex-row items-center gap-1 rounded-full py-1 ${compact ? 'px-2' : 'px-3'} ${active ? 'bg-amber-400' : 'bg-black/25'}`}
                style={{ maxWidth: '100%' }}
              >
                <AppText
                  className={`text-xs font-bold ${active ? 'text-black' : 'text-white'}`}
                  numberOfLines={1}
                  style={{ flexShrink: 1 }}
                >
                  {names[p]}
                </AppText>
                <AppText className={`text-xs ${active ? 'text-black' : 'text-white/80'}`}>· {count}</AppText>
              </View>
              {count === 1 && state.called[p] && (
                <View className="rounded-full bg-rose-600 px-2 py-0.5">
                  <Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>ULTIMA!</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* ---------- Centro: mazzo, scarti, colore e giro ---------- */}
      <View className="flex-1 items-center justify-center gap-2">
        <View className="flex-row items-center justify-center gap-5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Pesca dal mazzo (${state.stock.length} carte)`}
            accessibilityState={{ disabled: !myTurn || !!state.drawn }}
            onPress={() => (myTurn && !state.drawn ? run({ type: 'draw' }) : undefined)}
            className="items-center gap-1 active:opacity-70"
          >
            <View ref={deckRef}>
              {state.stock.length > 1 && (
                <View style={{ position: 'absolute', left: 3, top: 3 }}>
                  <ArcoCardView faceDown width={pileW} />
                </View>
              )}
              {state.stock.length > 0 ? (
                <ArcoCardView faceDown width={pileW} playable={myTurn && !state.drawn && legal.size === 0} />
              ) : (
                <View style={{ width: pileW, height: pileW * ARCO_RATIO, borderRadius: 8, borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)', borderStyle: 'dashed' }} />
              )}
            </View>
            <AppText className="text-[11px] font-semibold text-white">Mazzo {state.stock.length}</AppText>
          </Pressable>

          <View className="items-center gap-1">
            {/* alone del colore da seguire: importante dopo un jolly */}
            <View ref={discardRef} style={{ padding: 5, borderRadius: 14, backgroundColor: pal.fill }}>
              <View>
                {state.discard.length > 1 && (
                  <View style={{ position: 'absolute', transform: [{ rotate: '-9deg' }] }}>
                    <ArcoCardView card={state.discard[state.discard.length - 2]} width={pileW} />
                  </View>
                )}
                <FlyIn key={top} from={fromSeat(state.lastPlayer)}>
                  <ArcoCardView card={top} width={pileW} />
                </FlyIn>
              </View>
            </View>
            <AppText className="text-[11px] font-semibold text-white">Scarti</AppText>
          </View>

          <View className="items-center gap-2">
            <View
              accessibilityLabel={`Colore da seguire: ${ARCO_COLOR_NAMES[state.color]}`}
              className="items-center justify-center rounded-full"
              style={{ width: 46, height: 46, backgroundColor: pal.fill, borderWidth: 3, borderColor: '#fff' }}
            />
            <AppText className="text-[11px] font-semibold text-white">{ARCO_COLOR_NAMES[state.color]}</AppText>
            {/* senso del giro: cambia con la carta Inverti */}
            <View accessible accessibilityLabel={state.direction === 1 ? 'Giro antiorario' : 'Giro orario'} className="items-center gap-0.5">
              <View className="items-center justify-center rounded-full bg-black/25" style={{ width: 36, height: 36 }}>
                <MaterialCommunityIcons name={state.direction === 1 ? 'rotate-left' : 'rotate-right'} size={22} color="#fff" />
              </View>
              <AppText className="text-[10px] font-semibold text-white/80">{state.direction === 1 ? 'Antiorario' : 'Orario'}</AppText>
            </View>
          </View>
        </View>

        {state.lastEvent && playing && (
          <AppText className="px-3 text-center text-xs font-semibold text-white/90" numberOfLines={2}>
            {describe(state.lastEvent, names)}
          </AppText>
        )}

        {/* qualcuno è rimasto con una carta senza dirlo: si può segnalare */}
        {catchable && (
          <Pulse active>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Beccato! ${exposedName} non ha detto Ultima`}
              onPress={() => run({ type: 'catch' })}
              className="flex-row items-center gap-2 rounded-full bg-rose-600 px-5 py-2.5 active:opacity-80"
            >
              <MaterialCommunityIcons name="hand-pointing-right" size={20} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 15, fontWeight: '900' }}>BECCATO! {exposedName}</Text>
            </Pressable>
          </Pulse>
        )}
      </View>

      {/* ---------- Stato e tasti ---------- */}
      <TurnTimer
        turnKey={myTurn ? `${state.handNo}-${state.eventNo}` : null}
        onExpire={() => run(state.drawn ? { type: 'pass' } : { type: 'draw' })}
      />
      <AppText className="py-1 text-center text-sm font-semibold text-white/90" numberOfLines={2}>
        {status}
      </AppText>

      {playing && (
        <View className="mb-2 flex-row items-center gap-2">
          <Pulse active={callable && state.exposed === 0}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ultima! Dichiara che stai per restare con una carta"
              accessibilityState={{ disabled: !callable }}
              disabled={!callable || busy}
              onPress={() => run({ type: 'call' })}
              className="min-h-11 flex-row items-center justify-center gap-1.5 rounded-2xl px-4 active:opacity-80"
              style={{
                backgroundColor: iCalled ? '#16a34a' : callable ? '#e11d48' : 'rgba(0,0,0,0.3)',
                borderWidth: 2,
                borderColor: callable ? '#fde047' : 'transparent',
              }}
            >
              <MaterialCommunityIcons name={iCalled ? 'check-bold' : 'bullhorn'} size={18} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 15, fontWeight: '900', opacity: callable || iCalled ? 1 : 0.55 }}>ULTIMA!</Text>
            </Pressable>
          </Pulse>
          {myTurn && !state.drawn && (
            <Button title="Pesca" icon="add-circle-outline" onPress={() => run({ type: 'draw' })} disabled={busy} className="min-h-11 flex-1 px-3" />
          )}
          {myTurn && state.drawn && (
            <Button title="Passa" icon="play-skip-forward" variant="secondary" onPress={() => run({ type: 'pass' })} disabled={busy} className="min-h-11 flex-1 px-3" />
          )}
          {!myTurn && <View className="flex-1" />}
        </View>
      )}

      {/* ---------- La tua mano ---------- */}
      <View ref={handRef} className="items-center pb-1">
        {rows.map((row, r) => (
          <View key={r} className="flex-row" style={{ width: avail, justifyContent: 'center', marginTop: r ? rowOverlap : 0 }}>
            {row.map((c, i) => {
              const ok = myTurn && legal.has(c);
              return (
                <FlyIn
                  key={c}
                  from={FROM_DECK_TO_HAND}
                  delay={Math.min(i, 8) * 30}
                  exitTo={handOver ? FROM_DECK_TO_HAND : null}
                  style={{ marginLeft: i ? step - cw : 0, marginTop: ok ? 0 : 10 }}
                >
                  <ArcoCardView card={c} width={cw} playable={ok} dimmed={myTurn && !ok} onPress={() => tapCard(c)} />
                </FlyIn>
              );
            })}
          </View>
        ))}
      </View>

      {/* ---------- Effetti delle carte speciali ---------- */}
      <ArcoEffects event={state.lastEvent} direction={state.direction} locate={locate} />

      {/* ---------- Scelta del colore per il jolly ---------- */}
      <Modal visible={!!pendingWild} transparent animationType="fade" onRequestClose={() => setPendingWild(null)}>
        <View className="flex-1 items-center justify-center bg-black/60 px-6">
          <View className="w-full max-w-sm items-center gap-4 rounded-3xl bg-white p-5 dark:bg-neutral-900">
            <AppText variant="heading">Scegli il colore</AppText>
            {pendingWild && <ArcoCardView card={pendingWild} width={60} />}
            <View className="w-full flex-row flex-wrap justify-center gap-3">
              {ARCO_COLORS.map((col: ArcoColor) => {
                const count = hand.filter((c) => c !== pendingWild && c.charAt(0) === col).length;
                return (
                  <Pressable
                    key={col}
                    accessibilityRole="button"
                    accessibilityLabel={`${ARCO_COLOR_NAMES[col]} (${count} carte in mano)`}
                    onPress={() => {
                      const card = pendingWild!;
                      setPendingWild(null);
                      run({ type: 'play', card, color: col });
                    }}
                    className="items-center justify-center gap-1 rounded-2xl active:opacity-80"
                    style={{ width: '46%', height: 84, backgroundColor: ARCO_PALETTE[col].fill }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{ARCO_COLOR_NAMES[col]}</Text>
                    <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>
                      {count} {count === 1 ? 'carta' : 'carte'} in mano
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Button title="Annulla" variant="ghost" onPress={() => setPendingWild(null)} className="self-stretch" />
          </View>
        </View>
      </Modal>

      {/* ---------- Avviso grande ---------- */}
      {popup && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '30%', alignItems: 'center', zIndex: 50 }}>
          {/* L'animazione sta sul contenitore: sullo stesso View sovrascriverebbe la rotazione (e Reanimated avvisa). */}
          <Animated.View entering={ZoomIn.springify().damping(12)} exiting={FadeOut.duration(250)}>
            <View
              accessibilityLiveRegion="assertive"
              style={{
                alignItems: 'center',
                gap: 4,
                borderRadius: 28,
                paddingHorizontal: 28,
                paddingVertical: 16,
                backgroundColor: popup.type === 'call' ? '#e11d48' : '#111827',
                borderWidth: 4,
                borderColor: '#fde047',
                transform: [{ rotate: '-4deg' }],
              }}
            >
              <Text style={{ color: '#fff', fontSize: 40, fontWeight: '900', letterSpacing: 1 }}>
                {popup.type === 'call' ? 'ULTIMA!' : 'BECCATO!'}
              </Text>
              <Text style={{ color: '#fde68a', fontSize: 15, fontWeight: '700', textAlign: 'center' }}>
                {popup.type === 'call'
                  ? popup.player === 0
                    ? 'Ti resta una sola carta'
                    : `${names[popup.player]} ha una sola carta`
                  : popup.target === 0
                    ? `Non hai detto «Ultima!»: peschi ${popup.count ?? CAUGHT_PENALTY} carte`
                    : `${names[popup.target!]} pesca ${popup.count ?? CAUGHT_PENALTY} carte`}
              </Text>
            </View>
          </Animated.View>
        </View>
      )}
    </View>
  );
}
