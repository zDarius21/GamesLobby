import Ionicons from '@expo/vector-icons/Ionicons';
import { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, PanResponder, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';
import { AppText, Button } from '@/ui/components';
import { FCard, sortFrench } from '../engine/french';
import type { CardMove } from '../engine/auto';
import { applyOrder, moveCard, nearestSlot } from '../engine/handOrder';
import { analyzeMeld, Meld, OPEN_POINTS, Scala40State, splitMelds } from '../engine/scala40';
import { FlyIn, FROM_DECK_TO_HAND, seatVector, Vec } from './CardMotion';
import { FrenchCard } from './FrenchCard';
import { CARD_RATIO, PlayingCard } from './PlayingCard';

/** Le combinazioni in tavola escono verso il mazzo, in basso. */
const MELD_OUT = { x: 0, y: 160 };
/** Larghezza delle carte di mazzo e scarti. */
const PILE_W = 52;
/** Distanza tra le file della mano e rialzo delle carte non selezionate. */
const ROW_GAP = 4;
const RAISE = 8;
/** Di quanto si deve muovere il dito sopra una carta perché parta il trascinamento (sotto è un tocco). */
const DRAG_START = 6;

type Box = { x: number; y: number; w: number; h: number };
const center = (b: Box): Vec => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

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
  const { width: screenW } = useWindowDimensions();
  const f = useAnimFactor();
  const [selected, setSelected] = useState<FCard[]>([]);
  const [staged, setStaged] = useState<FCard[][]>([]);
  const [bySuit, setBySuit] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  // Ordine della mano: finché il giocatore non sposta una carta è ordinata da sola (per seme o per valore);
  // dopo, le carte pescate vanno in fondo e l'ordine resta quello scelto finché non si tocca "Ordina".
  const [order, setOrder] = useState<FCard[] | null>(null);

  const myTurn = state.turn === 0 && (state.phase === 'draw' || state.phase === 'play');
  const canPlay = myTurn && state.phase === 'play';
  const opened = state.opened[0];

  // A ogni cambio di turno si azzera la selezione.
  useEffect(() => {
    setSelected([]);
    setStaged([]);
    setMessage(null);
  }, [state.turn, state.handNo]);
  // Nuova smazzata: la mano torna ordinata da sola.
  useEffect(() => setOrder(null), [state.handNo]);

  const stagedCards = staged.flat();
  const hand = useMemo(() => {
    const cards = state.hands[0].filter((c) => !stagedCards.includes(c));
    return order ? applyOrder(order, cards) : sortFrench(cards, bySuit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.hands, bySuit, staged, order]);
  // Le carte selezionate devono essere ancora in mano.
  const sel = selected.filter((c) => hand.includes(c));

  // ---------- Geometria della mano (serve per trascinare e per far volare le carte dal punto giusto) ----------
  const avail = Math.min(screenW, 520) - 32;
  const half = Math.ceil(hand.length / 2);
  const rowLens = hand.length > 8 ? [half, hand.length - half] : [hand.length];
  const maxRow = Math.max(1, ...rowLens);
  // carte un po' sovrapposte (l'angolo con valore e seme resta scoperto) per farle più grandi
  const cw = Math.round(Math.max(44, Math.min(60, avail / (maxRow * 0.78 + 0.22))));
  const ch = Math.round(cw * CARD_RATIO);
  const step = maxRow > 1 ? Math.min(cw + 4, (avail - cw) / (maxRow - 1)) : 0;
  /** Angolo in alto a sinistra del posto `k` della mano, nel riquadro della mano. */
  const slotAt = (k: number, n = hand.length): Vec => {
    const lens = n > 8 ? [Math.ceil(n / 2), n - Math.ceil(n / 2)] : [n];
    const r = k < lens[0] ? 0 : 1;
    const i = r ? k - lens[0] : k;
    const rowW = cw + (lens[r] - 1) * step;
    return { x: (avail - rowW) / 2 + i * step, y: r * (ch + RAISE + ROW_GAP) + RAISE };
  };

  // ---------- Posizioni sullo schermo di mano, mazzo, scarti e avversario ----------
  const boxes = useRef<Record<'hand' | 'stock' | 'discard' | 'opp', Box | null>>({
    hand: null,
    stock: null,
    discard: null,
    opp: null,
  });
  const refs = {
    hand: useRef<ComponentRef<typeof View>>(null),
    stock: useRef<ComponentRef<typeof View>>(null),
    discard: useRef<ComponentRef<typeof View>>(null),
    opp: useRef<ComponentRef<typeof View>>(null),
  };
  const measure = (k: keyof typeof refs) =>
    refs[k].current?.measureInWindow((x, y, w, h) => {
      if (w || h) boxes.current[k] = { x, y, w, h };
    });
  const measureAll = () => (Object.keys(refs) as (keyof typeof refs)[]).forEach(measure);
  // la disposizione può cambiare (es. compaiono i pulsanti): si rimisura dopo ogni mossa
  useEffect(measureAll, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Spostamento (dal posto finale) da cui una carta della mano parte per arrivare al posto `k`. */
  const fromPile = (pile: 'stock' | 'discard', k: number): Vec => {
    const hb = boxes.current.hand;
    const pb = boxes.current[pile];
    if (!hb || !pb) return FROM_DECK_TO_HAND;
    const s = slotAt(k);
    const pc = center(pb);
    return { x: pc.x - (hb.x + s.x + cw / 2), y: pc.y - (hb.y + s.y + ch / 2) };
  };

  // Carte arrivate in mano dall'ultima mossa: volano dal mazzo (o dagli scarti), una dopo l'altra se è la distribuzione.
  const prevHand = useRef<Set<FCard>>(new Set());
  const fresh = state.hands[0].filter((c) => !prevHand.current.has(c));
  useEffect(() => {
    prevHand.current = new Set(state.hands[0]);
  }, [state.hands]);
  const dealing = fresh.length > 2;

  // Da dove arriva la carta in cima agli scarti: dal posto della mano da cui l'ho scartata, dall'avversario o dal mazzo.
  // (basta ricordare l'ultima: chi prende il mio scarto deve usarlo, quindi non può ributtarlo subito)
  const discardedFrom = useRef<{ card: FCard; at: Vec } | null>(null);
  const rememberSlot = (c: FCard) => {
    const hb = boxes.current.hand;
    const k = hand.indexOf(c);
    if (!hb || k < 0) return;
    const s = slotAt(k);
    discardedFrom.current = { card: c, at: { x: hb.x + s.x + cw / 2, y: hb.y + s.y + ch / 2 } };
  };
  const top = state.discard[state.discard.length - 1];
  const topFrom = ((): { from: Vec; scale: number } => {
    const db = boxes.current.discard;
    const fallback = seatVector(state.phase === 'draw' ? (state.turn + 1) % 2 : state.turn, 2);
    if (!db || !top) return { from: fallback, scale: 0.7 };
    const dc = center(db);
    const mine = discardedFrom.current?.card === top ? discardedFrom.current.at : null;
    if (mine) return { from: { x: mine.x - dc.x, y: mine.y - dc.y }, scale: cw / PILE_W };
    const src = state.discard.length === 1 ? boxes.current.stock : boxes.current.opp;
    if (!src) return { from: fallback, scale: 0.7 };
    const sc = center(src);
    return { from: { x: sc.x - dc.x, y: sc.y - dc.y }, scale: state.discard.length === 1 ? 1 : 0.4 };
  })();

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
  // le carte selezionate possono formare anche più combinazioni insieme (es. due tris)
  const selGroups = useMemo(() => (sel.length >= 3 ? splitMelds(sel) : null), [sel.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const selValue = selGroups?.reduce((a, m) => a + m.value, 0) ?? 0;

  const prepare = () => {
    if (!selGroups) return setMessage('Le carte selezionate non formano combinazioni valide');
    setStaged((st) => [...st, ...selGroups.map((m) => m.cards)]);
    setSelected([]);
    setMessage(null);
  };
  const open = () => {
    const groups = [...staged, ...(selGroups ?? []).map((m) => m.cards)];
    run({ kind: 'open', groups }, () => setStaged([]));
  };
  const lay = () => {
    if (!selGroups) return;
    run(selGroups.length === 1 ? { kind: 'meld', cards: sel } : { kind: 'melds', groups: selGroups.map((m) => m.cards) });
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
  const discard = () => {
    rememberSlot(sel[0]);
    run({ kind: 'discard', card: sel[0] }, () => setStaged([]));
  };
  const undoDraw = () => {
    if (state.mustUse) rememberSlot(state.mustUse);
    run({ kind: 'undoDraw' }, () => setStaged([]));
  };
  const sortHand = () => {
    // la prima volta (o dopo aver spostato le carte) si riordina com'era; poi si alterna seme / valore
    if (order) setOrder(null);
    else setBySuit((v) => !v);
  };

  // ---------- Trascinamento delle carte in mano ----------
  const [dragging, setDragging] = useState<FCard | null>(null);
  const fx = useSharedValue(0);
  const fy = useSharedValue(0);
  const lift = useSharedValue(1);
  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: fx.value }, { translateY: fy.value }, { scale: lift.value }],
  }));
  // la PanResponder è creata una volta sola: legge i valori aggiornati da qui
  const live = useRef({ hand, sel, slotAt, cw, ch, f, locked: false });
  live.current = { ...live.current, hand, sel, slotAt, cw, ch, f };
  const drag = useRef<{ card: FCard; origin: Vec } | null>(null);
  /** Punto (sullo schermo) dove il dito ha toccato: `x0`/`y0` della PanResponder valgono 0 finché non parte il trascinamento. */
  const touchStart = useRef<Vec | null>(null);
  const canDrag = !(state.phase === 'handOver' || state.phase === 'gameOver');
  const canDragRef = useRef(canDrag);
  canDragRef.current = canDrag;

  const pan = useMemo(() => {
    /** Carta sotto il punto `p` (nel riquadro della mano): quella più a destra, che sta sopra le altre. */
    const hit = (p: Vec): number => {
      const { hand: h, sel: s, slotAt: at, cw: w, ch: hh } = live.current;
      for (let k = h.length - 1; k >= 0; k--) {
        const q = at(k);
        const y = s.includes(h[k]) ? q.y - RAISE : q.y;
        if (p.x >= q.x && p.x <= q.x + w && p.y >= y && p.y <= y + hh) return k;
      }
      return -1;
    };
    const local = (pageX: number, pageY: number): Vec | null => {
      const hb = boxes.current.hand;
      return hb ? { x: pageX - hb.x, y: pageY - hb.y } : null;
    };
    /** Spostamento del dito dal punto in cui ha toccato. */
    const moved = (e: GestureResponderEvent): Vec => {
      const s = touchStart.current;
      return s ? { x: e.nativeEvent.pageX - s.x, y: e.nativeEvent.pageY - s.y } : { x: 0, y: 0 };
    };
    return PanResponder.create({
      // non prende il tocco (le carte restano toccabili): si segna solo dove è iniziato
      onStartShouldSetPanResponderCapture: (e) => {
        touchStart.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        // la mano può essersi spostata (es. sono comparsi dei pulsanti): si rimisura prima che il dito si muova
        measure('hand');
        return false;
      },
      onMoveShouldSetPanResponderCapture: (e) => {
        const s = touchStart.current;
        if (!s || !canDragRef.current || live.current.locked) return false;
        const m = moved(e);
        if (Math.hypot(m.x, m.y) < DRAG_START) return false;
        const p = local(s.x, s.y);
        return !!p && hit(p) >= 0;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const s = touchStart.current;
        const p = s ? local(s.x, s.y) : null;
        const k = p ? hit(p) : -1;
        if (!p || k < 0) return;
        const { hand: h, sel: sl, slotAt: at } = live.current;
        const q = at(k);
        const card = h[k];
        const origin = { x: q.x, y: sl.includes(card) ? q.y - RAISE : q.y };
        drag.current = { card, origin };
        const m = moved(e);
        fx.value = origin.x + m.x;
        fy.value = origin.y + m.y;
        lift.value = withTiming(1.12, { duration: 120 });
        live.current.locked = true;
        setDragging(card);
      },
      onPanResponderMove: (e) => {
        const d = drag.current;
        if (!d) return;
        const m = moved(e);
        const x = d.origin.x + m.x;
        const y = d.origin.y + m.y;
        fx.value = x;
        fy.value = y;
        // la carta trascinata prende il posto più vicino: le altre scorrono per farle spazio
        const { hand: h, slotAt: at, cw: w, ch: hh } = live.current;
        const slots = h.map((_, k) => {
          const q = at(k);
          return { x: q.x + w / 2, y: q.y + hh / 2 };
        });
        const target = nearestSlot(slots, { x: x + w / 2, y: y + hh / 2 });
        if (h[target] !== d.card) setOrder(moveCard(h, d.card, target));
      },
      onPanResponderRelease: () => finish(),
      onPanResponderTerminate: () => finish(),
    });

    function finish() {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      // la carta si posa nel suo nuovo posto, poi torna quella vera della mano
      const { hand: h, sel: s, slotAt: at, f: k } = live.current;
      const q = at(Math.max(0, h.indexOf(d.card)));
      const t = { duration: 170 * k, easing: Easing.out(Easing.cubic) };
      fx.value = withTiming(q.x, t);
      fy.value = withTiming(s.includes(d.card) ? q.y - RAISE : q.y, t);
      lift.value = withTiming(1, t);
      setTimeout(() => {
        setDragging(null);
        live.current.locked = false;
      }, 180 * k);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let status: string;
  if (message) status = message;
  else if (!myTurn) status = `Tocca a ${names[state.turn] ?? 'Computer'}…`;
  else if (state.phase === 'draw') status = 'Pesca dal mazzo o prendi lo scarto · trascina le carte per riordinarle';
  else if (selGroups && selGroups.length > 1) status = `Selezione: ${selGroups.length} combinazioni · ${selValue} punti`;
  else if (state.mustUse && state.hands[0].includes(state.mustUse)) status = 'Usa la carta presa dagli scarti';
  else if (!opened) status = `Per aprire servono ${OPEN_POINTS} punti (anche con più combinazioni) · poi scarta una carta`;
  else status = 'Cala, attacca (carta + tocca combinazione) e scarta';

  // le carte rimaste in mano escono verso il mazzo solo quando si passa alla smazzata successiva
  const handOver = state.phase === 'handOver' || state.phase === 'gameOver';
  let index = 0;
  const rows = rowLens.map((len) => {
    const row = hand.slice(index, index + len);
    index += len;
    return row;
  });

  return (
    <View className="flex-1">
      <View className="flex-1">
        <View className="flex-row items-center justify-between pl-3 pt-1">
          <View className={`rounded-full px-3 py-1 ${!myTurn && state.phase !== 'handOver' ? 'bg-amber-400' : 'bg-black/25'}`}>
            <AppText className={`text-xs font-bold ${!myTurn ? 'text-black' : 'text-white'}`}>
              {names[1]} · {state.hands[1].length} carte · {state.opened[1] ? 'aperto' : 'non aperto'}
            </AppText>
          </View>
          <View ref={refs.opp} onLayout={() => measure('opp')} className="flex-row">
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
            <View ref={refs.stock} onLayout={() => measure('stock')}>
              <PlayingCard faceDown plainBack width={PILE_W} />
            </View>
            <AppText className="text-[11px] font-semibold text-white">Mazzo {state.stock.length}</AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Prendi lo scarto"
            onPress={() => draw('discard')}
            className="items-center gap-1 active:opacity-70"
          >
            <View ref={refs.discard} onLayout={() => measure('discard')}>
              {top ? (
                // lo scarto arriva dal punto da cui è stato buttato
                <FlyIn key={top} from={topFrom.from} fromScale={topFrom.scale} spin={false} duration={340}>
                  <FrenchCard card={top} width={PILE_W} />
                </FlyIn>
              ) : (
                <View style={{ width: PILE_W, height: Math.round(PILE_W * CARD_RATIO) }} />
              )}
            </View>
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
          accessibilityLabel={order ? 'Riordina le carte' : bySuit ? 'Ordina per valore' : 'Ordina per seme'}
          onPress={sortHand}
          hitSlop={8}
          className="flex-row items-center gap-1 rounded-full bg-black/25 px-3 py-1.5"
        >
          <Ionicons name="swap-vertical" size={14} color="#fff" />
          <AppText className="text-xs font-semibold text-white">{order ? 'Riordina' : bySuit ? 'Seme' : 'Valore'}</AppText>
        </Pressable>
      </View>

      {canPlay && (
        <View className="mb-2 flex-row flex-wrap gap-2">
          {!opened ? (
            <>
              <SmallButton label="Prepara" onPress={prepare} disabled={!selGroups} />
              <SmallButton
                label={`Apri ${stagedValue + selValue}/${OPEN_POINTS}`}
                onPress={open}
                disabled={stagedValue + selValue < OPEN_POINTS || (sel.length > 0 && !selGroups)}
                primary
              />
            </>
          ) : (
            <SmallButton label="Cala" onPress={lay} disabled={!selGroups} primary />
          )}
          <SmallButton label="Scarta" onPress={discard} disabled={sel.length !== 1} />
          {state.mustUse && !state.actedThisTurn && state.hands[0].includes(state.mustUse) && (
            <SmallButton label="Rimetti scarto" onPress={undoDraw} />
          )}
        </View>
      )}

      <View
        ref={refs.hand}
        onLayout={() => measure('hand')}
        {...pan.panHandlers}
        className="mb-1 self-center"
        style={{ width: avail, gap: ROW_GAP }}
      >
        {rows.map((row, r) => (
          <View key={r} className="flex-row" style={{ width: avail, justifyContent: 'center' }}>
            {row.map((c, i) => {
              const k = (r ? rowLens[0] : 0) + i;
              const isFresh = fresh.includes(c);
              const fromDiscard = c === state.mustUse && !dealing;
              return (
                // le carte pescate arrivano dal mazzo (o dagli scarti); le altre scorrono quando la mano cambia
                <FlyIn
                  key={c}
                  from={isFresh ? fromPile(fromDiscard ? 'discard' : 'stock', k) : { x: 0, y: -30 }}
                  fromScale={isFresh ? PILE_W / cw : 0.9}
                  spin={dealing}
                  duration={isFresh ? 380 : 220}
                  delay={dealing ? fresh.indexOf(c) * 60 : 0}
                  exitTo={handOver ? FROM_DECK_TO_HAND : null}
                  exitDelay={k * 25}
                  style={{
                    marginLeft: i ? step - cw : 0,
                    marginTop: sel.includes(c) ? 0 : RAISE,
                    opacity: dragging === c ? 0 : 1,
                  }}
                >
                  <FrenchCard
                    card={c}
                    width={cw}
                    selected={sel.includes(c)}
                    marked={state.mustUse === c}
                    onPress={() => toggle(c)}
                  />
                </FlyIn>
              );
            })}
          </View>
        ))}
        {dragging && (
          <Animated.View
            pointerEvents="none"
            style={[{ position: 'absolute', left: 0, top: 0, zIndex: 10, elevation: 10 }, floatStyle]}
          >
            <FrenchCard card={dragging} width={cw} selected={sel.includes(dragging)} marked={state.mustUse === dragging} />
          </Animated.View>
        )}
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
