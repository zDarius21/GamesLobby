import Ionicons from '@expo/vector-icons/Ionicons';
import { ComponentProps, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { AppText } from '@/ui/components';
import { useAnimFactor } from '@/ui/animationSpeed';
import { seatNames } from '../catalog';
import type { FCard } from '../engine/french';
import { handsToNextBlinds, minRaiseTo, PokerAction, PokerHandResult, PokerState, potSize, toCall } from '../engine/poker';
import type { MoveHandler } from './Scala40Table';
import { FlipIn, FlyIn, FROM_DECK_TO_HAND, Vec } from './CardMotion';
import { CARD_RATIO } from './PlayingCard';
import { FrenchCard } from './FrenchCard';

const STREET_LABELS = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River' } as const;

const GOLD = '#e9c46a';
const GOLD_SOFT = 'rgba(233,196,106,0.6)';
const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: undefined });

/**
 * Posti degli avversari come negli altri giochi a quattro: 1 a sinistra, 2 in alto, 3 a destra
 * (si gioca in senso orario partendo da te, in basso).
 * Vettore dal posto verso il centro del tavolo (per la distribuzione e la raccolta delle carte).
 */
const TO_CENTER: Record<number, Vec> = {
  0: { x: 0, y: -200 },
  1: { x: 140, y: 10 },
  2: { x: 0, y: 150 },
  3: { x: -140, y: 10 },
};
/** Larghezza delle colonne degli avversari ai lati. */
const SIDE_W = 68;
/** Carte coperte degli avversari. */
const SEAT_CARD_W = 32;
/** Le carte comuni escono verso il mazzo (in alto). */
const BOARD_OUT: Vec = { x: 0, y: -90 };

// ---------- Tempi della fine mano ----------

/** Durate (ms, a velocità normale) della rivelazione delle carte a fine mano. */
const REVEAL = { start: 600, step: 650, flip: 420, hold: 1400, noShowdown: 500 };

/**
 * Programma della fine mano: quando si gira ciascun avversario rimasto (uno alla volta),
 * quando si annuncia il vincitore e quando può comparire il riepilogo.
 */
function revealPlan(s: PokerState): { delays: Record<number, number>; winner: number; summary: number } {
  const end = s.phase !== 'betting' ? s.lastHand : null;
  if (!end) return { delays: {}, winner: 0, summary: 0 };
  if (!end.showdown) return { delays: {}, winner: REVEAL.noShowdown, summary: REVEAL.noShowdown + REVEAL.hold };
  const delays: Record<number, number> = {};
  const opponents = end.shown.filter((x) => x.player !== 0);
  opponents.forEach((x, k) => (delays[x.player] = REVEAL.start + k * REVEAL.step));
  const winner = REVEAL.start + Math.max(0, opponents.length - 1) * REVEAL.step + REVEAL.flip + 350;
  return { delays, winner, summary: winner + REVEAL.hold };
}

/** Diventa vero `ms` millisecondi dopo che `key` ha assunto il valore attuale (falso se `key` è nullo). */
function useElapsed(key: string | null, ms: number): boolean {
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => setDone(key), ms);
    return () => clearTimeout(t);
  }, [key, ms]);
  return key !== null && done === key;
}

const endKey = (s: PokerState) => (s.phase !== 'betting' && s.lastHand ? `${s.handNo}-${s.phase}` : null);

/**
 * Per le schermate di gioco: falso mentre, a fine mano di poker, si stanno ancora girando le carte
 * (il riepilogo aspetta la fine dell'animazione). Sempre vero per gli altri giochi.
 */
export function usePokerRevealDone(state: { kind: string } | null | undefined): boolean {
  const f = useAnimFactor();
  const poker = state && state.kind === 'poker' ? (state as PokerState) : null;
  const key = poker ? endKey(poker) : null;
  const done = useElapsed(key, poker ? revealPlan(poker).summary * f : 0);
  return key === null || done;
}

// ---------- Fiches ----------

const CHIP_DENOMS = [250, 100, 50, 10, 5] as const;
const CHIP_COLORS: Record<number, { bg: string; notch: string }> = {
  250: { bg: '#7c3aed', notch: '#f5f3ff' },
  100: { bg: '#1f2937', notch: '#f8fafc' },
  50: { bg: '#2563eb', notch: '#eff6ff' },
  10: { bg: '#dc2626', notch: '#fef2f2' },
  5: { bg: '#f1f5f9', notch: '#2563eb' },
};

/** Fiches che compongono una cifra (le più grandi prima), al massimo `max`. */
function chipsFor(amount: number, max: number): number[] {
  const out: number[] = [];
  let rest = amount;
  for (const v of CHIP_DENOMS) {
    while (rest >= v && out.length < max) {
      out.push(v);
      rest -= v;
    }
  }
  if (!out.length && amount > 0) out.push(5);
  return out;
}

/**
 * Cumulo di fiches viste di lato: pile da 5 una accanto all'altra, le più grandi in basso.
 * Solo decorativo, la cifra esatta è scritta accanto.
 */
function ChipPile({ amount, w = 16, piles = 3 }: { amount: number; w?: number; piles?: number }) {
  if (amount <= 0) return null;
  const chips = chipsFor(amount, piles * 5);
  const stacks: number[][] = [];
  for (let i = 0; i < chips.length; i += 5) stacks.push(chips.slice(i, i + 5));
  const t = Math.max(3, Math.round(w * 0.24));
  const notchW = Math.max(2, Math.round(w * 0.12));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1 }}>
      {stacks.map((pile, pi) => (
        <View key={pi} style={{ marginBottom: pi % 2 ? 1 : 0 }}>
          {pile
            .slice()
            .reverse()
            .map((v, k) => {
              const c = CHIP_COLORS[v];
              return (
                <View
                  key={k}
                  style={{
                    width: w,
                    height: t,
                    marginTop: k ? -0.5 : 0,
                    borderRadius: t / 2,
                    backgroundColor: c.bg,
                    borderWidth: 0.5,
                    borderColor: 'rgba(0,0,0,0.55)',
                    flexDirection: 'row',
                    justifyContent: 'space-evenly',
                    alignItems: 'center',
                  }}
                >
                  {[0, 1, 2].map((n) => (
                    <View key={n} style={{ width: notchW, height: Math.max(1.5, t - 1.5), backgroundColor: c.notch }} />
                  ))}
                </View>
              );
            })}
        </View>
      ))}
    </View>
  );
}

/** Puntata davanti a un giocatore: fiches e cifra. */
function BetChips({ amount }: { amount: number }) {
  if (!amount) return <View style={{ height: 20 }} />;
  return (
    <View className="flex-row items-center gap-1 self-center rounded-full bg-black/40 py-0.5 pl-1 pr-2" style={{ height: 20 }}>
      <ChipPile amount={amount} w={12} piles={2} />
      <AppText className="text-[11px] font-bold tabular-nums text-white">{amount}</AppText>
    </View>
  );
}

// ---------- Tavolo ----------

/** Tavolo ovale da poker: bordo imbottito in legno, filo dorato e panno verde. */
function PokerFelt() {
  return (
    <>
      {/* ombra del tavolo sul pavimento */}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: 30, bottom: 0, left: 4, right: 4, borderRadius: 9999, backgroundColor: 'rgba(0,0,0,0.45)' }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 22,
          bottom: 6,
          left: 0,
          right: 0,
          borderRadius: 9999,
          backgroundColor: '#5b3216',
          borderWidth: 2,
          borderColor: '#8a5428',
          padding: 9,
        }}
      >
        {/* riflesso sul bordo */}
        <View
          style={{
            position: 'absolute',
            top: 2,
            bottom: 2,
            left: 2,
            right: 2,
            borderRadius: 9999,
            borderWidth: 2,
            borderColor: 'rgba(255,220,170,0.18)',
          }}
        />
        <View
          style={{
            flex: 1,
            borderRadius: 9999,
            backgroundColor: '#0b5d3e',
            borderWidth: 2,
            borderColor: 'rgba(233,196,106,0.55)',
            overflow: 'hidden',
          }}
        >
          {/* luce sopra il centro del tavolo */}
          <View
            style={{
              position: 'absolute',
              top: '12%',
              bottom: '12%',
              left: '8%',
              right: '8%',
              borderRadius: 9999,
              backgroundColor: '#13804f',
              opacity: 0.6,
            }}
          />
          <View
            style={{
              position: 'absolute',
              top: '24%',
              bottom: '24%',
              left: '18%',
              right: '18%',
              borderRadius: 9999,
              backgroundColor: '#1a9460',
              opacity: 0.35,
            }}
          />
          {/* linea delle puntate */}
          <View
            style={{
              position: 'absolute',
              top: 18,
              bottom: 18,
              left: 18,
              right: 18,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.14)',
            }}
          />
        </View>
      </View>
    </>
  );
}

/**
 * Carta di un avversario: coperta finché non va mostrata, poi si gira (dopo `delay`).
 * `dimmed`: a showdown concluso, le mani che non hanno vinto si scuriscono.
 */
function RevealCard({ card, width, delay, dimmed }: { card?: FCard; width: number; delay: number; dimmed?: boolean }) {
  const f = useAnimFactor();
  const p = useSharedValue(0);
  useEffect(() => {
    if (card) p.value = withDelay(delay * f, withTiming(1, { duration: REVEAL.flip * f, easing: Easing.inOut(Easing.cubic) }));
    else p.value = 0;
  }, [card, delay, f, p]);
  const back = useAnimatedStyle(() => ({
    opacity: p.value < 0.5 ? 1 : 0,
    transform: [{ perspective: 600 }, { rotateY: `${p.value * 180}deg` }, { scale: 1 + 0.18 * Math.sin(Math.PI * p.value) }],
  }));
  const front = useAnimatedStyle(() => ({
    opacity: p.value >= 0.5 ? 1 : 0,
    transform: [{ perspective: 600 }, { rotateY: `${(p.value - 1) * 180}deg` }, { scale: 1 + 0.18 * Math.sin(Math.PI * p.value) }],
  }));
  return (
    <View style={{ width, height: Math.round(width * CARD_RATIO) }}>
      <Animated.View style={[StyleSheet.absoluteFill, back]}>
        <FrenchCard faceDown width={width} />
      </Animated.View>
      {card && (
        <Animated.View style={[StyleSheet.absoluteFill, front]}>
          <FrenchCard card={card} width={width} dimmed={dimmed} />
        </Animated.View>
      )}
    </View>
  );
}

/**
 * Posto di un avversario. `side`: colonna stretta ai lati (carte sopra, nome sotto);
 * altrimenti in alto, con le carte accanto al nome per occupare poco in altezza.
 */
function Seat({
  s,
  i,
  name,
  side,
  revealDelay,
  winnersShown,
}: {
  s: PokerState;
  i: number;
  name: string;
  side?: boolean;
  revealDelay: number;
  winnersShown: boolean;
}) {
  const f = useAnimFactor();
  const p = s.players[i];
  const active = s.phase === 'betting' && s.turn === i;
  const end = s.phase !== 'betting' ? s.lastHand : null;
  const shown = end?.shown.find((x) => x.player === i);
  const won = winnersShown && !!end?.winners.some((w) => w.player === i);
  const lost = winnersShown && !!shown && !won;
  // chi lascia butta le carte: escono scivolando verso il centro del tavolo
  const holding = !p.out && !p.folded;
  const cards = (
    <View style={{ height: Math.round(SEAT_CARD_W * CARD_RATIO * 1.1), flexDirection: 'row', alignItems: 'flex-end' }}>
      {holding &&
        [0, 1].map((k) => (
          <FlyIn
            key={`${s.handNo}-${k}`}
            from={TO_CENTER[i]}
            delay={k * 160}
            spin={false}
            exitTo={TO_CENTER[i]}
            exitDelay={k * 60}
            style={{ marginLeft: k ? -6 : 0 }}
          >
            <RevealCard card={shown?.hole[k]} width={SEAT_CARD_W} delay={revealDelay + k * 90} dimmed={lost} />
          </FlyIn>
        ))}
    </View>
  );
  const highlight = active || won;
  const label = (
    <View
      className="items-center rounded-2xl px-1.5 py-1"
      style={[
        side ? { width: SIDE_W } : { minWidth: 104 },
        {
          backgroundColor: highlight ? '#fbbf24' : 'rgba(0,0,0,0.6)',
          borderWidth: 1,
          borderColor: won ? '#fff7d6' : 'rgba(233,196,106,0.35)',
        },
      ]}
    >
      <View className="flex-row items-center gap-1">
        {s.dealer === i && <DealerButton />}
        <AppText className={`shrink text-xs font-bold ${highlight ? 'text-black' : 'text-white'}`} numberOfLines={1}>
          {name}
        </AppText>
      </View>
      {p.out ? (
        <AppText className="text-[11px] text-white/85" numberOfLines={1}>
          Eliminato
        </AppText>
      ) : (
        <View className="flex-row items-end gap-1">
          <ChipPile amount={p.chips} w={11} piles={2} />
          <AppText className={`text-[11px] font-semibold tabular-nums ${highlight ? 'text-black' : 'text-white/90'}`} numberOfLines={1}>
            {p.chips}
          </AppText>
        </View>
      )}
    </View>
  );
  // ultima azione (va a capo invece di tagliarsi, es. "Piccolo buio"); a fine mano il punto mostrato
  const info = shown ? (
    <Animated.View
      key={`${s.handNo}-hand`}
      entering={FadeIn.delay((revealDelay + REVEAL.flip) * f).duration(250 * f)}
      style={side ? { width: SIDE_W } : undefined}
    >
      <AppText className="text-center text-[11px] font-bold" style={{ color: won ? '#fde68a' : GOLD }} numberOfLines={2}>
        {shown.hand}
      </AppText>
    </Animated.View>
  ) : (
    <AppText
      className="text-center text-[11px] font-semibold text-amber-200"
      numberOfLines={2}
      style={side ? { width: SIDE_W } : undefined}
    >
      {p.folded && !p.out ? 'Lascia' : (p.lastAction ?? '')}
    </AppText>
  );
  const dim = p.folded || p.out ? 'opacity-60' : '';
  if (side) {
    return (
      <View className="items-center gap-1" style={{ width: SIDE_W }}>
        {cards}
        <View className={`items-center gap-0.5 ${dim}`}>
          {label}
          <View style={{ minHeight: 30 }}>{info}</View>
        </View>
        <BetChips amount={p.bet} />
      </View>
    );
  }
  return (
    <View className="items-center gap-0.5">
      <View className="flex-row items-center gap-2">
        {cards}
        <View className={dim}>{label}</View>
      </View>
      <View className={`flex-row items-center gap-2 ${dim}`} style={{ minHeight: 18 }}>
        {info}
      </View>
      <BetChips amount={p.bet} />
    </View>
  );
}

function DealerButton() {
  return (
    <View
      className="h-4 w-4 items-center justify-center rounded-full bg-white"
      style={{ borderWidth: 1, borderColor: '#94a3b8' }}
    >
      <AppText className="text-[9px] font-black text-black">D</AppText>
    </View>
  );
}

/** Al centro: il piatto con le fiches oppure, a fine mano, chi ha vinto. */
function CenterInfo({
  s,
  end,
  pot,
  names,
  winnersShown,
}: {
  s: PokerState;
  end: PokerHandResult | null;
  pot: number;
  names: string[];
  winnersShown: boolean;
}) {
  const f = useAnimFactor();
  const nextBlinds = handsToNextBlinds(s);
  if (end && winnersShown) {
    return (
      <Animated.View
        key={`${s.handNo}-win`}
        entering={FadeIn.duration(300 * f)}
        className="items-center rounded-2xl px-4 py-1.5"
        style={{ backgroundColor: '#fbbf24', borderWidth: 1, borderColor: '#fff7d6' }}
      >
        {end.winners.map((w) => (
          <AppText key={w.player} className="text-center text-sm font-extrabold text-black" numberOfLines={2}>
            {w.player === 0 ? 'Hai vinto' : `Vince ${names[w.player]}`} {w.amount}
            {w.hand ? ` · ${w.hand}` : ''}
          </AppText>
        ))}
      </Animated.View>
    );
  }
  return (
    <View className="items-center gap-1">
      <View className="flex-row items-end gap-2 rounded-full bg-black/40 px-3 py-1">
        <ChipPile amount={pot} w={16} piles={3} />
        <AppText className="text-sm font-bold text-white">Piatto {pot}</AppText>
      </View>
      <AppText className="text-[11px] text-white/80">
        {STREET_LABELS[s.street]} · bui {s.smallBlind}/{s.bigBlind}
        {nextBlinds === null ? '' : nextBlinds === 1 ? ' · salgono alla prossima mano' : ` · salgono tra ${nextBlinds} mani`}
      </AppText>
    </View>
  );
}

export function PokerTable({
  state: s,
  onMove,
  names = seatNames('texas'),
}: {
  state: PokerState;
  onMove: MoveHandler;
  names?: string[];
}) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const f = useAnimFactor();
  const me = s.players[0];
  const myTurn = s.phase === 'betting' && s.turn === 0;
  const call = myTurn ? toCall(s, 0) : 0;
  const pot = potSize(s);
  const maxTo = me.bet + me.chips;
  const minTo = Math.min(minRaiseTo(s), maxTo);
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(minTo);
  const [error, setError] = useState<string | null>(null);

  const end = s.phase !== 'betting' ? s.lastHand : null;
  const plan = revealPlan(s);
  const winnersShown = useElapsed(endKey(s), plan.winner * f);

  useEffect(() => {
    setRaising(false);
    setError(null);
  }, [s.turn, s.street, s.handNo]);

  const run = async (a: PokerAction) => {
    const err = await onMove({ kind: 'poker', action: a });
    setError(err);
    if (!err) setRaising(false);
  };

  const clamp = (v: number) => Math.max(minTo, Math.min(maxTo, Math.round(v / 5) * 5));
  const startRaise = () => {
    setAmount(clamp(Math.max(minTo, s.currentBet + pot * 0.5)));
    setRaising(true);
  };

  let status = '';
  if (error) status = error;
  else if (myTurn) status = call > 0 ? `Tocca a te: ${call} per vedere` : 'Tocca a te';
  else if (me.folded) status = 'Hai lasciato questa mano';
  else if (me.allIn && s.phase === 'betting') status = 'Sei all-in';
  else if (s.phase === 'betting') status = `Tocca a ${names[s.turn]}…`;
  else if (end?.showdown && !winnersShown) status = 'Si scoprono le carte…';

  const shownMine = end?.shown.find((x) => x.player === 0);
  const iWon = winnersShown && !!end?.winners.some((w) => w.player === 0);
  const iLost = winnersShown && !!shownMine && !iWon;

  // Le carte si adattano allo schermo: le comuni occupano lo spazio tra i due avversari ai lati
  // (senza sovrapporsi), la tua mano si rimpicciolisce sugli schermi bassi e mentre scegli il rilancio.
  const avail = Math.min(screenW, 520) - 24;
  const short = screenH < 760;
  const cardGap = 5;
  // spazio tra i due avversari ai lati
  const middle = avail - 2 * SIDE_W - 2 * 4;
  const boardW = Math.floor(Math.min(56, (middle - 4 * cardGap) / 5));
  const holeW = raising ? (short ? 50 : 58) : short ? 60 : 70;

  return (
    <View className="w-full flex-1">
      {/* tavolo: avversario di fronte, avversari ai lati e, in mezzo, carte comuni e piatto */}
      <View className="flex-1">
        <PokerFelt />
        <View className="items-center">
          <Seat s={s} i={2} name={names[2]} revealDelay={plan.delays[2] ?? 0} winnersShown={winnersShown} />
        </View>

        <View className="flex-1 flex-row items-center justify-between" style={{ gap: 4 }}>
          <Seat s={s} i={1} name={names[1]} side revealDelay={plan.delays[1] ?? 0} winnersShown={winnersShown} />
          <View className="flex-1 items-center justify-center gap-2">
            <View className="flex-row" style={{ gap: cardGap }}>
              {[0, 1, 2, 3, 4].map((k) =>
                s.board[k] ? (
                  <FlipIn key={s.board[k]} delay={(k < 3 ? k : 0) * 140} exitTo={BOARD_OUT} exitDelay={k * 50}>
                    <FrenchCard card={s.board[k]} width={boardW} />
                  </FlipIn>
                ) : (
                  <View
                    key={k}
                    style={{
                      width: boardW,
                      height: Math.round(boardW * CARD_RATIO),
                      borderRadius: Math.max(4, boardW * 0.1),
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.22)',
                      backgroundColor: 'rgba(0,0,0,0.12)',
                    }}
                  />
                ),
              )}
            </View>
            <CenterInfo s={s} end={end} pot={pot} names={names} winnersShown={winnersShown} />
            <AppText style={{ fontFamily: SERIF, color: GOLD_SOFT, letterSpacing: 3 }} className="text-[10px] font-bold">
              TEXAS HOLD&apos;EM
            </AppText>
          </View>
          <Seat s={s} i={3} name={names[3]} side revealDelay={plan.delays[3] ?? 0} winnersShown={winnersShown} />
        </View>
        {/* la tua puntata, davanti a te sul tavolo */}
        <View className="items-center pb-3">
          <BetChips amount={me.bet} />
        </View>
      </View>

      {/* la tua mano */}
      <View className="items-center gap-1.5 pt-1">
        <View className="flex-row gap-2" style={{ height: Math.round(holeW * CARD_RATIO) }}>
          {!me.folded &&
            !me.out &&
            me.hole.map((c, k) => (
              <FlyIn key={`${s.handNo}-${c}`} from={FROM_DECK_TO_HAND} delay={k * 160} exitTo={TO_CENTER[0]} exitDelay={k * 60}>
                <FrenchCard card={c} width={holeW} dimmed={iLost} />
              </FlyIn>
            ))}
        </View>
        <View
          className="flex-row items-center gap-2 rounded-full px-3 py-1"
          style={{
            backgroundColor: myTurn || iWon ? '#fbbf24' : 'rgba(0,0,0,0.45)',
            borderWidth: 1,
            borderColor: iWon ? '#fff7d6' : 'rgba(233,196,106,0.35)',
          }}
        >
          {s.dealer === 0 && <DealerButton />}
          <ChipPile amount={me.chips} w={14} piles={3} />
          <AppText className={`text-sm font-bold ${myTurn || iWon ? 'text-black' : 'text-white'}`} numberOfLines={1}>
            Tu · {me.chips} fiches
            {shownMine ? ` · ${shownMine.hand}` : ''}
          </AppText>
        </View>
      </View>

      <AppText className="py-1.5 text-center text-sm font-semibold text-white/90" numberOfLines={2}>
        {status}
      </AppText>

      {myTurn &&
        (raising ? (
          <View className="gap-2.5 pb-1">
            <View className="flex-row items-center gap-2">
              <PokerButton label="−" color="#334155" square onPress={() => setAmount((a) => clamp(a - s.bigBlind))} />
              <View className="flex-1 items-center">
                <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{amount}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>{amount >= maxTo ? 'All-in' : 'Rilancia a'}</Text>
              </View>
              <PokerButton label="+" color="#334155" square onPress={() => setAmount((a) => clamp(a + s.bigBlind))} />
            </View>
            <View className="flex-row gap-2">
              <PokerButton label="Min" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(minTo)} />
              <PokerButton label="½ piatto" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(clamp(s.currentBet + pot / 2))} />
              <PokerButton label="Piatto" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(clamp(s.currentBet + pot))} />
              <PokerButton label="All-in" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(maxTo)} />
            </View>
            <View className="flex-row gap-2">
              <PokerButton label="Annulla" icon="arrow-back" color="#475569" onPress={() => setRaising(false)} />
              <PokerButton
                label={amount >= maxTo ? 'All-in' : 'Rilancia'}
                sub={amount >= maxTo ? String(amount) : `a ${amount}`}
                icon="trending-up"
                color="#b45309"
                onPress={() => run({ type: 'raise', to: amount })}
              />
            </View>
          </View>
        ) : (
          <View className="flex-row gap-2.5 pb-1">
            <PokerButton label="Lascia" icon="close" color="#b91c1c" onPress={() => run({ type: 'fold' })} />
            <PokerButton
              label={call > 0 ? (call >= me.chips ? 'All-in' : 'Vedi') : 'Passa'}
              sub={call > 0 ? String(Math.min(call, me.chips)) : undefined}
              icon={call > 0 ? 'checkmark' : 'hand-right-outline'}
              color="#1d4ed8"
              onPress={() => run(call > 0 ? { type: 'call' } : { type: 'check' })}
            />
            {maxTo > s.currentBet && (
              <PokerButton label={s.currentBet ? 'Rilancia' : 'Punta'} icon="trending-up" color="#b45309" onPress={startRaise} />
            )}
          </View>
        ))}
    </View>
  );
}

/**
 * Pulsante del poker: grande, colorato, con icona; si abbassa un attimo quando lo premi.
 * (Lo stile sta sul riquadro interno: con NativeWind lo stile "a funzione" del Pressable viene ignorato.)
 */
function PokerButton({
  label,
  sub,
  color,
  onPress,
  small,
  square,
  icon,
}: {
  label: string;
  sub?: string;
  color: string;
  onPress: () => void;
  small?: boolean;
  square?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const height = square ? 60 : small ? 48 : 64;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label} ${sub}` : label}
      onPress={onPress}
      onPressIn={() => (scale.value = withTiming(0.94, { duration: 70 }))}
      onPressOut={() => (scale.value = withTiming(1, { duration: 120 }))}
      style={square ? { width: 64 } : { flex: 1 }}
    >
      <Animated.View
        style={[
          {
            height,
            borderRadius: 18,
            backgroundColor: color,
            borderWidth: 1.5,
            borderColor: 'rgba(255,255,255,0.22)',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 8,
          },
          anim,
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {icon && <Ionicons name={icon} size={small ? 18 : 22} color="#fff" />}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{ color: '#fff', fontWeight: '800', fontSize: square ? 30 : small ? 16 : 19, flexShrink: 1 }}
          >
            {label}
          </Text>
        </View>
        {sub && (
          <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.9)', fontWeight: '700', fontSize: 14 }}>
            {sub}
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
}
