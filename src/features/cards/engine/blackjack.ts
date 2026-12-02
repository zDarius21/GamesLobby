/**
 * Blackjack contro il banco, con le regole più diffuse nei casinò:
 * - sabot da 6 mazzi (8 al livello difficile), rimescolato quando ne resta un quarto;
 * - il blackjack paga 3 a 2, le altre vincite 1 a 1;
 * - il banco sta su tutti i 17 (al livello difficile chiede sul 17 "soft", cioè con un asso contato 11);
 * - con un asso o una carta da 10 scoperta il banco controlla subito se ha blackjack ("sbirciata"):
 *   se ce l'ha, si perde solo la puntata iniziale;
 * - assicurazione quando il banco mostra un asso: costa metà puntata e paga 2 a 1;
 * - raddoppio su qualsiasi coppia di carte, anche dopo aver diviso;
 * - divisione di due carte dello stesso valore fino a 4 mani; gli assi divisi ricevono una carta
 *   sola e non si dividono di nuovo; 21 dopo una divisione non è blackjack;
 * - resa (dopo la sbirciata) sulle prime due carte: si recupera metà puntata.
 * Logica pura e immutabile.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import type { AiLevel } from './deck';
import { FCard, fRank, newFrenchDeck } from './french';

/** Valori predefiniti (e del tavolo classico): 1000 fiches, obiettivo 2500, puntate da 10 a 500. */
export const BJ_START_CHIPS = 1000;
export const BJ_TARGET = 2500;
export const BJ_MIN_BET = 10;
export const BJ_MAX_BET = 500;
/** Fiches iniziali a scelta: da 100 a 50.000. */
export const BJ_MIN_START = 100;
export const BJ_MAX_START = 50000;
/** Obiettivo a scelta: fino a 150.000, oppure nessuno (0). */
export const BJ_MAX_TARGET = 150000;
/** Valori delle fiches, dalla più piccola. */
export const BJ_CHIP_VALUES = [10, 50, 100, 500, 1000, 5000, 10000];

/** Cifre "da tavolo" per i limiti delle puntate (tutte multipli di 10: 3 a 2 e metà puntata restano cifre tonde). */
const NICE = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
const niceFloor = (v: number) => NICE.filter((n) => n <= v).pop() ?? NICE[0];
const roundTo10 = (v: number) => Math.round(v / 10) * 10;

/** Fiches iniziali valide (tra 100 e 50.000, a multipli di 10). */
export const bjNormalizeStart = (v: number) => Math.min(BJ_MAX_START, Math.max(BJ_MIN_START, roundTo10(v || BJ_START_CHIPS)));

/** Obiettivo valido per quelle fiches iniziali: 0 = senza obiettivo, altrimenti più delle fiches iniziali e al massimo 150.000. */
export function bjNormalizeTarget(target: number, start: number): number {
  if (!target) return 0;
  return Math.min(BJ_MAX_TARGET, Math.max(roundTo10(target), start + 10));
}

/** Obiettivo proposto per delle fiches iniziali: due volte e mezzo (come 1000 → 2500), al massimo 150.000. */
export const bjDefaultTarget = (start: number) => Math.min(BJ_MAX_TARGET, roundTo10(start * 2.5));

/**
 * Limiti del tavolo: la puntata minima è circa l'1% delle fiches iniziali; la massima metà delle fiches iniziali
 * o, se l'obiettivo è lontano, un terzo della strada da fare (così 1000 → 2500 dà 10–500 come il tavolo classico).
 */
export function bjTableLimits(start: number, target: number): { min: number; max: number } {
  const min = niceFloor(start / 100);
  const base = target > 0 ? Math.max(start / 2, (target - start) / 3) : start / 2;
  const max = Math.max(min * 5, niceFloor(base));
  return { min, max };
}
/** Le puntate vanno a multipli di 10: così 3 a 2, assicurazione e resa sono sempre cifre tonde. */
export const BJ_BET_STEP = 10;
export const BJ_MAX_HANDS = 4;

export interface BjRules {
  decks: number;
  /** Il banco chiede sul 17 soft. */
  hitSoft17: boolean;
  /** Mostra il consiglio della strategia di base. */
  hints: boolean;
}

export function bjRulesFor(level: AiLevel): BjRules {
  if (level === 'hard') return { decks: 8, hitSoft17: true, hints: false };
  return { decks: 6, hitSoft17: false, hints: level === 'easy' };
}

export type BjResult = 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'surrender';

export interface BjHand {
  cards: FCard[];
  bet: number;
  doubled: boolean;
  /** Mano nata da una divisione (21 con due carte non è blackjack). */
  fromSplit: boolean;
  /** Assi divisi: una sola carta, niente altro. */
  splitAces: boolean;
  surrendered: boolean;
  done: boolean;
  result: BjResult | null;
  /** Fiches restituite a fine mano (puntata compresa). */
  payout: number;
}

export interface BjRoundResult {
  /** Guadagno (o perdita) netto della mano, assicurazione compresa. */
  net: number;
  dealerTotal: number;
  dealerBlackjack: boolean;
  dealerBust: boolean;
  /** Assicurazione: fiches restituite (0 se persa), null se non presa. */
  insurancePayout: number | null;
}

export type BjAction =
  | { type: 'deal'; bet: number }
  | { type: 'insurance'; take: boolean }
  | { type: 'hit' }
  | { type: 'stand' }
  | { type: 'double' }
  | { type: 'split' }
  | { type: 'surrender' }
  | { type: 'cashOut' };

export interface BlackjackState {
  kind: 'blackjack';
  game: 'blackjack';
  numPlayers: 1;
  phase: 'betting' | 'insurance' | 'playing' | 'dealer' | 'gameOver';
  rules: BjRules;
  /** Fiches del giocatore non ancora sul tavolo. */
  chips: number;
  /** Puntata proposta per la prossima mano (si ripete l'ultima). */
  bet: number;
  shoe: FCard[];
  shoeSize: number;
  shoeNo: number;
  /** Il sabot è stato appena rimescolato (da mostrare). */
  reshuffled: boolean;
  dealer: FCard[];
  /** La seconda carta del banco è ancora coperta. */
  holeHidden: boolean;
  hands: BjHand[];
  active: number;
  insurance: number;
  lastRound: BjRoundResult | null;
  cashedOut: boolean;
  handNo: number;
  /** Fiches (per riepiloghi e statistiche). */
  scores: number[];
  /** Obiettivo di fiches (0 = senza obiettivo: si gioca finché si lascia il tavolo o si resta senza fiches). */
  target: number;
  seed: number;
  /** Fiches iniziali (partite salvate prima di questa opzione: 1000). */
  startChips?: number;
  /** Puntata minima e massima del tavolo (partite salvate prima: 10 e 500). */
  betMin?: number;
  betMax?: number;
}

/** Fiches iniziali e limiti del tavolo di una partita. */
export function bjLimits(s: BlackjackState): { start: number; min: number; max: number } {
  return { start: s.startChips ?? BJ_START_CHIPS, min: s.betMin ?? BJ_MIN_BET, max: s.betMax ?? BJ_MAX_BET };
}

// ---------- Valori ----------

export const cardValue = (c: FCard): number => {
  const r = fRank(c);
  return r === 1 ? 11 : Math.min(r, 10);
};

/** Totale della mano: gli assi valgono 11 se non si sballa, altrimenti 1. `soft`: un asso conta 11. */
export function handTotal(cards: FCard[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (fRank(c) === 1) aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export const isNatural = (cards: FCard[]) => cards.length === 2 && handTotal(cards).total === 21;
const handIsBlackjack = (h: BjHand) => !h.fromSplit && isNatural(h.cards);

// ---------- Partita ----------

/** Opzioni della partita: fiches iniziali e obiettivo (0 = senza obiettivo). */
export interface BjOptions {
  startChips?: number;
  target?: number;
}

export function createBlackjackGame(seed: number, level: AiLevel = 'medium', options: BjOptions = {}): BlackjackState {
  const rules = bjRulesFor(level);
  const start = bjNormalizeStart(options.startChips ?? BJ_START_CHIPS);
  const target = options.target === undefined ? bjDefaultTarget(start) : bjNormalizeTarget(options.target, start);
  const limits = bjTableLimits(start, target);
  const base: BlackjackState = {
    kind: 'blackjack',
    game: 'blackjack',
    numPlayers: 1,
    phase: 'betting',
    rules,
    chips: start,
    // puntata proposta: circa il 5% delle fiches
    bet: Math.min(limits.max, Math.max(limits.min, niceFloor(start / 20))),
    shoe: [],
    shoeSize: rules.decks * 52,
    shoeNo: 0,
    reshuffled: false,
    dealer: [],
    holeHidden: false,
    hands: [],
    active: 0,
    insurance: 0,
    lastRound: null,
    cashedOut: false,
    handNo: 0,
    scores: [start],
    target,
    seed,
    startChips: start,
    betMin: limits.min,
    betMax: limits.max,
  };
  return newShoe(base);
}

function newShoe(s: BlackjackState): BlackjackState {
  const shoeNo = s.shoeNo + 1;
  const shoe = newFrenchDeck(mulberry32((s.seed + shoeNo * 104729) >>> 0), s.rules.decks);
  return { ...s, shoe, shoeSize: shoe.length, shoeNo };
}

/** Si rimescola quando nel sabot resta meno di un quarto delle carte (la "carta di taglio"). */
export const needsReshuffle = (s: BlackjackState) => s.shoe.length < s.shoeSize * 0.25;

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Pesca la prima carta del sabot (copia mutabile locale). */
function drawFrom(shoe: FCard[]): FCard {
  const c = shoe.shift();
  check(c, 'Il sabot è finito');
  return c;
}

/** Fiches puntate nella mano in corso (assicurazione compresa). */
export function onTable(s: BlackjackState): number {
  if (s.phase !== 'insurance' && s.phase !== 'playing' && s.phase !== 'dealer') return 0;
  return s.hands.reduce((a, h) => a + h.bet, 0) + s.insurance;
}

/** Puntata massima possibile adesso: il limite del tavolo, o meno se le fiches non bastano. */
export function maxBet(s: BlackjackState): number {
  return Math.min(bjLimits(s).max, Math.floor(s.chips / BJ_BET_STEP) * BJ_BET_STEP);
}

/** Puntata minima del tavolo. */
export const minBet = (s: BlackjackState) => bjLimits(s).min;

// ---------- Mosse ----------

export function canDouble(s: BlackjackState): boolean {
  const h = s.hands[s.active];
  return s.phase === 'playing' && !!h && h.cards.length === 2 && !h.splitAces && s.chips >= h.bet;
}

export function canSplit(s: BlackjackState): boolean {
  const h = s.hands[s.active];
  return (
    s.phase === 'playing' &&
    !!h &&
    h.cards.length === 2 &&
    cardValue(h.cards[0]) === cardValue(h.cards[1]) &&
    !h.splitAces &&
    s.hands.length < BJ_MAX_HANDS &&
    s.chips >= h.bet
  );
}

export function canSurrender(s: BlackjackState): boolean {
  const h = s.hands[s.active];
  return s.phase === 'playing' && s.hands.length === 1 && !!h && h.cards.length === 2 && !h.fromSplit;
}

/** Si può prendere l'assicurazione (servono fiches per metà puntata). */
export function canInsure(s: BlackjackState): boolean {
  return s.phase === 'insurance' && s.chips >= s.hands[0].bet / 2;
}

export function blackjackAct(s: BlackjackState, action: BjAction): BlackjackState {
  switch (action.type) {
    case 'deal':
      return deal(s, action.bet);
    case 'insurance': {
      check(s.phase === 'insurance', "Non è il momento dell'assicurazione");
      if (!action.take) return afterInsurance(s);
      check(canInsure(s), "Non hai abbastanza fiches per l'assicurazione");
      const amount = s.hands[0].bet / 2;
      return afterInsurance({ ...s, chips: s.chips - amount, insurance: amount });
    }
    case 'cashOut':
      check(s.phase === 'betting', 'Finisci prima la mano in corso');
      return { ...s, phase: 'gameOver', cashedOut: true, scores: [s.chips] };
    default:
      return play(s, action.type);
  }
}

function deal(s: BlackjackState, bet: number): BlackjackState {
  check(s.phase === 'betting', 'La mano è già in corso');
  check(Number.isInteger(bet) && bet % BJ_BET_STEP === 0, `La puntata va a multipli di ${BJ_BET_STEP}`);
  const { min, max } = bjLimits(s);
  check(bet >= min, `Puntata minima ${min}`);
  check(bet <= max, `Puntata massima ${max}`);
  check(bet <= s.chips, 'Non hai abbastanza fiches');
  let st = s;
  const reshuffled = needsReshuffle(st);
  if (reshuffled) st = newShoe(st);
  const shoe = st.shoe.slice();
  // ordine del casinò: giocatore, banco (scoperta), giocatore, banco (coperta)
  const p1 = drawFrom(shoe);
  const d1 = drawFrom(shoe);
  const p2 = drawFrom(shoe);
  const d2 = drawFrom(shoe);
  const hand: BjHand = {
    cards: [p1, p2],
    bet,
    doubled: false,
    fromSplit: false,
    splitAces: false,
    surrendered: false,
    done: false,
    result: null,
    payout: 0,
  };
  st = {
    ...st,
    shoe,
    reshuffled,
    chips: st.chips - bet,
    bet,
    dealer: [d1, d2],
    holeHidden: true,
    hands: [hand],
    active: 0,
    insurance: 0,
    lastRound: null,
    handNo: st.handNo + 1,
  };
  // Asso scoperto: prima si offre l'assicurazione (se ci sono fiches per pagarla).
  if (fRank(d1) === 1 && st.chips >= bet / 2) return { ...st, phase: 'insurance' };
  return afterInsurance(st);
}

/** Dopo l'eventuale assicurazione: sbirciata del banco e blackjack del giocatore. */
function afterInsurance(s: BlackjackState): BlackjackState {
  const upValue = cardValue(s.dealer[0]);
  const dealerBJ = isNatural(s.dealer);
  // Il banco controlla la carta coperta solo con asso o 10 scoperti (con le altre non può avere blackjack).
  if ((upValue === 11 || upValue === 10) && dealerBJ) return settle({ ...s, holeHidden: false });
  if (handIsBlackjack(s.hands[0])) return settle({ ...s, holeHidden: false });
  return { ...s, phase: 'playing', active: 0 };
}

function play(s: BlackjackState, type: 'hit' | 'stand' | 'double' | 'split' | 'surrender'): BlackjackState {
  check(s.phase === 'playing', 'Non è il momento di giocare');
  const shoe = s.shoe.slice();
  const hands = s.hands.map((h) => ({ ...h, cards: h.cards.slice() }));
  const h = hands[s.active];
  let chips = s.chips;
  switch (type) {
    case 'hit': {
      check(!h.splitAces, 'Con gli assi divisi si riceve una carta sola');
      h.cards.push(drawFrom(shoe));
      if (handTotal(h.cards).total >= 21) h.done = true; // sballato o 21: si passa oltre
      break;
    }
    case 'stand':
      h.done = true;
      break;
    case 'double': {
      check(canDouble(s), 'Puoi raddoppiare solo sulle prime due carte, con fiches sufficienti');
      chips -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(drawFrom(shoe));
      h.done = true;
      break;
    }
    case 'split': {
      check(canSplit(s), 'Puoi dividere solo due carte dello stesso valore (fino a 4 mani)');
      chips -= h.bet;
      const aces = fRank(h.cards[0]) === 1;
      const make = (c: FCard): BjHand => ({
        ...h,
        cards: [c],
        doubled: false,
        fromSplit: true,
        splitAces: aces,
        surrendered: false,
        done: false,
      });
      const first = make(h.cards[0]);
      const second = make(h.cards[1]);
      // la prima mano riceve subito la seconda carta; l'altra quando tocca a lei
      first.cards.push(drawFrom(shoe));
      if (aces || handTotal(first.cards).total === 21) first.done = true;
      hands.splice(s.active, 1, first, second);
      break;
    }
    case 'surrender':
      check(canSurrender(s), 'La resa è possibile solo sulle prime due carte, prima di qualsiasi altra mossa');
      h.surrendered = true;
      h.done = true;
      break;
  }
  return advance({ ...s, shoe, hands, chips });
}

/** Passa alla mano successiva ancora da giocare, oppure al banco. */
function advance(s: BlackjackState): BlackjackState {
  if (!s.hands[s.active].done) return s;
  const shoe = s.shoe.slice();
  const hands = s.hands.map((h) => ({ ...h, cards: h.cards.slice() }));
  for (let i = s.active + 1; i < hands.length; i++) {
    const h = hands[i];
    if (h.done) continue;
    if (h.cards.length === 1) {
      // mano nata da una divisione: riceve ora la seconda carta
      h.cards.push(drawFrom(shoe));
      if (h.splitAces || handTotal(h.cards).total === 21) {
        h.done = true;
        continue;
      }
    }
    return { ...s, shoe, hands, active: i };
  }
  const st: BlackjackState = { ...s, shoe, hands, holeHidden: false };
  // Se tutte le mani sono sballate o arrese il banco non pesca: scopre la carta e basta.
  const live = hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21);
  return live ? { ...st, phase: 'dealer' } : settle(st);
}

/** Il banco deve chiedere carta? (sotto 17; sul 17 soft solo se la regola lo prevede) */
export function dealerShouldHit(cards: FCard[], rules: BjRules): boolean {
  const { total, soft } = handTotal(cards);
  return total < 17 || (total === 17 && soft && rules.hitSoft17);
}

/** Turno del banco: una carta alla volta (per l'animazione), poi si pagano le mani. */
export function dealerStep(s: BlackjackState): BlackjackState {
  if (s.phase !== 'dealer') return s;
  if (!dealerShouldHit(s.dealer, s.rules)) return settle(s);
  const shoe = s.shoe.slice();
  const dealer = [...s.dealer, drawFrom(shoe)];
  return { ...s, shoe, dealer };
}

function settle(s: BlackjackState): BlackjackState {
  const dealerTotal = handTotal(s.dealer).total;
  const dealerBJ = isNatural(s.dealer);
  const dealerBust = dealerTotal > 21;
  let returned = 0;
  let staked = 0;
  const hands = s.hands.map((h) => {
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
      payout = dealerBJ ? h.bet : h.bet * 2.5; // 3 a 2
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
    return { ...h, result, payout, done: true };
  });
  let insurancePayout: number | null = null;
  if (s.insurance > 0) {
    insurancePayout = dealerBJ ? s.insurance * 3 : 0; // 2 a 1, più la posta
    returned += insurancePayout;
    staked += s.insurance;
  }
  const chips = s.chips + returned;
  const { min, max } = bjLimits(s);
  const over = chips < min || (s.target > 0 && chips >= s.target);
  // si ripropone la stessa puntata, se ci sono abbastanza fiches
  const bet = Math.max(min, Math.min(s.bet, max, Math.floor(chips / BJ_BET_STEP) * BJ_BET_STEP));
  return {
    ...s,
    hands,
    chips,
    bet,
    holeHidden: false,
    phase: over ? 'gameOver' : 'betting',
    scores: [chips],
    lastRound: { net: returned - staked, dealerTotal, dealerBlackjack: dealerBJ, dealerBust, insurancePayout },
  };
}

export function blackjackOutcome(s: BlackjackState): 'won' | 'lost' | 'draw' {
  const start = bjLimits(s).start;
  return s.chips > start ? 'won' : s.chips === start ? 'draw' : 'lost';
}

// ---------- Strategia di base (per i consigli) ----------

export type BjAdvice = 'hit' | 'stand' | 'double' | 'split' | 'surrender';

/**
 * Strategia di base per più mazzi, raddoppio dopo divisione e resa tardiva
 * (con le varianti per il banco che chiede sul 17 soft).
 */
export function basicStrategy(s: BlackjackState): BjAdvice | null {
  if (s.phase !== 'playing') return null;
  const h = s.hands[s.active];
  const up = cardValue(s.dealer[0]); // 2..11
  const { total, soft } = handTotal(h.cards);
  const h17 = s.rules.hitSoft17;
  const dbl = canDouble(s);
  const orHit = (want: boolean): BjAdvice => (want && dbl ? 'double' : 'hit');

  // Resa
  if (canSurrender(s) && !(cardValue(h.cards[0]) === 8 && cardValue(h.cards[1]) === 8)) {
    if (!soft && total === 16 && (up >= 9)) return 'surrender';
    if (!soft && total === 15 && (up === 10 || (h17 && up === 11))) return 'surrender';
    if (h17 && !soft && total === 17 && up === 11) return 'surrender';
  }

  // Coppie
  if (canSplit(s)) {
    const v = cardValue(h.cards[0]);
    const split =
      v === 11 ||
      v === 8 ||
      (v === 9 && up !== 7 && up !== 10 && up !== 11) ||
      (v === 7 && up <= 7) ||
      (v === 6 && up <= 6) ||
      (v === 4 && (up === 5 || up === 6)) ||
      ((v === 2 || v === 3) && up <= 7);
    if (split) return 'split';
  }

  if (soft && h.cards.length >= 2) {
    if (total >= 20) return 'stand';
    if (total === 19) return h17 && up === 6 && dbl ? 'double' : 'stand';
    if (total === 18) {
      if (up >= 9) return 'hit';
      if (up <= 6 && (up >= 3 || h17) && dbl) return 'double';
      return 'stand';
    }
    if (total === 17) return orHit(up >= 3 && up <= 6);
    if (total === 15 || total === 16) return orHit(up >= 4 && up <= 6);
    if (total >= 13) return orHit(up === 5 || up === 6); // 13-14
    return 'hit'; // soft 12: due assi che non si possono più dividere
  }

  if (total >= 17) return 'stand';
  if (total >= 13) return up <= 6 ? 'stand' : 'hit';
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  if (total === 11) return orHit(up <= 10 || h17);
  if (total === 10) return orHit(up <= 9);
  if (total === 9) return orHit(up >= 3 && up <= 6);
  return 'hit';
}
