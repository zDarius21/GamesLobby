import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { seatNames } from '../catalog';
import { TABLE_BACKGROUNDS, useCardPrefs } from '../prefs';
import { Card, CardGameId, cardName, HandOrder, rankOf, sortHand } from '../engine/deck';
import { Accuso, ACCUSO_POINTS, accusaLabel, accusiCount, captureOptions, ScopaMove, ScopaState, scopaTeam } from '../engine/scopa';
import {
  canAmmontare,
  canSwapSeven,
  formatThirds,
  handThirds,
  hasTrump,
  legalMoves,
  Play,
  sevenOfTrump,
  canSignal,
  signalsFor,
  strength,
  TresetteAccuso,
  TresetteSignal,
  TRESETTE_SIGNALS,
  TrickState,
  trickWinner,
} from '../engine/trick';
import { FlyIn, FROM_DECK_TO_HAND, FROM_DECK_TO_TOP, seatVector, tiltFor, Vec } from './CardMotion';
import { ITALIAN_RATIO, PlayingCard } from './PlayingCard';
import { pickRandom, TurnTimer } from './TurnTimer';
import { useAnimFactor } from '@/ui/animationSpeed';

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

/** Mano coperta di un avversario seduto di lato: carte coricate, una sopra l'altra. */
function SideFan({ count, width = 22 }: { count: number; width?: number }) {
  const len = Math.round(width * ITALIAN_RATIO);
  if (count === 0) return <View style={{ width: len, height: width }} />;
  // al massimo circa 110 punti di altezza, anche con 10 carte
  const step = count > 1 ? Math.min(width * 0.45, 110 / (count - 1)) : 0;
  return (
    <View style={{ width: len, height: width + step * (count - 1) }}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={{ position: 'absolute', top: i * step, left: 0, width: len, height: width, alignItems: 'center', justifyContent: 'center' }}
        >
          <View style={{ transform: [{ rotate: '90deg' }] }}>
            <PlayingCard faceDown width={width} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Margine orizzontale del contenitore della partita (TableShell): annullandolo si arriva al bordo. */
const SHELL_PAD = 12;
/** Quanto le carte di un avversario di lato escono oltre il bordo dello schermo. */
const EDGE_OUT = 10;

/** Avversario seduto di lato, a filo del bordo dello schermo: carte coricate (un po' fuori) e nome. */
function EdgeSeat({ side, name, cards, active }: { side: 'left' | 'right'; name: string; cards: number; active: boolean }) {
  const left = side === 'left';
  return (
    <View className="items-center gap-1.5" style={{ width: 68, [left ? 'marginLeft' : 'marginRight']: -SHELL_PAD }}>
      <View style={{ alignSelf: left ? 'flex-start' : 'flex-end', transform: [{ translateX: left ? -EDGE_OUT : EDGE_OUT }] }}>
        <SideFan count={cards} />
      </View>
      <SeatLabel compact name={name} cards={cards} active={active} />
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
  /** null: nessuna presa ancora (il tasto resta al suo posto, spento). */
  items: { card: Card; label: string; highlighted?: boolean }[] | null;
  footer?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelColor = useCardPrefs((p) => (TABLE_BACKGROUNDS[p.tableBackground] ?? TABLE_BACKGROUNDS.verde).base);
  const cardW = items && items.length > 5 ? 46 : 58;
  return (
    <>
      {/* posizione fissa, nel margine a sinistra del tavolo: non si sposta mai */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: -8, top: 2, zIndex: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Vedi l'ultima presa"
          accessibilityState={{ disabled: !items }}
          disabled={!items}
          onPress={() => setOpen(true)}
          hitSlop={8}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 999,
              backgroundColor: 'rgba(0,0,0,0.3)',
              paddingHorizontal: 12,
              paddingVertical: 6,
              opacity: items ? 1 : 0.4,
            }}
          >
            <Ionicons name="eye-outline" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>Ultima presa</Text>
          </View>
        </Pressable>
      </View>
      <Modal visible={open && !!items} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}
        >
          <View
            className="items-center gap-3 rounded-3xl px-5 py-4"
            style={{ backgroundColor: panelColor, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', maxWidth: 520 }}
          >
            <AppText className="text-center text-base font-bold text-white">{title}</AppText>
            <View className="flex-row flex-wrap justify-center gap-3">
              {(items ?? []).map((it) => (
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

/**
 * La mano del giocatore: carte sovrapposte se non ci stanno; con tante carte (Tresette, Scopone) su due file,
 * così si vedono intere. Tutte nello stesso contenitore: quando la mano cambia le carte scorrono al loro posto,
 * anche da una fila all'altra.
 */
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
  const { width: screenW, height: screenH } = useWindowDimensions();
  const avail = Math.min(screenW, 520) - 32;
  const n = cards.length;
  const twoRows = n > 6;
  const perRow = twoRows ? Math.ceil(n / 2) : n;
  const w = twoRows
    ? Math.round(Math.max(48, Math.min(72, avail / (perRow * 0.86 + 0.14), (screenH * 0.3 - 14) / 2 / ITALIAN_RATIO)))
    : n <= 3
      ? 78
      : Math.min(70, Math.max(56, avail / 5));
  const h = Math.round(w * ITALIAN_RATIO);
  const step = perRow > 1 ? Math.min(w + 8, (avail - w) / (perRow - 1)) : 0;
  const ROW_GAP = 6;
  const height = twoRows ? h * 2 + ROW_GAP + 8 : h + 22;
  return (
    <View style={{ width: avail, height }}>
      {cards.map((c, i) => {
        const ok = playable(c);
        const row = twoRows && i >= perRow ? 1 : 0;
        const inRow = row ? n - perRow : perRow;
        const left = (avail - (w + step * (inRow - 1))) / 2 + (i - row * perRow) * step;
        const top = twoRows ? 4 + row * (h + ROW_GAP) - (selected === c ? 4 : 0) : height - h - 4 - (selected === c ? 16 : 0);
        return (
          // le carte nuove arrivano dal mazzo (distribuzione e pesca); le altre scorrono per fare spazio
          <FlyIn key={c} from={FROM_DECK_TO_HAND} delay={i * 70} style={{ position: 'absolute', left, top }}>
            <PlayingCard
              card={c}
              width={w}
              disabled={!ok}
              dimmed={!ok}
              highlighted={selected === c}
              onPress={() => onPlay(c)}
            />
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

/** Carte della presa sul tavolo a due: larghezza e passo (larghezza + spazio). */
const TRICK_W = 72;
const TRICK_STEP = TRICK_W + 12;
/** Tavolo a quattro: dimensioni delle carte giocate e distanza di ogni posto dal centro della croce. */
const CROSS_W = 56;
const CROSS_H = Math.round(CROSS_W * ITALIAN_RATIO);
/** Le carte dei posti laterali si infilano un po' tra quella in alto e quella in basso. */
const CROSS_TUCK = Math.round(CROSS_H * 0.2);
const CROSS_OFFSET: Vec[] = [
  { x: 0, y: CROSS_H - CROSS_TUCK },
  { x: CROSS_W / 2 + 24, y: 0 },
  { x: 0, y: -(CROSS_H - CROSS_TUCK) },
  { x: -(CROSS_W / 2 + 24), y: 0 },
];

export function TrickTable({
  game,
  state,
  onPlay,
  onSwap,
  onAmmonta,
  names = seatNames(game, state.numPlayers),
}: {
  game: CardGameId;
  state: TrickState;
  /** `signal`: Tresette a coppie, segnale al compagno dato aprendo la presa. */
  onPlay: (c: Card, signal?: TresetteSignal) => void;
  /** 151: scambia il 7 di briscola con la briscola scoperta. */
  onSwap?: () => void;
  /** Tresette in due: rimischia e ridà le carte. */
  onAmmonta?: () => void;
  names?: string[];
}) {
  const myTurn = state.phase === 'playing' && state.turn === 0;
  const legal = myTurn ? legalMoves(state, 0) : [];
  const hand = sortHand(state.hands[0], (c) => strength(state.game, c));
  // Tresette a coppie: segnale scelto prima di giocare la carta che apre la presa
  const [armed, setArmed] = useState<TresetteSignal | null>(null);
  useEffect(() => setArmed(null), [state.turn, state.trick.length, state.handNo]);
  const signaling = canSignal(state, 0);
  const signalCards = (k: TresetteSignal) => legal.filter((c) => signalsFor(state, 0, c).includes(k));
  const playable = (c: Card) => legal.includes(c) && (!armed || signalsFor(state, 0, c).includes(armed));
  const capturedCards = state.captured.reduce((a, c) => a + c.length, 0);
  const winner = state.phase === 'trickDone' ? trickWinner(state, state.trick) : null;
  const active = (p: number) => state.phase === 'playing' && state.turn === p;
  const takenCount = (p: number) => state.captured[p].length;

  let status = '';
  if (winner !== null) status = winner === 0 ? 'Prendi tu' : `Prende ${names[winner]}`;
  else if (myTurn) {
    // 151 a mazzo finito: si risponde al seme, altrimenti si gioca briscola
    const obliged = state.trick.length > 0 && (!hasTrump(state.game) || (state.game === 'centocinquantuno' && state.stock.length === 0));
    status = armed
      ? `${SIGNAL_TEXT[armed].label}: scegli la carta da giocare`
      : !obliged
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

  // Tresette: gli accusi si mostrano alla seconda presa per 3 secondi (poi restano nel tasto "Accusi").
  const accusiKey = (state.accusi ?? []).length > 0 && capturedCards === state.numPlayers ? `${state.handNo}-${state.redeals ?? 0}` : null;
  const [visibleAccusi, setVisibleAccusi] = useState<string | null>(null);
  useEffect(() => {
    if (!accusiKey) return;
    setVisibleAccusi(accusiKey);
    const t = setTimeout(() => setVisibleAccusi((k) => (k === accusiKey ? null : k)), 3000);
    return () => clearTimeout(t);
  }, [accusiKey]);
  const showAccusi = accusiKey !== null && visibleAccusi === accusiKey;

  // Tresette a coppie: anche l'avviso di busso, striscio o volo resta 3 secondi.
  const lead = state.trick[0];
  const signalKey = lead?.signal ? `${state.handNo}-${capturedCards}-${lead.player}-${lead.card}-${lead.signal}` : null;
  const [visibleSignal, setVisibleSignal] = useState<string | null>(null);
  useEffect(() => {
    if (!signalKey) return;
    setVisibleSignal(signalKey);
    const t = setTimeout(() => setVisibleSignal((k) => (k === signalKey ? null : k)), 3000);
    return () => clearTimeout(t);
  }, [signalKey]);
  const showSignal = signalKey !== null && visibleSignal === signalKey;

  const lastTrickWinner = state.lastTrickWinner;
  const hasLastTrick = !!state.lastTrick && lastTrickWinner !== null;
  const lastTrickView = (
    <LastCaptureButton
      title={
        !hasLastTrick
          ? ''
          : lastTrickWinner === 0
            ? "Ultima presa: l'hai presa tu"
            : `Ultima presa: l'ha presa ${names[lastTrickWinner!]}`
      }
      items={
        hasLastTrick
          ? state.lastTrick!.map((t) => ({
              card: t.card,
              label: t.player === 0 ? 'Tu' : names[t.player],
              highlighted: t.player === lastTrickWinner,
            }))
          : null
      }
    />
  );

  return (
    <View className="flex-1 items-center">
      {lastTrickView}
      {state.game === 'tresette' && <AccusiButton names={names} accusi={state.accusi ?? []} revealed={capturedCards > 0} />}
      <Felt>
        {state.numPlayers === 2 ? (
          <View className="flex-1 items-center justify-between pb-3">
            <View className="items-center gap-2">
              <BackFan count={state.hands[1].length} />
              <SeatLabel name={names[1]} cards={state.hands[1].length} active={active(1)} extra={`${takenCount(1)} prese`} />
            </View>
            <View className="w-full flex-row items-center justify-center gap-6 px-4">
              {(state.trump || state.stock.length > 0) && <StockPile stock={state.stock.length} trump={state.trump} />}
              <View className="min-h-28 flex-1 flex-row items-center justify-center gap-3">
                {state.trick.map((t, i) => (
                  // a presa chiusa le carte si raccolgono e vanno verso chi ha preso
                  <FlyIn
                    key={t.card}
                    from={seatVector(t.player, 2)}
                    collect={
                      winner !== null
                        ? { to: seatVector(winner, 2), offset: { x: (i - (state.trick.length - 1) / 2) * TRICK_STEP, y: 0 }, index: i }
                        : null
                    }
                  >
                    <View style={{ transform: [{ rotate: `${tiltFor(t.card)}deg` }] }}>
                      <PlayingCard card={t.card} width={TRICK_W} highlighted={winner === t.player} />
                    </View>
                  </FlyIn>
                ))}
              </View>
            </View>
            {showDraws && <DrawsBanner names={names} draws={state.lastDraws!} />}
            {(state.lastMarriages ?? []).length > 0 && <MarriageBanner names={names} state={state} />}
            {state.lastSwap && <SwapBanner names={names} state={state} />}
            {onSwap && canSwapSeven(state, 0) && <SwapButton state={state} onSwap={onSwap} />}
            {state.lastAmmonto && state.trick.length === 0 && state.captured.every((c) => c.length === 0) && (
              <AmmontoBanner names={names} ammonto={state.lastAmmonto} />
            )}
            {onAmmonta && canAmmontare(state, 0) && <AmmontoButton thirds={handThirds(state.hands[0])} onAmmonta={onAmmonta} />}
            <SeatLabel name={names[0]} cards={state.hands[0].length} active={active(0)} extra={`${takenCount(0)} prese`} />
          </View>
        ) : (
          <FourSeats state={state} names={names} winner={winner} />
        )}
              </Felt>
      {/* Tresette a coppie: segnale di chi ha aperto la presa, visto da tutti */}
      {showSignal && <SignalBanner names={names} play={lead!} />}
      {/* Tresette: accusi della distribuzione, scoperti alla seconda presa */}
      {showAccusi && <TresetteAccusiBanner names={names} accusi={state.accusi!} />}
      <StatusLine text={status} />
      {signaling && (
        <View className="flex-row gap-2 pb-2">
          {TRESETTE_SIGNALS.map((k) => (
            <SignalButton
              key={k}
              signal={k}
              armed={armed === k}
              disabled={signalCards(k).length === 0}
              onPress={() => setArmed((a) => (a === k ? null : k))}
            />
          ))}
        </View>
      )}
      <TurnTimer
        turnKey={myTurn ? `${state.handNo}-${state.redeals ?? 0}-${capturedCards}-${state.trick.length}` : null}
        onExpire={() => {
          // tempo scaduto: si tira una carta a caso tra quelle valide (senza segnale)
          const card = pickRandom(legal);
          if (!card) return;
          setArmed(null);
          onPlay(card);
        }}
      />
      <MyHand
        cards={hand}
        playable={playable}
        onPlay={(c) => {
          setArmed(null);
          onPlay(c, armed ?? undefined);
        }}
      />
    </View>
  );
}

const ACCUSO_LABEL: Record<TresetteAccuso['kind'], string> = { napoletana: 'napoli', tris: 'bongioco', poker: 'super bongioco' };

const SIGNAL_TEXT: Record<
  TresetteSignal,
  { label: string; you: string; verb: string; meaning: string; mine: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  busso: {
    label: 'Busso',
    you: 'Bussi',
    verb: 'bussa',
    meaning: 'ha il Tre o il Due: prendi e torna a questo seme',
    mine: 'hai il Tre o il Due: il compagno prende e torna a questo seme',
    icon: 'hand-left-outline',
  },
  striscio: {
    label: 'Striscio',
    you: 'Strisci',
    verb: 'striscia',
    meaning: 'ha ancora carte di questo seme, solo dal Re in giù',
    mine: 'hai ancora carte di questo seme, solo dal Re in giù',
    icon: 'reorder-three-outline',
  },
  volo: {
    label: 'Volo',
    you: 'Voli',
    verb: 'vola',
    meaning: "era l'ultima carta di questo seme",
    mine: "era l'ultima carta di questo seme",
    icon: 'paper-plane-outline',
  },
};

/** Tresette a coppie: pulsante per dare un segnale con la carta che apre la presa. */
function SignalButton({ signal, armed, disabled, onPress }: { signal: TresetteSignal; armed: boolean; disabled: boolean; onPress: () => void }) {
  const t = SIGNAL_TEXT[signal];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={disabled ? `${t.label}: non hai carte adatte` : `${t.label}: ${t.mine}`}
      accessibilityState={{ disabled, selected: armed }}
      disabled={disabled}
      onPress={onPress}
      style={{ flex: 1 }}
    >
      {({ pressed }) => (
        <View
          style={{
            height: 42,
            borderRadius: 999,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: armed ? '#fbbf24' : 'rgba(0,0,0,0.3)',
            borderWidth: 1,
            borderColor: armed ? '#fbbf24' : 'rgba(255,255,255,0.3)',
            opacity: disabled ? 0.35 : pressed ? 0.75 : 1,
          }}
        >
          <Ionicons name={t.icon} size={17} color={armed ? '#000' : '#fff'} />
          <Text style={{ color: armed ? '#000' : '#fff', fontSize: 14, fontWeight: '700' }}>{t.label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Tresette a coppie: avviso del segnale dato da chi ha aperto la presa. */
function SignalBanner({ names, play }: { names: string[]; play: Play }) {
  const t = SIGNAL_TEXT[play.signal!];
  return (
    <View className="mt-1 flex-row items-center gap-2.5 rounded-3xl bg-amber-400/95 px-4 py-2">
      <Ionicons name={t.icon} size={20} color="#000" />
      <PlayingCard card={play.card} width={26} />
      <View className="shrink">
        <Text style={{ color: '#000', fontSize: 15, fontWeight: '800' }}>
          {play.player === 0 ? t.you : `${names[play.player]} ${t.verb}`}
        </Text>
        <Text style={{ color: '#000', fontSize: 12 }}>{play.player === 0 ? t.mine : t.meaning}</Text>
      </View>
    </View>
  );
}

/**
 * Tresette: tasto in alto a destra per rivedere gli accusi della smazzata in corso.
 * Prima della seconda presa si vedono solo i propri (quelli degli altri si scoprono dopo).
 */
function AccusiButton({ names, accusi, revealed }: { names: string[]; accusi: TresetteAccuso[]; revealed: boolean }) {
  const [open, setOpen] = useState(false);
  const panelColor = useCardPrefs((p) => (TABLE_BACKGROUNDS[p.tableBackground] ?? TABLE_BACKGROUNDS.verde).base);
  const shown = revealed ? accusi : accusi.filter((a) => a.player === 0);
  return (
    <>
      <View pointerEvents="box-none" style={{ position: 'absolute', right: -8, top: 2, zIndex: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Vedi gli accusi di questa smazzata" onPress={() => setOpen(true)} hitSlop={8}>
          {({ pressed }) => (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                borderRadius: 999,
                backgroundColor: 'rgba(0,0,0,0.3)',
                paddingHorizontal: 12,
                paddingVertical: 6,
                opacity: pressed ? 0.7 : 1,
              }}
            >
              <Ionicons name="megaphone-outline" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>Accusi{shown.length ? ` (${shown.length})` : ''}</Text>
            </View>
          )}
        </Pressable>
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}
        >
          <View
            className="items-center gap-3 rounded-3xl px-5 py-4"
            style={{ backgroundColor: panelColor, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', maxWidth: 520 }}
          >
            <AppText className="text-center text-base font-bold text-white">Accusi di questa smazzata</AppText>
            {shown.length === 0 ? (
              <AppText className="text-center text-sm text-white/85">{revealed ? 'Nessun accuso' : 'Non hai accusi'}</AppText>
            ) : (
              shown.map((a) => (
                <View key={a.player + a.cards.join()} className="flex-row flex-wrap items-center justify-center gap-2">
                  <AppText className="text-sm font-bold text-white">
                    {a.player === 0 ? 'Tu' : names[a.player]}: {ACCUSO_LABEL[a.kind]}
                  </AppText>
                  {a.cards.map((c) => (
                    <PlayingCard key={c} card={c} width={30} />
                  ))}
                  <AppText className="text-sm font-extrabold text-amber-300">+{a.points}</AppText>
                </View>
              ))
            )}
            {!revealed && (
              <AppText className="text-center text-xs text-white/70">Gli accusi degli altri si scoprono alla seconda mano</AppText>
            )}
            <AppText className="text-[11px] text-white/60">Tocca per chiudere</AppText>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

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

/** Tresette in due: pulsante per ammontare (mano con al massimo 1 punto e ⅓). */
function AmmontoButton({ thirds, onAmmonta }: { thirds: number; onAmmonta: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ammonta: hai ${formatThirds(thirds)} punti, rimischia e ridai le carte`}
      onPress={onAmmonta}
      className="flex-row items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 active:opacity-70"
    >
      <Ionicons name="shuffle" size={16} color="#000" />
      <AppText className="text-xs font-bold text-black">Ammonta · hai {formatThirds(thirds)} punti</AppText>
    </Pressable>
  );
}

/** Tresette in due: ammonto appena fatto. */
function AmmontoBanner({ names, ammonto }: { names: string[]; ammonto: { player: number; thirds: number } }) {
  return (
    <View className="flex-row items-center gap-1.5 rounded-2xl bg-black/25 px-3 py-1.5">
      <Ionicons name="shuffle" size={14} color="#fff" />
      <AppText className="text-xs font-semibold text-white">
        {ammonto.player === 0 ? 'Hai ammontato' : `${names[ammonto.player]} ha ammontato`} con {formatThirds(ammonto.thirds)} punti:
        carte rimischiate
      </AppText>
    </View>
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
        // mazzo finito: resta la carta di briscola, un po' sbiadita, per ricordare il seme
        <View style={{ width: w * 1.9, height: w * 1.95 }}>
          <View style={{ position: 'absolute', left: w * 0.48, top: 2, opacity: 0.75, transform: [{ rotate: '90deg' }] }}>
            <PlayingCard card={trump} width={w} />
          </View>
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
      <FlyIn
        key={t.card}
        from={seatVector(p, 4)}
        collect={winner !== null ? { to: seatVector(winner, 4), offset: CROSS_OFFSET[p], index: state.trick.indexOf(t) } : null}
      >
        <View style={{ transform: [{ rotate: `${tiltFor(t.card)}deg` }] }}>
          <PlayingCard card={t.card} width={CROSS_W} highlighted={winner === p} />
        </View>
      </FlyIn>
    ) : (
      <View style={{ width: CROSS_W, height: CROSS_H }} />
    );
  };
  return (
    <View className="flex-1 justify-between pb-3">
      <View className="items-center gap-2">
        <BackFan count={state.hands[2].length} width={24} />
        <SeatLabel name={names[2]} cards={state.hands[2].length} active={active(2)} />
      </View>
      <View className="flex-row items-center justify-between">
        <EdgeSeat side="left" name={names[3]} cards={state.hands[3].length} active={active(3)} />
        <View className="items-center">
          {slot(2)}
          <View className="flex-row gap-12" style={{ marginVertical: -CROSS_TUCK }}>
            {slot(3)}
            {slot(1)}
          </View>
          {slot(0)}
        </View>
        <EdgeSeat side="right" name={names[1]} cards={state.hands[1].length} active={active(1)} />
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
  const animF = useAnimFactor();
  const myTurn = state.phase === 'playing' && state.turn === 0;
  const order = useCardPrefs((p) => p.scopaHandOrder);
  const setOrder = useCardPrefs((p) => p.setScopaHandOrder);
  const hand = sortHand(state.hands[0], undefined, order);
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

  const accusi = state.lastAccusi ?? [];
  // accusi annunciati in questa mano e non ancora convalidati da una presa
  const pendingOf = (p: number) => accusi.filter((a) => a.player === p && a.valid === false).length;
  const captureInfo = (t: number) =>
    `${state.captured[t].length} prese${state.scope[t] ? ` · ${state.scope[t]} scop${state.scope[t] === 1 ? 'a' : 'e'}` : ''}${
      state.accusi?.[t] ? ` · accusi ${state.accusi[t]}` : ''
    }${pendingOf(t) ? ` · ${accusaLabel(pendingOf(t))} da convalidare` : ''}`;
  const four = state.numPlayers === 4;
  // in quattro la tavola sta tra gli avversari di lato: carte un po' più piccole
  const tableW = four ? (state.table.length > 6 ? 46 : 52) : state.table.length > 8 ? 50 : 58;
  // Presa: la carta giocata si posa accanto a quelle che prende; poco dopo vanno tutte verso chi ha preso.
  // A fine smazzata le carte rimaste vanno a chi ha fatto l'ultima presa. Escono le carte vere, dal loro posto.
  const played = state.hands.reduce((a, h) => a + h.length, 0) + state.stock.length;
  const moveKey = `${state.handNo}-${played}-${state.phase}`;
  // Firma della mossa (online la stessa mossa può arrivare come oggetto nuovo).
  const lmSig = lm ? `${lm.player}-${lm.card}-${lm.take.join('.')}` : '';
  const [track, setTrack] = useState({ key: moveKey, table: state.table, before: state.table, sig: lmSig, newMove: false });
  if (track.key !== moveKey) {
    setTrack({ key: moveKey, table: state.table, before: track.table, sig: lmSig, newMove: lmSig !== track.sig });
  }
  const tableBefore = track.key === moveKey ? track.before : track.table;
  const newMove = track.key === moveKey ? track.newMove : lmSig !== track.sig;
  // Scopa appena fatta: piccolo popup sul tavolo per qualche istante
  const [scopaToast, setScopaToast] = useState<{ sig: string; who: string } | null>(null);
  useEffect(() => {
    if (!lm?.scopa || !newMove) return;
    setScopaToast({ sig: lmSig, who: lm.player === 0 ? 'Tu' : names[lm.player] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lmSig]);
  // Il tempo dell'avviso dipende solo dall'avviso, non dalle mosse: se la mossa successiva arriva
  // prima che sparisca (es. il computer risponde subito), l'avviso sparisce lo stesso.
  useEffect(() => {
    if (!scopaToast) return;
    const t = setTimeout(() => setScopaToast(null), 1900 * animF);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopaToast?.sig]);
  const [landed, setLanded] = useState(moveKey);
  useEffect(() => {
    const t = setTimeout(() => setLanded(moveKey), 560 * animF);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveKey]);
  const handEnd = state.phase !== 'playing' && state.table.length === 0 && state.lastTaker !== null;
  const showing = landed !== moveKey && newMove && !!lm && (lm.take.length > 0 || handEnd) && tableBefore.length > 0;
  // Presa: le carte prese si raggruppano (al posto della prima) e la carta giocata si posa sopra di loro.
  const before = showing ? tableBefore.filter((c) => c !== lm!.card) : [];
  const taken = showing ? before.filter((c) => lm!.take.includes(c)) : [];
  const capturing = showing && lm!.take.length > 0 && taken.length > 0;
  let shownTable = state.table;
  if (capturing) {
    const rest = before.filter((c) => !lm!.take.includes(c));
    const first = before.findIndex((c) => lm!.take.includes(c));
    shownTable = [...rest.slice(0, first), ...taken, ...rest.slice(first)];
  } else if (showing) {
    shownTable = [...before, lm!.card];
  }
  // posizione di ogni carta in tavola (per sapere dove posare la carta che prende)
  const [boxes, setBoxes] = useState<Record<Card, { x: number; y: number; w: number; h: number }>>({});
  const measure = (c: Card) => (e: LayoutChangeEvent) => {
    const { x, y, width: w, height: h } = e.nativeEvent.layout;
    setBoxes((b) => (b[c] && b[c].x === x && b[c].y === y && b[c].w === w && b[c].h === h ? b : { ...b, [c]: { x, y, w, h } }));
  };
  const takenBoxes = capturing ? taken.map((c) => boxes[c]).filter(Boolean) : [];
  const overPos = takenBoxes.length
    ? (() => {
        const x0 = Math.min(...takenBoxes.map((b) => b.x));
        const x1 = Math.max(...takenBoxes.map((b) => b.x + b.w));
        const y0 = Math.min(...takenBoxes.map((b) => b.y));
        const y1 = Math.max(...takenBoxes.map((b) => b.y + b.h));
        const h = Math.round(tableW * ITALIAN_RATIO);
        // un po' spostata in basso a destra, così sotto si vede ancora cosa prende
        return { left: (x0 + x1) / 2 - tableW / 2 + tableW * 0.22, top: (y0 + y1) / 2 - h / 2 + h * 0.14 };
      })()
    : null;
  // senza misure (capita solo al primo istante) la carta si posa in fila come prima
  if (capturing && !overPos) shownTable = [...shownTable, lm!.card];
  const takenNow = (c: Card) => showing && (lm!.take.includes(c) || (c === lm!.card && lm!.take.length > 0));
  const exitFor = (c: Card): Vec | null =>
    !showing ? null : takenNow(c) ? seatVector(lm!.player, state.numPlayers) : handEnd ? seatVector(state.lastTaker!, state.numPlayers) : null;

  const lc = state.lastCapture;
  const lcWho = lc ? (lc.player === 0 ? 'Tu' : names[lc.player]) : '';
  const lastCaptureView = (
    <LastCaptureButton
      title={!lc ? '' : lc.player === 0 ? "Ultima presa: l'hai fatta tu" : `Ultima presa: l'ha fatta ${lcWho}`}
      items={
        lc
          ? [{ card: lc.card, label: `${lcWho} gioca`, highlighted: true }, ...lc.take.map((c) => ({ card: c, label: 'presa' }))]
          : null
      }
      footer={lc?.scopa ? 'SCOPA!' : lc?.aceSweep ? "L'asso piglia tutto" : undefined}
    />
  );

  return (
    <View className="flex-1 items-center">
      {lastCaptureView}
      <Felt>
        <View className="flex-1 justify-between pb-3">
          {state.numPlayers === 2 ? (
            <View className="items-center gap-2">
              <BackFan count={state.hands[1].length} />
              <SeatLabel name={names[1]} cards={state.hands[1].length} active={active(1)} extra={captureInfo(1)} />
            </View>
          ) : (
            <View className="items-center gap-2">
              <BackFan count={state.hands[2].length} width={24} />
              <SeatLabel name={names[2]} cards={state.hands[2].length} active={active(2)} />
            </View>
          )}

          {/* Scopone: gli avversari di lato, a filo del bordo, con la tavola in mezzo */}
          <View className="flex-row items-center">
            {four && <EdgeSeat side="left" name={names[3]} cards={state.hands[3].length} active={active(3)} />}
            <View className={`flex-1 flex-row flex-wrap items-center justify-center gap-2 ${four ? 'px-1' : 'px-3'}`}>
              {shownTable.length === 0 ? (
                <AppText className="text-sm font-semibold text-white/70">Tavola vuota</AppText>
              ) : (
                shownTable.map((c) => {
                  const card = (
                    <PlayingCard
                      card={c}
                      width={tableW}
                      highlighted={takenNow(c) || (!!choosing && choosing.options.some((o) => o.includes(c)))}
                    />
                  );
                  // la carta appena calata vola dal posto di chi l'ha giocata; le carte nuove della
                  // distribuzione arrivano dal mazzo; le altre scorrono quando la tavola cambia
                  return (
                    <FlyIn
                      key={c}
                      from={lm && lm.card === c ? seatVector(lm.player, state.numPlayers) : { x: 0, y: -60 }}
                      exitTo={exitFor(c)}
                      exitDelay={takenNow(c) && c === lm!.card ? 40 : 0}
                      onLayout={measure(c)}
                    >
                      <View style={{ transform: [{ rotate: `${tiltFor(c, 5)}deg` }] }}>{card}</View>
                    </FlyIn>
                  );
                })
              )}
              {capturing && overPos && (
                // la carta giocata vola sopra le carte che prende, poi vanno via tutte insieme
                <FlyIn
                  key={lm!.card}
                  from={seatVector(lm!.player, state.numPlayers)}
                  exitTo={seatVector(lm!.player, state.numPlayers)}
                  exitDelay={40}
                  style={{ position: 'absolute', left: overPos.left, top: overPos.top, zIndex: 10 }}
                >
                  <View style={{ transform: [{ rotate: `${tiltFor(lm!.card, 5) + 6}deg` }] }}>
                    <PlayingCard card={lm!.card} width={tableW} highlighted />
                  </View>
                </FlyIn>
              )}
            </View>
            {four && <EdgeSeat side="right" name={names[1]} cards={state.hands[1].length} active={active(1)} />}
          </View>

          <View className="items-center gap-2">
            {accusi.length > 0 && Math.max(...state.hands.map((h) => h.length)) === 3 && (
              <AccusiBanner names={names} accusi={accusi} numPlayers={state.numPlayers} />
            )}
            {lm && <LastMove names={names} move={lm} />}
            <View className="flex-row flex-wrap items-center justify-center gap-3 px-2">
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
              {state.hands[0].length > 1 && <HandOrderButton order={order} onChange={setOrder} />}
            </View>
          </View>
        </View>
      </Felt>
      {scopaToast && (
        <Animated.View
          key={scopaToast.sig}
          pointerEvents="none"
          entering={ZoomIn.springify().damping(12)}
          exiting={FadeOut.duration(250)}
          style={{ position: 'absolute', top: '40%', alignSelf: 'center', zIndex: 30 }}
        >
          <View
            accessibilityLiveRegion="polite"
            accessibilityLabel={`${scopaToast.who === 'Tu' ? 'Hai fatto' : `${scopaToast.who} ha fatto`} scopa`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              borderRadius: 999,
              borderWidth: 2,
              borderColor: '#ffffff',
              backgroundColor: '#fbbf24',
              paddingHorizontal: 16,
              paddingVertical: 7,
            }}
          >
            <MaterialCommunityIcons name="broom" size={22} color="#000" />
            <Text style={{ color: '#000', fontSize: 20, fontWeight: '900', letterSpacing: 1 }}>SCOPA!</Text>
            <Text style={{ color: '#000', fontSize: 14, fontWeight: '700' }}>{scopaToast.who}</Text>
          </View>
        </Animated.View>
      )}
      <StatusLine text={status} />
      <TurnTimer
        turnKey={myTurn ? moveKey : null}
        onExpire={() => {
          // tempo scaduto: carta a caso (o quella già scelta) e presa a caso tra quelle possibili
          const card = choosing?.card ?? pickRandom(hand);
          if (!card) return;
          const options = choosing?.options ?? captureOptions(state.table, card, state.game === 'scopa-accusa');
          setChoosing(null);
          onMove({ card, take: pickRandom(options) ?? [] });
        }}
      />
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

const ORDER_TEXT: Record<HandOrder, string> = { suit: 'seme', rank: 'numero' };

/** Cambia l'ordine delle carte in mano: per seme o per numero (resta salvato). */
function HandOrderButton({ order, onChange }: { order: HandOrder; onChange: (o: HandOrder) => void }) {
  const next: HandOrder = order === 'suit' ? 'rank' : 'suit';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Carte in mano ordinate per ${ORDER_TEXT[order]}. Tocca per ordinarle per ${ORDER_TEXT[next]}`}
      onPress={() => onChange(next)}
      hitSlop={8}
      className="flex-row items-center gap-1 rounded-full bg-black/25 px-3 py-1 active:opacity-60"
    >
      <Ionicons name="swap-horizontal" size={14} color="#fff" />
      <AppText className="text-xs font-semibold text-white">Per {ORDER_TEXT[order]}</AppText>
    </Pressable>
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
      {!!move.accusiPoints && <AppText className="ml-1 text-xs font-extrabold text-amber-300">ACCUSA +{move.accusiPoints}</AppText>}
    </View>
  );
}

/**
 * Accusi della distribuzione appena fatta (Scopa accusa): si annunciano senza mostrare le carte
 * (accusa, doppia, tripla) e valgono solo con almeno una presa in questa mano.
 */
function AccusiBanner({ names, accusi, numPlayers }: { names: string[]; accusi: Accuso[]; numPlayers: number }) {
  const who = Array.from({ length: numPlayers }, (_, p) => p).filter((p) => accusiCount(accusi, p) > 0);
  return (
    <View className="items-center gap-1 rounded-3xl bg-amber-400/90 px-4 py-2.5">
      {who.map((p) => {
        const n = accusiCount(accusi, p);
        const label = accusaLabel(n);
        return (
          <AppText key={p} className="text-base font-bold text-black">
            {p === 0 ? 'Tu: ' : `${names[p]}: `}
            {label} <AppText className="text-base font-extrabold text-black">+{n * ACCUSO_POINTS}</AppText>
          </AppText>
        );
      })}
      <AppText className="text-xs font-semibold text-black/70">Vale solo con almeno una presa in questa mano</AppText>
    </View>
  );
}
