import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { seatNames } from '../catalog';
import { Card, CardGameId, cardName, rankOf, sortHand, suitOf } from '../engine/deck';
import { Accuso, ACCUSO_POINTS, captureOptions, ScopaMove, ScopaState, scopaTeam } from '../engine/scopa';
import {
  canSwapSeven,
  hasTrump,
  legalMoves,
  Play,
  sevenOfTrump,
  strength,
  TresetteAccuso,
  TrickState,
  trickWinner,
} from '../engine/trick';
import { FlyIn, FROM_DECK_TO_HAND, FROM_DECK_TO_TOP, seatVector, tiltFor, useCaptureGhost } from './CardMotion';
import { ITALIAN_RATIO, PlayingCard, SuitIcon } from './PlayingCard';

// ---------- Elementi comuni ----------

/** Area di gioco: il tappeto verde è lo sfondo dell'intero schermo (TableShell). */
function Felt({ children }: { children: React.ReactNode }) {
  return <View className="w-full flex-1">{children}</View>;
}

function SeatLabel({
  name,
  cards,
  active,
  extra,
  compact,
}: {
  name: string;
  cards: number;
  active: boolean;
  extra?: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <View className={`items-center rounded-2xl px-2.5 py-1 ${active ? 'bg-amber-400' : 'bg-black/25'}`}>
        <AppText className={`text-xs font-bold ${active ? 'text-black' : 'text-white'}`}>{name}</AppText>
        <AppText className={`text-[11px] ${active ? 'text-black' : 'text-white/80'}`}>{cards} carte</AppText>
      </View>
    );
  }
  return (
    <View
      className={`flex-row items-center gap-1.5 rounded-full px-3 py-1 ${active ? 'bg-amber-400' : 'bg-black/25'}`}
    >
      <AppText className={`text-xs font-bold ${active ? 'text-black' : 'text-white'}`}>{name}</AppText>
      <AppText className={`text-xs ${active ? 'text-black' : 'text-white/80'}`}>
        {cards} {cards === 1 ? 'carta' : 'carte'}
        {extra ? ` · ${extra}` : ''}
      </AppText>
    </View>
  );
}

/** Mano coperta di un avversario (carte sovrapposte). */
function BackFan({ count, width = 30 }: { count: number; width?: number }) {
  if (count === 0) return <View style={{ height: width * ITALIAN_RATIO }} />;
  return (
    <View className="flex-row">
      {Array.from({ length: count }).map((_, i) => (
        // le carte pescate dall'avversario arrivano dal mazzo, una dopo l'altra
        <FlyIn key={i} from={FROM_DECK_TO_TOP} delay={(i % 3) * 90} spin={false} style={{ marginLeft: i ? -width * 0.6 : 0 }}>
          <PlayingCard faceDown width={width} />
        </FlyIn>
      ))}
    </View>
  );
}

/**
 * Tasto in alto a sinistra sul tavolo per rivedere l'ultima presa: apre una finestra con le carte
 * (evidenziata quella di chi ha preso / la carta giocata). Si chiude toccando ovunque.
 */
function LastCaptureButton({
  title,
  items,
  footer,
}: {
  title: string;
  items: { card: Card; label: string; highlighted?: boolean }[];
  footer?: string;
}) {
  const [open, setOpen] = useState(false);
  const cardW = items.length > 5 ? 46 : 58;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Vedi l'ultima presa"
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={{ position: 'absolute', left: 0, top: 4, zIndex: 10 }}
        className="flex-row items-center gap-1.5 rounded-full bg-black/30 px-3 py-1.5 active:opacity-70"
      >
        <Ionicons name="eye-outline" size={16} color="#fff" />
        <AppText className="text-xs font-semibold text-white">Ultima presa</AppText>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}
        >
          <View
            className="items-center gap-3 rounded-3xl px-5 py-4"
            style={{ backgroundColor: '#065f46', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', maxWidth: 520 }}
          >
            <AppText className="text-center text-base font-bold text-white">{title}</AppText>
            <View className="flex-row flex-wrap justify-center gap-3">
              {items.map((it) => (
                <View key={it.card} className="items-center gap-1">
                  <PlayingCard card={it.card} width={cardW} highlighted={it.highlighted} />
                  <AppText className="text-xs font-semibold text-white/85" numberOfLines={1}>
                    {it.label}
                  </AppText>
                </View>
              ))}
            </View>
            {footer && <AppText className="text-sm font-extrabold text-amber-300">{footer}</AppText>}
            <AppText className="text-[11px] text-white/60">Tocca per chiudere</AppText>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

/** Tresette in due: le carte appena pescate, mostrate a tutti per qualche istante. */
function DrawsBanner({ names, draws }: { names: string[]; draws: Play[] }) {
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-4 rounded-3xl bg-black/40 px-5 py-2.5">
      {draws.map((d) => (
        <View key={d.card} className="flex-row items-center gap-2">
          <AppText className="text-base font-bold text-white">{d.player === 0 ? 'Peschi' : `${names[d.player]} pesca`}</AppText>
          <PlayingCard card={d.card} width={36} />
        </View>
      ))}
    </View>
  );
}

/** La mano del giocatore: carte sovrapposte se non ci stanno. */
function MyHand({
  cards,
  playable,
  onPlay,
  selected,
}: {
  cards: Card[];
  playable: (c: Card) => boolean;
  onPlay: (c: Card) => void;
  selected?: Card | null;
}) {
  const { width: screenW } = useWindowDimensions();
  const avail = Math.min(screenW, 520) - 32;
  const n = cards.length;
  const w = n <= 3 ? 78 : Math.min(70, Math.max(56, avail / 5));
  const step = n > 1 ? Math.min(w + 8, (avail - w) / (n - 1)) : 0;
  return (
    <View className="flex-row items-end justify-center pb-1" style={{ width: avail, height: Math.round(w * ITALIAN_RATIO) + 22 }}>
      {cards.map((c, i) => {
        const ok = playable(c);
        return (
          // le carte nuove arrivano dal mazzo (distribuzione e pesca); le altre scorrono per fare spazio
          <FlyIn
            key={c}
            from={FROM_DECK_TO_HAND}
            delay={i * 70}
            style={{ marginLeft: i ? step - w : 0, marginBottom: selected === c ? 16 : 0 }}
          >
            <PlayingCard card={c} width={w} disabled={!ok} dimmed={!ok} highlighted={selected === c} onPress={() => onPlay(c)} />
          </FlyIn>
        );
      })}
    </View>
  );
}

function StatusLine({ text }: { text: string }) {
  return <AppText className="py-2 text-center text-sm font-semibold text-white/90">{text}</AppText>;
}

// ---------- Giochi a prese ----------

export function TrickTable({
  game,
  state,
  onPlay,
  onSwap,
  names = seatNames(game, state.numPlayers),
}: {
  game: CardGameId;
  state: TrickState;
  onPlay: (c: Card) => void;
  /** 151: scambia il 7 di briscola con la briscola scoperta. */
  onSwap?: () => void;
  names?: string[];
}) {
  const myTurn = state.phase === 'playing' && state.turn === 0;
  const legal = myTurn ? legalMoves(state, 0) : [];
  const hand = sortHand(state.hands[0], (c) => strength(state.game, c));
  const winner = state.phase === 'trickDone' ? trickWinner(state, state.trick) : null;
  const active = (p: number) => state.phase === 'playing' && state.turn === p;
  const takenCount = (p: number) => state.captured[p].length;

  let status = '';
  if (winner !== null) status = winner === 0 ? 'Prendi tu' : `Prende ${names[winner]}`;
  else if (myTurn) {
    // 151 a mazzo finito: si risponde al seme, altrimenti si gioca briscola
    const obliged = state.trick.length > 0 && (!hasTrump(state.game) || (state.game === 'centocinquantuno' && state.stock.length === 0));
    status = !obliged
      ? 'Tocca a te'
      : hasTrump(state.game)
        ? 'Tocca a te: rispondi al seme, se non puoi gioca briscola'
        : 'Tocca a te: rispondi al seme se puoi';
  }
  else if (state.phase === 'playing') status = `Tocca a ${names[state.turn]}…`;

  // Tresette in due: le carte appena pescate restano visibili per 4 secondi.
  const drawsKey = (state.lastDraws ?? []).length > 0 ? `${state.handNo}-${state.stock.length}` : null;
  const [visibleDraws, setVisibleDraws] = useState<string | null>(null);
  useEffect(() => {
    if (!drawsKey) return;
    setVisibleDraws(drawsKey);
    const t = setTimeout(() => setVisibleDraws((k) => (k === drawsKey ? null : k)), 4000);
    return () => clearTimeout(t);
  }, [drawsKey]);
  const showDraws = drawsKey !== null && visibleDraws === drawsKey;

  // Le carte della presa appena chiusa volano verso chi l'ha vinta.
  const tricksDone = state.captured.reduce((a, c) => a + c.length, 0);
  const trickGhost = useCaptureGhost(
    `${state.handNo}-${tricksDone}`,
    state.lastTrick && state.lastTrickWinner !== null && tricksDone > 0
      ? {
          to: seatVector(state.lastTrickWinner, state.numPlayers),
          items: state.lastTrick.map((t) => <PlayingCard key={t.card} card={t.card} width={56} />),
          spread: 64,
        }
      : null,
  );

  const lastTrickWinner = state.lastTrickWinner;
  const lastTrickView =
    state.lastTrick && lastTrickWinner !== null ? (
      <LastCaptureButton
        title={lastTrickWinner === 0 ? "Ultima presa: l'hai presa tu" : `Ultima presa: l'ha presa ${names[lastTrickWinner]}`}
        items={state.lastTrick.map((t) => ({
          card: t.card,
          label: t.player === 0 ? 'Tu' : names[t.player],
          highlighted: t.player === lastTrickWinner,
        }))}
      />
    ) : null;

  return (
    <View className="flex-1 items-center">
      <Felt>
        {lastTrickView}
        {state.numPlayers === 2 ? (
          <View className="flex-1 items-center justify-between py-3">
            <View className="items-center gap-2">
              <BackFan count={state.hands[1].length} />
              <SeatLabel name={names[1]} cards={state.hands[1].length} active={active(1)} extra={`${takenCount(1)} prese`} />
            </View>
            <View className="w-full flex-row items-center justify-center gap-6 px-4">
              {(state.trump || state.stock.length > 0) && <StockPile stock={state.stock.length} trump={state.trump} />}
              <View className="min-h-28 flex-1 flex-row items-center justify-center gap-3">
                {state.trick.map((t) => (
                  <FlyIn key={t.card} from={seatVector(t.player, 2)} style={{ transform: [{ rotate: `${tiltFor(t.card)}deg` }] }}>
                    <PlayingCard card={t.card} width={66} highlighted={winner === t.player} />
                  </FlyIn>
                ))}
              </View>
            </View>
            {showDraws && <DrawsBanner names={names} draws={state.lastDraws!} />}
            {(state.lastMarriages ?? []).length > 0 && <MarriageBanner names={names} state={state} />}
            {state.lastSwap && <SwapBanner names={names} state={state} />}
            {onSwap && canSwapSeven(state, 0) && <SwapButton state={state} onSwap={onSwap} />}
            <SeatLabel name={names[0]} cards={state.hands[0].length} active={active(0)} extra={`${takenCount(0)} prese`} />
          </View>
        ) : (
          <FourSeats state={state} names={names} winner={winner} />
        )}
        {trickGhost}
      </Felt>
      {/* Tresette: accusi della distribuzione, visibili fino alla prima presa */}
      {(state.accusi ?? []).length > 0 && state.captured.every((c) => c.length === 0) && (
        <TresetteAccusiBanner names={names} accusi={state.accusi!} />
      )}
      <StatusLine text={status} />
      <MyHand cards={hand} playable={(c) => legal.includes(c)} onPlay={onPlay} />
    </View>
  );
}

const ACCUSO_LABEL: Record<TresetteAccuso['kind'], string> = { napoletana: 'napoli', tris: 'bongioco', poker: 'super bongioco' };

/** Tresette: accusi fatti alla distribuzione. */
function TresetteAccusiBanner({ names, accusi }: { names: string[]; accusi: TresetteAccuso[] }) {
  return (
    <View className="mt-1 gap-1.5 rounded-3xl bg-amber-400/90 px-4 py-2.5">
      {accusi.map((a) => (
        <View key={a.player + a.cards.join()} className="flex-row items-center gap-2">
          <AppText className="text-base font-bold text-black">
            {a.player === 0 ? 'Accusi' : `${names[a.player]} accusa`} {ACCUSO_LABEL[a.kind]}
          </AppText>
          {a.cards.map((c) => (
            <PlayingCard key={c} card={c} width={28} />
          ))}
          <AppText className="text-base font-extrabold text-black">+{a.points}</AppText>
        </View>
      ))}
    </View>
  );
}

/** 151: pulsante per scambiare il 7 di briscola con la briscola scoperta. */
function SwapButton({ state, onSwap }: { state: TrickState; onSwap: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Scambia il 7 di briscola con ${cardName(state.trump!).toLowerCase()}`}
      onPress={onSwap}
      className="flex-row items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 active:opacity-70"
    >
      <AppText className="text-xs font-bold text-black">Scambia</AppText>
      <PlayingCard card={sevenOfTrump(state)!} width={20} />
      <AppText className="text-xs font-bold text-black">con</AppText>
      <PlayingCard card={state.trump!} width={20} />
    </Pressable>
  );
}

/** 151: scambio del 7 appena fatto. */
function SwapBanner({ names, state }: { names: string[]; state: TrickState }) {
  const sw = state.lastSwap!;
  return (
    <View className="flex-row items-center gap-1.5 rounded-2xl bg-black/25 px-3 py-1.5">
      <AppText className="text-xs font-semibold text-white">
        {sw.player === 0 ? 'Hai scambiato il 7 e preso' : `${names[sw.player]} scambia il 7 e prende`}
      </AppText>
      <PlayingCard card={sw.card} width={20} />
    </View>
  );
}

/** 151: accuse Re+Cavallo appena fatte. */
function MarriageBanner({ names, state }: { names: string[]; state: TrickState }) {
  return (
    <View className="gap-1.5 rounded-3xl bg-amber-400/90 px-4 py-2.5">
      {(state.lastMarriages ?? []).map((m) => (
        <View key={m.player + m.suit} className="flex-row items-center gap-2">
          <AppText className="text-base font-bold text-black">{m.player === 0 ? 'Accusi' : `${names[m.player]} accusa`}</AppText>
          <PlayingCard card={`10${m.suit}`} width={28} />
          <PlayingCard card={`9${m.suit}`} width={28} />
          <AppText className="text-base font-extrabold text-black">
            +{m.points}
            {m.points === 40 ? ' (briscola)' : ''}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** Mazzo da cui si pesca, con la briscola scoperta sotto (se c'è). `small`: per il tavolo a quattro. */
function StockPile({ stock, trump, small }: { stock: number; trump: Card | null; small?: boolean }) {
  const w = small ? 40 : 56;
  if (!trump) {
    // Tresette in due: solo il mazzo coperto
    if (stock === 0) return null;
    return (
      <View className="items-center gap-1">
        <PlayingCard faceDown width={56} />
        <AppText className="text-xs font-semibold text-white">Mazzo {stock}</AppText>
      </View>
    );
  }
  return (
    <View className="items-center gap-1">
      {stock > 0 ? (
        <View style={{ width: w * 1.9, height: w * 1.95 }}>
          <View style={{ position: 'absolute', left: w * 0.48, top: 2, transform: [{ rotate: '90deg' }] }}>
            <PlayingCard card={trump} width={w} />
          </View>
          {stock > 1 && <PlayingCard faceDown width={w} style={{ position: 'absolute', left: 0, top: 4 }} />}
        </View>
      ) : (
        <View
          className="items-center justify-center rounded-xl bg-black/20"
          style={{ width: w * 1.2, height: w * 1.4 }}
        >
          <SuitIcon suit={suitOf(trump)} size={small ? 28 : 38} />
        </View>
      )}
      <AppText className="text-xs font-semibold text-white">
        {stock > 0 ? `Mazzo ${stock}` : 'Briscola'}
      </AppText>
    </View>
  );
}

function FourSeats({ state, names, winner }: { state: TrickState; names: string[]; winner: number | null }) {
  const active = (p: number) => state.phase === 'playing' && state.turn === p;
  const played = (p: number): Play | undefined => state.trick.find((t) => t.player === p);
  const slot = (p: number) => {
    const t = played(p);
    return t ? (
      <FlyIn key={t.card} from={seatVector(p, 4)} style={{ transform: [{ rotate: `${tiltFor(t.card)}deg` }] }}>
        <PlayingCard card={t.card} width={52} highlighted={winner === p} />
      </FlyIn>
    ) : (
      <View style={{ width: 52, height: Math.round(52 * ITALIAN_RATIO) }} />
    );
  };
  return (
    <View className="flex-1 justify-between py-3">
      <View className="items-center gap-2">
        <BackFan count={state.hands[2].length} width={24} />
        <SeatLabel name={names[2]} cards={state.hands[2].length} active={active(2)} />
      </View>
      <View className="flex-row items-center justify-between px-2">
        <View className="w-20 items-start">
          <SeatLabel compact name={names[3]} cards={state.hands[3].length} active={active(3)} />
        </View>
        <View className="items-center">
          {slot(2)}
          <View className="flex-row gap-12">
            {slot(3)}
            {slot(1)}
          </View>
          {slot(0)}
        </View>
        <View className="w-20 items-end">
          <SeatLabel compact name={names[1]} cards={state.hands[1].length} active={active(1)} />
        </View>
      </View>
      <View className="flex-row items-center justify-center gap-4">
        {/* Briscola in quattro: mazzo e briscola scoperta accanto al tuo posto */}
        {state.trump && <StockPile small stock={state.stock.length} trump={state.trump} />}
        <SeatLabel name={names[0]} cards={state.hands[0].length} active={active(0)} />
      </View>
    </View>
  );
}

// ---------- Scopa e Scopone ----------

export function ScopaTable({
  game,
  state,
  onMove,
  names = seatNames(game),
}: {
  game: CardGameId;
  state: ScopaState;
  onMove: (m: ScopaMove) => void;
  names?: string[];
}) {
  const [choosing, setChoosing] = useState<{ card: Card; options: Card[][] } | null>(null);
  const myTurn = state.phase === 'playing' && state.turn === 0;
  const hand = sortHand(state.hands[0]);
  const active = (p: number) => state.phase === 'playing' && state.turn === p;
  const lm = state.lastMove;

  const tap = (card: Card) => {
    if (!myTurn) return;
    const options = captureOptions(state.table, card, state.game === 'scopa-accusa');
    if (options.length <= 1) {
      setChoosing(null);
      onMove({ card, take: options[0] ?? [] });
    } else {
      setChoosing({ card, options });
    }
  };

  let status = myTurn ? 'Tocca a te' : state.phase === 'playing' ? `Tocca a ${names[state.turn]}…` : '';
  if (choosing) status = `Con ${cardName(choosing.card).toLowerCase()} scegli cosa prendere`;

  const captureInfo = (t: number) =>
    `${state.captured[t].length} prese${state.scope[t] ? ` · ${state.scope[t]} scop${state.scope[t] === 1 ? 'a' : 'e'}` : ''}${
      state.accusi?.[t] ? ` · accusi ${state.accusi[t]}` : ''
    }`;
  const accusi = state.lastAccusi ?? [];
  const tableW = state.table.length > 8 ? 44 : 52;
  // Presa: la carta giocata e quelle prese volano verso chi ha preso.
  const played = state.hands.reduce((a, h) => a + h.length, 0) + state.stock.length;
  const scopaGhost = useCaptureGhost(
    `${state.handNo}-${played}`,
    lm && lm.take.length
      ? {
          to: seatVector(lm.player, state.numPlayers),
          items: [lm.card, ...lm.take].map((c) => <PlayingCard key={c} card={c} width={50} />),
          spread: 40,
        }
      : null,
  );
  // Fine smazzata: le carte rimaste in tavola vanno a chi ha fatto l'ultima presa.
  const prevTable = useRef(state.table);
  useEffect(() => {
    prevTable.current = state.table;
  }, [state.table]);
  const leftovers =
    state.phase !== 'playing' && lm
      ? [...prevTable.current.filter((c) => !lm.take.includes(c)), ...(lm.take.length ? [] : [lm.card])]
      : [];
  const sweepGhost = useCaptureGhost(
    `${state.handNo}-${state.phase}`,
    leftovers.length && state.lastTaker !== null
      ? {
          to: seatVector(state.lastTaker, state.numPlayers),
          items: leftovers.map((c) => <PlayingCard key={c} card={c} width={tableW} />),
          spread: tableW * 0.8,
        }
      : null,
  );

  const lc = state.lastCapture;
  const lcWho = lc ? (lc.player === 0 ? 'Tu' : names[lc.player]) : '';
  const lastCaptureView = lc ? (
    <LastCaptureButton
      title={lc.player === 0 ? "Ultima presa: l'hai fatta tu" : `Ultima presa: l'ha fatta ${lcWho}`}
      items={[
        { card: lc.card, label: `${lcWho} gioca`, highlighted: true },
        ...lc.take.map((c) => ({ card: c, label: 'presa' })),
      ]}
      footer={lc.scopa ? 'SCOPA!' : lc.aceSweep ? "L'asso piglia tutto" : undefined}
    />
  ) : null;

  return (
    <View className="flex-1 items-center">
      <Felt>
        {lastCaptureView}
        <View className="flex-1 justify-between py-3">
          {state.numPlayers === 2 ? (
            <View className="items-center gap-2">
              <BackFan count={state.hands[1].length} />
              <SeatLabel name={names[1]} cards={state.hands[1].length} active={active(1)} extra={captureInfo(1)} />
            </View>
          ) : (
            <View className="gap-2">
              <View className="items-center gap-2">
                <BackFan count={state.hands[2].length} width={22} />
                <SeatLabel name={names[2]} cards={state.hands[2].length} active={active(2)} />
              </View>
              <View className="flex-row justify-between px-2">
                <SeatLabel name={names[3]} cards={state.hands[3].length} active={active(3)} />
                <SeatLabel name={names[1]} cards={state.hands[1].length} active={active(1)} />
              </View>
            </View>
          )}

          <View className="flex-row flex-wrap items-center justify-center gap-2 px-3">
            {state.table.length === 0 ? (
              <AppText className="text-sm font-semibold text-white/70">Tavola vuota</AppText>
            ) : (
              state.table.map((c) => {
                const card = (
                  <PlayingCard
                    card={c}
                    width={tableW}
                    highlighted={!!choosing && choosing.options.some((o) => o.includes(c))}
                  />
                );
                // la carta appena calata vola dal posto di chi l'ha giocata; le carte nuove della
                // distribuzione arrivano dal mazzo; le altre scorrono quando la tavola cambia
                const tilt = { transform: [{ rotate: `${tiltFor(c, 5)}deg` }] };
                return (
                  <FlyIn
                    key={c}
                    from={lm && lm.card === c && lm.take.length === 0 ? seatVector(lm.player, state.numPlayers) : { x: 0, y: -60 }}
                    style={tilt}
                  >
                    {card}
                  </FlyIn>
                );
              })
            )}
          </View>

          <View className="items-center gap-2">
            {accusi.length > 0 && Math.max(...state.hands.map((h) => h.length)) === 3 && (
              <AccusiBanner names={names} accusi={accusi} />
            )}
            {lm && <LastMove names={names} move={lm} />}
            <View className="flex-row items-center gap-3">
              {/* mazzo da cui si distribuiscono le carte (Scopa e Scopa accusa) */}
              {state.stock.length > 0 && (
                <View className="items-center gap-0.5">
                  <PlayingCard faceDown width={40} />
                  <AppText className="text-xs font-semibold text-white">Mazzo {state.stock.length}</AppText>
                </View>
              )}
              <SeatLabel
                name={state.numPlayers === 4 ? 'Noi' : names[0]}
                cards={state.hands[0].length}
                active={active(0)}
                extra={captureInfo(scopaTeam(0))}
              />
            </View>
          </View>
        </View>
        {scopaGhost}
        {sweepGhost}
      </Felt>
      <StatusLine text={status} />
      {choosing ? (
        <View className="w-full gap-2 pb-1">
          {choosing.options.map((opt) => (
            <Pressable
              key={opt.join()}
              accessibilityRole="button"
              accessibilityLabel={`Prendi ${opt.map(cardName).join(', ')}`}
              onPress={() => {
                setChoosing(null);
                onMove({ card: choosing.card, take: opt });
              }}
              className="flex-row items-center gap-2 rounded-2xl bg-slate-100 p-2 active:opacity-70 dark:bg-neutral-900"
            >
              {opt.map((c) => (
                <PlayingCard key={c} card={c} width={34} />
              ))}
              <AppText className="ml-2 flex-1 font-semibold">
                Prendi {opt.map((c) => rankOf(c)).join(' + ')}
              </AppText>
            </Pressable>
          ))}
          <Button title="Annulla" variant="secondary" onPress={() => setChoosing(null)} />
        </View>
      ) : (
        <MyHand cards={hand} playable={() => myTurn} onPlay={tap} />
      )}
    </View>
  );
}

function LastMove({ names, move }: { names: string[]; move: NonNullable<ScopaState['lastMove']> }) {
  const who = move.player === 0 ? 'Tu' : names[move.player];
  return (
    <View className="flex-row items-center gap-1.5 rounded-2xl bg-black/25 px-3 py-1.5">
      <AppText className="text-xs font-semibold text-white">{who}:</AppText>
      <PlayingCard card={move.card} width={22} />
      {move.take.length > 0 ? (
        <>
          <AppText className="text-xs text-white">prende</AppText>
          {move.take.map((c) => (
            <PlayingCard key={c} card={c} width={22} />
          ))}
        </>
      ) : (
        <AppText className="text-xs text-white">cala</AppText>
      )}
      {move.scopa && <AppText className="ml-1 text-xs font-extrabold text-amber-300">SCOPA!</AppText>}
      {move.aceSweep && <AppText className="ml-1 text-xs font-extrabold text-amber-300">PIGLIA TUTTO</AppText>}
    </View>
  );
}

/** Accusi della distribuzione appena fatta (Scopa accusa). */
function AccusiBanner({ names, accusi }: { names: string[]; accusi: Accuso[] }) {
  return (
    <View className="gap-1.5 rounded-3xl bg-amber-400/90 px-4 py-2.5">
      {accusi.map((a, i) => (
        <View key={i} className="flex-row items-center gap-2">
          <AppText className="text-base font-bold text-black">{a.player === 0 ? 'Tu' : names[a.player]} accusa</AppText>
          <PlayingCard card={a.cards[0]} width={28} />
          <PlayingCard card={a.cards[1]} width={28} />
          <AppText className="text-base font-extrabold text-black">+{ACCUSO_POINTS}</AppText>
        </View>
      ))}
    </View>
  );
}
