/**
 * Blackjack online: un tavolo con 2-4 posti contro lo stesso banco e lo stesso sabot.
 * Ogni giro: tutti puntano (anche insieme), si distribuisce, poi i posti giocano uno alla volta (carta, stai,
 * raddoppia, dividi, resa), poi il banco pesca e si paga ognuno contro il banco.
 * Si parte con 1000 fiches; vince chi arriva per primo all'obiettivo o, dopo BJ_TABLE_MAX_ROUNDS mani o quando
 * restano tutti senza fiches, chi ne ha di più. Online non c'è l'assicurazione.
 * Le regole di gioco sono quelle del Blackjack da soli (blackjack.ts), con le stesse funzioni di supporto.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import {
  basicStrategy,
  BJ_BET_STEP,
  BJ_MAX_HANDS,
  BJ_START_CHIPS,
  BjHand,
  BjResult,
  BjRules,
  bjRulesFor,
  bjTableLimits,
  BlackjackState,
  cardValue,
  dealerShouldHit,
  handTotal,
  isNatural,
} from './blackjack';
import type { AiLevel } from './deck';
import { FCard, fRank, newFrenchDeck } from './french';

/** Obiettivi a scelta nelle stanze online (fiches da raggiungere, partendo da 1000). */
export const BJ_TABLE_GOALS = [2500, 5000, 10000];
/** Mani al massimo: poi vince chi ha più fiches. */
export const BJ_TABLE_MAX_ROUNDS = 30;

export interface BjSeat {
  chips: number;
  /** Puntata proposta per il prossimo giro (si ripete l'ultima). */
  bet: number;
  /** Ha già puntato in questo giro. */
  betPlaced: boolean;
  /** Mani dell'ultimo giro (restano visibili finché non si distribuisce di nuovo). */
  hands: BjHand[];
  active: number;
  /** Senza fiches a sufficienza: guarda la partita. */
  out: boolean;
  /** Vincita (o perdita) netta dell'ultimo giro; null se non ha giocato. */
  lastNet: number | null;
}

export interface BlackjackTableState {
  kind: 'bjtable';
  game: 'blackjack';
  numPlayers: number;
  phase: 'betting' | 'playing' | 'dealer' | 'gameOver';
  rules: BjRules;
  shoe: FCard[];
  shoeSize: number;
  shoeNo: number;
  reshuffled: boolean;
  dealer: FCard[];
  holeHidden: boolean;
  seats: BjSeat[];
  /** Posto che sta giocando (fase `playing`). */
  turn: number;
  handNo: number;
  /** Fiches di ogni posto. */
  scores: number[];
  target: number;
  startChips: number;
  betMin: number;
  betMax: number;
  seed: number;
  lastRound: { dealerTotal: number; dealerBlackjack: boolean; dealerBust: boolean } | null;
}

export type BjTableAction = { type: 'deal'; bet: number } | { type: 'hit' | 'stand' | 'double' | 'split' | 'surrender' };

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const newHand = (cards: FCard[], bet: number): BjHand => ({
  cards,
  bet,
  doubled: false,
  fromSplit: false,
  splitAces: false,
  surrendered: false,
  done: false,
  result: null,
  payout: 0,
});
const handIsBlackjack = (h: BjHand) => !h.fromSplit && isNatural(h.cards);

export function createBlackjackTable(seed: number, players: number, level: AiLevel = 'medium', goal?: number): BlackjackTableState {
  const n = Math.max(2, Math.min(4, players));
  const start = BJ_START_CHIPS;
  const target = goal && BJ_TABLE_GOALS.includes(goal) ? goal : BJ_TABLE_GOALS[0];
  const { min, max } = bjTableLimits(start, target);
  // online niente consigli: si gioca alla pari
  const rules = { ...bjRulesFor(level), hints: false };
  const s: BlackjackTableState = {
    kind: 'bjtable',
    game: 'blackjack',
    numPlayers: n,
    phase: 'betting',
    rules,
    shoe: [],
    shoeSize: rules.decks * 52,
    shoeNo: 0,
    reshuffled: false,
    dealer: [],
    holeHidden: false,
    seats: Array.from({ length: n }, () => ({ chips: start, bet: 50, betPlaced: false, hands: [], active: 0, out: false, lastNet: null })),
    turn: 0,
    handNo: 0,
    scores: new Array(n).fill(start),
    target,
    startChips: start,
    betMin: min,
    betMax: max,
    seed,
    lastRound: null,
  };
  return newShoe(s);
}

function newShoe(s: BlackjackTableState): BlackjackTableState {
  const shoeNo = s.shoeNo + 1;
  const shoe = newFrenchDeck(mulberry32((s.seed + shoeNo * 104729) >>> 0), s.rules.decks);
  return { ...s, shoe, shoeSize: shoe.length, shoeNo };
}

const cloneSeats = (seats: BjSeat[]) => seats.map((x) => ({ ...x, hands: x.hands.map((h) => ({ ...h, cards: h.cards.slice() })) }));

function draw(shoe: FCard[]): FCard {
  const c = shoe.shift();
  check(c, 'Il sabot è finito');
  return c;
}

/** Puntata più alta possibile per un posto adesso. */
export const seatMaxBet = (s: BlackjackTableState, seat: number) =>
  Math.min(s.betMax, Math.floor(s.seats[seat].chips / BJ_BET_STEP) * BJ_BET_STEP);

/** Chi deve ancora puntare in questo giro. */
export const waitingBets = (s: BlackjackTableState) =>
  s.phase === 'betting' ? s.seats.map((x, i) => (!x.out && !x.betPlaced ? i : -1)).filter((i) => i >= 0) : [];

export function blackjackTableAct(s: BlackjackTableState, seat: number, a: BjTableAction): BlackjackTableState {
  if (a.type === 'deal') return placeBet(s, seat, a.bet);
  return play(s, seat, a.type);
}

function placeBet(s: BlackjackTableState, seat: number, bet: number): BlackjackTableState {
  check(s.phase === 'betting', 'Il giro è già iniziato');
  const me = s.seats[seat];
  check(me && !me.out, 'Sei senza fiches');
  check(!me.betPlaced, 'Hai già puntato');
  check(Number.isInteger(bet) && bet % BJ_BET_STEP === 0, `La puntata va a multipli di ${BJ_BET_STEP}`);
  check(bet >= s.betMin, `Puntata minima ${s.betMin}`);
  check(bet <= s.betMax, `Puntata massima ${s.betMax}`);
  check(bet <= me.chips, 'Non hai abbastanza fiches');
  const seats = cloneSeats(s.seats);
  seats[seat] = { ...seats[seat], chips: me.chips - bet, bet, betPlaced: true };
  const next = { ...s, seats };
  return waitingBets(next).length ? next : deal(next);
}

/** Si distribuisce: due carte a ogni posto in gioco e al banco (una coperta). */
function deal(s0: BlackjackTableState): BlackjackTableState {
  let s = s0;
  const reshuffled = s.shoe.length < s.shoeSize * 0.25;
  if (reshuffled) s = newShoe(s);
  const shoe = s.shoe.slice();
  const seats = cloneSeats(s.seats);
  const playing = seats.map((x, i) => (x.betPlaced ? i : -1)).filter((i) => i >= 0);
  const first: Record<number, FCard> = {};
  for (const i of playing) first[i] = draw(shoe);
  const d1 = draw(shoe);
  for (const i of playing) seats[i] = { ...seats[i], hands: [newHand([first[i], draw(shoe)], seats[i].bet)], active: 0, lastNet: null };
  const d2 = draw(shoe);
  for (const x of seats) if (!x.betPlaced) x.hands = [];
  let st: BlackjackTableState = {
    ...s,
    shoe,
    seats,
    reshuffled,
    dealer: [d1, d2],
    holeHidden: true,
    handNo: s.handNo + 1,
    lastRound: null,
    phase: 'playing',
    turn: -1,
  };
  // Il banco controlla la carta coperta con asso o 10 scoperti: se ha blackjack il giro finisce subito.
  const up = cardValue(d1);
  if ((up === 11 || up === 10) && isNatural([d1, d2])) return settle({ ...st, holeHidden: false });
  // chi ha blackjack ha già finito
  for (const x of st.seats) if (x.hands[0] && handIsBlackjack(x.hands[0])) x.hands[0].done = true;
  st = nextTurn(st, -1);
  return st;
}

/** Passa al prossimo posto con una mano da giocare, oppure al banco. */
function nextTurn(s: BlackjackTableState, from: number): BlackjackTableState {
  const shoe = s.shoe.slice();
  const seats = cloneSeats(s.seats);
  for (let i = from + 1; i < seats.length; i++) {
    const x = seats[i];
    if (!x.betPlaced || x.hands.length === 0) continue;
    const idx = x.hands.findIndex((h) => !h.done);
    if (idx < 0) continue;
    const h = x.hands[idx];
    // mano nata da una divisione: riceve ora la seconda carta
    if (h.cards.length === 1) {
      h.cards.push(draw(shoe));
      if (h.splitAces || handTotal(h.cards).total === 21) {
        h.done = true;
        return nextTurn({ ...s, shoe, seats }, i - 1);
      }
    }
    seats[i] = { ...x, active: idx };
    return { ...s, shoe, seats, turn: i, phase: 'playing' };
  }
  const st: BlackjackTableState = { ...s, shoe, seats, turn: -1, holeHidden: false };
  // Il banco pesca solo se c'è almeno una mano ancora in gara (non sballata, arresa o già pagata col blackjack).
  const live = seats.some((x) => x.betPlaced && x.hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21 && !handIsBlackjack(h)));
  return live ? { ...st, phase: 'dealer' } : settle(st);
}

export function canSeatDouble(s: BlackjackTableState, seat: number): boolean {
  const x = s.seats[seat];
  const h = x?.hands[x.active];
  return s.phase === 'playing' && s.turn === seat && !!h && h.cards.length === 2 && !h.splitAces && x.chips >= h.bet;
}

export function canSeatSplit(s: BlackjackTableState, seat: number): boolean {
  const x = s.seats[seat];
  const h = x?.hands[x.active];
  return (
    s.phase === 'playing' &&
    s.turn === seat &&
    !!h &&
    h.cards.length === 2 &&
    cardValue(h.cards[0]) === cardValue(h.cards[1]) &&
    !h.splitAces &&
    x.hands.length < BJ_MAX_HANDS &&
    x.chips >= h.bet
  );
}

export function canSeatSurrender(s: BlackjackTableState, seat: number): boolean {
  const x = s.seats[seat];
  const h = x?.hands[x.active];
  return s.phase === 'playing' && s.turn === seat && x.hands.length === 1 && !!h && h.cards.length === 2 && !h.fromSplit;
}

function play(s: BlackjackTableState, seat: number, type: 'hit' | 'stand' | 'double' | 'split' | 'surrender'): BlackjackTableState {
  check(s.phase === 'playing' && s.turn === seat, 'Non è il tuo turno');
  const shoe = s.shoe.slice();
  const seats = cloneSeats(s.seats);
  const x = seats[seat];
  const h = x.hands[x.active];
  switch (type) {
    case 'hit':
      check(!h.splitAces, 'Con gli assi divisi si riceve una carta sola');
      h.cards.push(draw(shoe));
      if (handTotal(h.cards).total >= 21) h.done = true;
      break;
    case 'stand':
      h.done = true;
      break;
    case 'double':
      check(canSeatDouble(s, seat), 'Puoi raddoppiare solo sulle prime due carte, con fiches sufficienti');
      x.chips -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(draw(shoe));
      h.done = true;
      break;
    case 'split': {
      check(canSeatSplit(s, seat), 'Puoi dividere solo due carte dello stesso valore (fino a 4 mani)');
      x.chips -= h.bet;
      const aces = fRank(h.cards[0]) === 1;
      const make = (c: FCard): BjHand => ({ ...h, cards: [c], doubled: false, fromSplit: true, splitAces: aces, surrendered: false, done: false });
      const a = make(h.cards[0]);
      const b = make(h.cards[1]);
      a.cards.push(draw(shoe));
      if (aces || handTotal(a.cards).total === 21) a.done = true;
      x.hands.splice(x.active, 1, a, b);
      break;
    }
    case 'surrender':
      check(canSeatSurrender(s, seat), 'La resa è possibile solo sulle prime due carte, prima di qualsiasi altra mossa');
      h.surrendered = true;
      h.done = true;
      break;
  }
  // stessa persona, prossima mano da giocare (dopo una divisione) oppure il posto dopo
  return nextTurn({ ...s, shoe, seats }, seat - 1);
}

/** Turno del banco: una carta alla volta, poi si paga. */
export function tableDealerStep(s: BlackjackTableState): BlackjackTableState {
  if (s.phase !== 'dealer') return s;
  if (!dealerShouldHit(s.dealer, s.rules)) return settle(s);
  const shoe = s.shoe.slice();
  return { ...s, shoe, dealer: [...s.dealer, draw(shoe)] };
}

function settle(s: BlackjackTableState): BlackjackTableState {
  const dealerTotal = handTotal(s.dealer).total;
  const dealerBJ = isNatural(s.dealer);
  const dealerBust = dealerTotal > 21;
  const seats = s.seats.map((x) => {
    if (!x.betPlaced) return { ...x, lastNet: null };
    let returned = 0;
    let staked = 0;
    const hands = x.hands.map((h) => {
      staked += h.bet;
      const total = handTotal(h.cards).total;
      let result: BjResult;
      let payout = 0;
      if (h.surrendered) {
        result = 'surrender';
        payout = h.bet / 2;
      } else if (total > 21) {
        result = 'bust';
      } else if (handIsBlackjack(h)) {
        result = dealerBJ ? 'push' : 'blackjack';
        payout = dealerBJ ? h.bet : h.bet * 2.5;
      } else if (dealerBJ) {
        result = 'lose';
      } else if (dealerBust || total > dealerTotal) {
        result = 'win';
        payout = h.bet * 2;
      } else if (total === dealerTotal) {
        result = 'push';
        payout = h.bet;
      } else {
        result = 'lose';
      }
      returned += payout;
      return { ...h, cards: h.cards.slice(), result, payout, done: true };
    });
    const chips = x.chips + returned;
    const bet = Math.max(s.betMin, Math.min(x.bet, s.betMax, Math.floor(chips / BJ_BET_STEP) * BJ_BET_STEP));
    return { ...x, hands, chips, bet, betPlaced: false, out: chips < s.betMin, lastNet: returned - staked };
  });
  const scores = seats.map((x) => x.chips);
  const over =
    seats.every((x) => x.out) || (s.target > 0 && scores.some((c) => c >= s.target)) || s.handNo >= BJ_TABLE_MAX_ROUNDS;
  return {
    ...s,
    seats,
    scores,
    turn: -1,
    holeHidden: false,
    phase: over ? 'gameOver' : 'betting',
    lastRound: { dealerTotal, dealerBlackjack: dealerBJ, dealerBust },
  };
}

/** Risultato per il posto 0: vince chi ha più fiches (a pari merito è un pareggio). */
export function blackjackTableOutcome(s: BlackjackTableState): 'won' | 'lost' | 'draw' {
  const best = Math.max(...s.scores);
  if (s.scores[0] < best) return 'lost';
  return s.scores.filter((v) => v === best).length > 1 ? 'draw' : 'won';
}

/**
 * Mossa automatica: il banco, oppure il computer che deve muovere (punta 5 volte il minimo e gioca con la
 * strategia di base). Si chiama solo quando blackjackTableNeedsAuto lo chiede: nelle puntate tocca al primo
 * posto che deve ancora puntare, che in quel caso è del computer.
 */
export function blackjackTableAuto(s: BlackjackTableState): BlackjackTableState {
  if (s.phase === 'dealer') return tableDealerStep(s);
  if (s.phase === 'betting') {
    const seat = waitingBets(s)[0];
    if (seat === undefined) return s;
    const bet = Math.max(s.betMin, Math.min(s.betMin * 5, seatMaxBet(s, seat)));
    return placeBet(s, seat, bet);
  }
  if (s.phase === 'playing' && s.turn >= 0) {
    const x = s.seats[s.turn];
    // la strategia di base lavora su una partita da un posto solo: le si passa il punto di vista di questo posto
    const view = { phase: 'playing', hands: x.hands, active: x.active, dealer: s.dealer, rules: s.rules, chips: x.chips } as unknown as BlackjackState;
    const advice = basicStrategy(view) ?? 'stand';
    return play(s, s.turn, advice);
  }
  return s;
}

/**
 * Serve un passo automatico? (il banco, o un computer che deve puntare o giocare)
 * Nelle puntate si guarda il primo posto che deve ancora puntare: se è di una persona si aspetta lei,
 * e i computer dopo di lei puntano appena ha puntato.
 */
export function blackjackTableNeedsAuto(s: BlackjackTableState, isBot: (seat: number) => boolean): boolean {
  if (s.phase === 'dealer') return true;
  if (s.phase === 'betting') {
    const w = waitingBets(s);
    return w.length > 0 && isBot(w[0]);
  }
  return s.phase === 'playing' && s.turn >= 0 && isBot(s.turn);
}
