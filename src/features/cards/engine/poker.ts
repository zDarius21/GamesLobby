/**
 * Texas Hold'em No Limit, tu contro 3 giocatori automatici, 1000 fiches a testa.
 * Bui crescenti ogni 6 mani. Si va avanti finché resti senza fiches o le vinci tutte.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import { FCard, fRank, fSuit, newFrenchDeck } from './french';

export type Street = 'preflop' | 'flop' | 'turn' | 'river';

export interface PokerPlayer {
  chips: number;
  hole: FCard[];
  /** Puntata nel giro corrente. */
  bet: number;
  /** Totale messo nel piatto in questa mano. */
  total: number;
  folded: boolean;
  allIn: boolean;
  /** Eliminato (senza fiches). */
  out: boolean;
  acted: boolean;
  lastAction: string | null;
}

export interface PokerWinner {
  player: number;
  amount: number;
  hand: string;
}

export interface PokerHandResult {
  winners: PokerWinner[];
  /** Si è arrivati allo showdown (carte da mostrare). */
  showdown: boolean;
  board: FCard[];
  /** Carte di chi è arrivato in fondo, con il nome del punto. */
  shown: { player: number; hole: FCard[]; hand: string }[];
}

export type PokerAction = { type: 'fold' } | { type: 'check' } | { type: 'call' } | { type: 'raise'; to: number };

export interface PokerState {
  kind: 'poker';
  game: 'texas';
  numPlayers: number;
  players: PokerPlayer[];
  deck: FCard[];
  board: FCard[];
  street: Street;
  dealer: number;
  turn: number;
  currentBet: number;
  minRaise: number;
  smallBlind: number;
  bigBlind: number;
  phase: 'betting' | 'handOver' | 'gameOver';
  handNo: number;
  /** Fiches di ciascun giocatore (per i riepiloghi). */
  scores: number[];
  target: number;
  lastHand: PokerHandResult | null;
  seed: number;
  /** Fiches iniziali di ciascun giocatore (assente negli stati vecchi: 1000). */
  startChips?: number;
  /** Struttura dei bui scelta (assente negli stati vecchi: la vecchia tabella fissa). */
  blinds?: PokerBlinds;
}

/** Struttura dei bui. */
export interface PokerBlinds {
  /** Piccolo buio iniziale (il grande è sempre il doppio). */
  start: number;
  /** Aumento a ogni livello, in percentuale (0 = bui fissi). */
  increase: number;
  /** Ogni quante mani si sale di livello. */
  every: number;
}
export type PokerOptions = { blindStart?: number; blindIncrease?: number; blindEvery?: number };

export const START_CHIPS = 1000;
/** Fiches iniziali a scelta (predefinite: START_CHIPS). */
export const POKER_START_OPTIONS = [500, 1000, 2500, 5000, 10000];

/** 10000 → "10.000" */
export const fmtPokerChips = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** Vecchia tabella dei bui (per le partite iniziate prima che si potessero scegliere). */
const LEGACY_BLIND_LEVELS = [10, 20, 30, 50, 75, 100, 150, 200, 300, 500];

/** Piccolo buio iniziale a scelta, in percentuale delle fiches iniziali (1% = 10/20 con 1000 fiches). */
export const POKER_BLIND_PCTS = [0.5, 1, 2, 5];
/** Aumenti dei bui a ogni livello, in percentuale (0 = fissi, 100 = raddoppiano). */
export const POKER_BLIND_INCREASES = [0, 25, 50, 100];
/** Ogni quante mani possono salire i bui. */
export const POKER_BLIND_EVERY = [3, 6, 10, 15];
const DEFAULT_PCT = 1;
const DEFAULT_INCREASE = 50;
const DEFAULT_EVERY = 6;

/** Arrotonda un buio: intero, a multipli di 5 da 10 in su. */
const niceBlind = (v: number) => (v >= 10 ? Math.round(v / 5) * 5 : Math.max(1, Math.round(v)));

/** Piccoli bui iniziali possibili con queste fiches (nell'ordine di POKER_BLIND_PCTS). */
export const blindStartOptions = (startChips: number) => POKER_BLIND_PCTS.map((p) => niceBlind((startChips * p) / 100));

/** Bui scelti, riportati ai valori ammessi (quelli non previsti tornano ai predefiniti). */
export function normalizeBlinds(startChips: number, o: PokerOptions = {}): PokerBlinds {
  const starts = blindStartOptions(startChips);
  return {
    start: o.blindStart !== undefined && starts.includes(o.blindStart) ? o.blindStart : starts[POKER_BLIND_PCTS.indexOf(DEFAULT_PCT)],
    increase: o.blindIncrease !== undefined && POKER_BLIND_INCREASES.includes(o.blindIncrease) ? o.blindIncrease : DEFAULT_INCREASE,
    every: o.blindEvery !== undefined && POKER_BLIND_EVERY.includes(o.blindEvery) ? o.blindEvery : DEFAULT_EVERY,
  };
}

/**
 * Piccolo buio al livello dato: parte da `start` e a ogni livello cresce della percentuale scelta
 * (sempre di almeno 1, arrotondato), senza superare metà delle fiches in gioco.
 */
export function smallBlindAt(level: number, b: PokerBlinds, totalChips = Infinity): number {
  let sb = b.start;
  for (let l = 0; l < level && b.increase > 0; l++) sb = Math.max(sb + 1, niceBlind(sb * (1 + b.increase / 100)));
  return Math.min(sb, Math.max(1, Math.floor(totalChips / 2)));
}

/** Piccolo buio della mano `handNo` (contando da 1). */
function smallBlindOfHand(s: PokerState, handNo: number): number {
  if (!s.blinds) {
    const level = Math.min(LEGACY_BLIND_LEVELS.length - 1, Math.floor((handNo - 1) / 6));
    return LEGACY_BLIND_LEVELS[level];
  }
  return smallBlindAt(Math.floor((handNo - 1) / s.blinds.every), s.blinds, s.target);
}

/** Quante mani mancano prima che salgano i bui (null se sono fissi). */
export function handsToNextBlinds(s: PokerState): number | null {
  if (s.blinds ? s.blinds.increase === 0 : false) return null;
  const every = s.blinds?.every ?? 6;
  return every - ((s.handNo - 1) % every);
}

// ---------- Valutazione delle mani ----------

export const HAND_NAMES = [
  'Carta alta',
  'Coppia',
  'Doppia coppia',
  'Tris',
  'Scala',
  'Colore',
  'Full',
  'Poker',
  'Scala colore',
  'Scala reale',
];

const hr = (c: FCard) => (fRank(c) === 1 ? 14 : fRank(c));

function straightHigh(ranks: Set<number>): number {
  for (let h = 14; h >= 5; h--) {
    let ok = true;
    for (let k = 0; k < 5; k++) {
      const r = h - k === 1 ? 14 : h - k;
      if (!ranks.has(r)) {
        ok = false;
        break;
      }
    }
    if (ok) return h;
  }
  return 0;
}

const encode = (cat: number, kick: number[]) => {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 15 + (kick[i] ?? 0);
  return v;
};

/** Valuta la miglior mano di 5 carte tra 5–7: punteggio confrontabile e categoria. */
export function evaluate(cards: FCard[]): { score: number; cat: number } {
  const bySuit = new Map<string, number[]>();
  const counts = new Map<number, number>();
  for (const c of cards) {
    const r = hr(c);
    counts.set(r, (counts.get(r) ?? 0) + 1);
    const arr = bySuit.get(fSuit(c)) ?? [];
    arr.push(r);
    bySuit.set(fSuit(c), arr);
  }
  let flush: number[] | null = null;
  for (const arr of bySuit.values()) if (arr.length >= 5) flush = arr.sort((a, b) => b - a);
  if (flush) {
    const sf = straightHigh(new Set(flush));
    if (sf) return { score: encode(sf === 14 ? 9 : 8, [sf]), cat: sf === 14 ? 9 : 8 };
  }
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const ranksDesc = [...counts.keys()].sort((a, b) => b - a);
  const kickers = (exclude: number[], n: number) => ranksDesc.filter((r) => !exclude.includes(r)).slice(0, n);
  const [g1, g2] = groups;
  if (g1[1] === 4) return { score: encode(7, [g1[0], ...kickers([g1[0]], 1)]), cat: 7 };
  if (g1[1] === 3 && g2 && g2[1] >= 2) return { score: encode(6, [g1[0], g2[0]]), cat: 6 };
  if (flush) return { score: encode(5, flush.slice(0, 5)), cat: 5 };
  const st = straightHigh(new Set(ranksDesc));
  if (st) return { score: encode(4, [st]), cat: 4 };
  if (g1[1] === 3) return { score: encode(3, [g1[0], ...kickers([g1[0]], 2)]), cat: 3 };
  if (g1[1] === 2 && g2 && g2[1] === 2) {
    return { score: encode(2, [g1[0], g2[0], ...kickers([g1[0], g2[0]], 1)]), cat: 2 };
  }
  if (g1[1] === 2) return { score: encode(1, [g1[0], ...kickers([g1[0]], 3)]), cat: 1 };
  return { score: encode(0, ranksDesc.slice(0, 5)), cat: 0 };
}

// ---------- Partita ----------

export function createPokerGame(seed: number, startChips: number = START_CHIPS, options: PokerOptions = {}): PokerState {
  const numPlayers = 4;
  const start = POKER_START_OPTIONS.includes(startChips) ? startChips : START_CHIPS;
  const blinds = normalizeBlinds(start, options);
  const players: PokerPlayer[] = Array.from({ length: numPlayers }, () => ({
    chips: start,
    hole: [],
    bet: 0,
    total: 0,
    folded: false,
    allIn: false,
    out: false,
    acted: false,
    lastAction: null,
  }));
  return startHand({
    kind: 'poker',
    game: 'texas',
    numPlayers,
    players,
    deck: [],
    board: [],
    street: 'preflop',
    dealer: Math.floor(mulberry32(seed)() * numPlayers),
    turn: 0,
    currentBet: 0,
    minRaise: 0,
    smallBlind: 5,
    bigBlind: 10,
    phase: 'betting',
    handNo: 0,
    scores: players.map((p) => p.chips),
    target: start * numPlayers,
    lastHand: null,
    seed,
    startChips: start,
    blinds,
  });
}

/** Prossimo giocatore ancora in partita (non eliminato) dopo `from`. */
function nextIn(s: PokerState, from: number, pred: (p: PokerPlayer) => boolean): number {
  for (let k = 1; k <= s.numPlayers; k++) {
    const i = (from + k) % s.numPlayers;
    if (pred(s.players[i])) return i;
  }
  return -1;
}
const alive = (p: PokerPlayer) => !p.out;
const canAct = (p: PokerPlayer) => !p.out && !p.folded && !p.allIn;

function startHand(s: PokerState): PokerState {
  const handNo = s.handNo + 1;
  const smallBlind = smallBlindOfHand(s, handNo);
  const bigBlind = smallBlind * 2;
  const deck = newFrenchDeck(mulberry32((s.seed + handNo * 7919) >>> 0));
  const players = s.players.map((p) => ({
    ...p,
    hole: [] as FCard[],
    bet: 0,
    total: 0,
    folded: p.out,
    allIn: false,
    acted: false,
    lastAction: null,
  }));
  let st: PokerState = { ...s, players, deck, board: [], street: 'preflop', handNo, smallBlind, bigBlind, lastHand: null };
  for (let round = 0; round < 2; round++)
    for (let i = 0; i < st.numPlayers; i++) {
      const p = (st.dealer + 1 + i) % st.numPlayers;
      if (!players[p].out) players[p].hole.push(st.deck.pop()!);
    }
  const active = players.filter(alive).length;
  const sb = active === 2 ? st.dealer : nextIn(st, st.dealer, alive);
  const bb = nextIn(st, sb, alive);
  post(st, sb, smallBlind, 'Piccolo buio');
  post(st, bb, bigBlind, 'Grande buio');
  st = { ...st, currentBet: bigBlind, minRaise: bigBlind, phase: 'betting' };
  st.turn = nextIn(st, bb, canAct);
  return st.turn === -1 || needsNoAction(st) ? runOut(st) : st;
}

function post(s: PokerState, p: number, amount: number, label: string) {
  const pl = s.players[p];
  const a = Math.min(amount, pl.chips);
  pl.chips -= a;
  pl.bet += a;
  pl.total += a;
  if (pl.chips === 0) pl.allIn = true;
  pl.lastAction = label;
}

/** Nessuno deve più decidere (tutti all-in tranne al massimo uno già pari). */
function needsNoAction(s: PokerState): boolean {
  const actors = s.players.filter(canAct);
  if (actors.length === 0) return true;
  return actors.length === 1 && actors[0].bet >= s.currentBet;
}

export function toCall(s: PokerState, p: number): number {
  return Math.min(s.currentBet - s.players[p].bet, s.players[p].chips);
}

export function potSize(s: PokerState): number {
  return s.players.reduce((a, p) => a + p.total, 0);
}

export function minRaiseTo(s: PokerState): number {
  return s.currentBet + s.minRaise;
}

export function pokerAct(s: PokerState, p: number, action: PokerAction): PokerState {
  if (s.phase !== 'betting' || s.turn !== p) throw new Error('Non è il tuo turno');
  const players = s.players.map((x) => ({ ...x, hole: x.hole }));
  const me = players[p];
  let { currentBet, minRaise } = s;
  const owe = s.currentBet - me.bet;
  switch (action.type) {
    case 'fold':
      me.folded = true;
      me.lastAction = 'Lascia';
      break;
    case 'check':
      if (owe > 0) throw new Error('Non puoi passare: devi vedere o lasciare');
      me.lastAction = 'Passa';
      break;
    case 'call': {
      const a = Math.min(owe, me.chips);
      me.chips -= a;
      me.bet += a;
      me.total += a;
      if (me.chips === 0) me.allIn = true;
      me.lastAction = me.allIn ? 'All-in' : a === 0 ? 'Passa' : `Vede ${a}`;
      break;
    }
    case 'raise': {
      const maxTo = me.bet + me.chips;
      const to = Math.min(action.to, maxTo);
      if (to <= currentBet) throw new Error('Il rilancio deve superare la puntata');
      if (to < currentBet + minRaise && to < maxTo) throw new Error(`Rilancio minimo: ${currentBet + minRaise}`);
      const a = to - me.bet;
      me.chips -= a;
      me.bet = to;
      me.total += a;
      if (me.chips === 0) me.allIn = true;
      if (to - currentBet >= minRaise) minRaise = to - currentBet;
      currentBet = to;
      // tutti gli altri devono rispondere al rilancio
      players.forEach((x, i) => {
        if (i !== p) x.acted = false;
      });
      me.lastAction = me.allIn ? 'All-in' : s.currentBet === 0 ? `Punta ${to}` : `Rilancia a ${to}`;
      break;
    }
  }
  me.acted = true;
  let st: PokerState = { ...s, players, currentBet, minRaise };

  // Resta un solo giocatore: vince il piatto senza mostrare le carte.
  const inHand = players.filter((x) => !x.folded && !x.out);
  if (inHand.length === 1) return finish(st, false);

  const roundDone = players.every((x) => !canAct(x) || (x.acted && x.bet === currentBet));
  if (!roundDone) {
    st.turn = nextIn(st, p, canAct);
    return st;
  }
  return nextStreet(st);
}

function nextStreet(s: PokerState): PokerState {
  const players = s.players.map((x) => ({ ...x, bet: 0, acted: false }));
  const deck = s.deck.slice();
  const board = s.board.slice();
  const order: Street[] = ['preflop', 'flop', 'turn', 'river'];
  const idx = order.indexOf(s.street);
  if (idx === 3) return finish({ ...s, players }, true);
  const street = order[idx + 1];
  const n = street === 'flop' ? 3 : 1;
  for (let i = 0; i < n; i++) board.push(deck.pop()!);
  let st: PokerState = { ...s, players, deck, board, street, currentBet: 0, minRaise: s.bigBlind };
  if (needsNoAction(st)) return runOut(st);
  st = { ...st, turn: nextIn(st, st.dealer, canAct) };
  return st;
}

/** Nessuno può più puntare: si scoprono tutte le carte comuni. */
function runOut(s: PokerState): PokerState {
  const deck = s.deck.slice();
  const board = s.board.slice();
  while (board.length < 5) board.push(deck.pop()!);
  return finish({ ...s, deck, board, players: s.players.map((x) => ({ ...x, bet: 0 })) }, true);
}

function finish(s: PokerState, showdown: boolean): PokerState {
  const players = s.players.map((x) => ({ ...x }));
  const contenders = players.map((x, i) => ({ x, i })).filter(({ x }) => !x.folded && !x.out);
  const winnings = new Array(s.numPlayers).fill(0);
  const handName = new Array<string>(s.numPlayers).fill('');
  const scores = new Map<number, number>();
  if (showdown) {
    for (const { x, i } of contenders) {
      const e = evaluate([...x.hole, ...s.board]);
      scores.set(i, e.score);
      handName[i] = HAND_NAMES[e.cat];
    }
  }
  // Piatti laterali: a strati secondo quanto ha messo ciascuno.
  const levels = [...new Set(players.map((x) => x.total).filter((t) => t > 0))].sort((a, b) => a - b);
  let prev = 0;
  for (const lv of levels) {
    const layer = players.reduce((a, x) => a + Math.max(0, Math.min(x.total, lv) - prev), 0);
    const eligible = contenders.filter(({ x }) => x.total >= lv).map(({ i }) => i);
    prev = lv;
    if (!layer) continue;
    let winners: number[];
    if (eligible.length === 0) {
      // nessuno da premiare a questo livello (tutti hanno lasciato): torna all'ultimo rimasto
      winners = contenders.map(({ i }) => i);
    } else if (!showdown) {
      winners = eligible;
    } else {
      const best = Math.max(...eligible.map((i) => scores.get(i)!));
      winners = eligible.filter((i) => scores.get(i) === best);
    }
    const share = Math.floor(layer / winners.length);
    let rest = layer - share * winners.length;
    // il resto va al primo vincitore dopo il mazziere
    const ordered = winners.slice().sort((a, b) => ((a - s.dealer - 1 + 8) % 4) - ((b - s.dealer - 1 + 8) % 4));
    for (const w of ordered) {
      winnings[w] += share + (rest > 0 ? 1 : 0);
      if (rest > 0) rest--;
    }
  }
  players.forEach((x, i) => {
    x.chips += winnings[i];
    x.bet = 0;
    if (x.chips === 0) x.out = true;
  });
  const lastHand: PokerHandResult = {
    winners: winnings
      .map((amount, player) => ({ player, amount, hand: handName[player] }))
      .filter((w) => w.amount > 0),
    showdown,
    board: s.board,
    shown: showdown ? contenders.map(({ x, i }) => ({ player: i, hole: x.hole, hand: handName[i] })) : [],
  };
  const over = players[0].out || players.filter(alive).length === 1;
  return {
    ...s,
    players,
    scores: players.map((x) => x.chips),
    lastHand,
    phase: over ? 'gameOver' : 'handOver',
    turn: -1,
  };
}

export function nextPokerHand(s: PokerState): PokerState {
  if (s.phase !== 'handOver') return s;
  return startHand({ ...s, dealer: nextIn(s, s.dealer, alive) });
}

export function pokerOutcome(s: PokerState): 'won' | 'lost' | 'draw' {
  return s.players[0].out ? 'lost' : 'won';
}

// ---------- Probabilità di vittoria (Monte Carlo) ----------

export function estimateEquity(s: PokerState, p: number, iterations: number, rng: () => number): number {
  const me = s.players[p];
  const opponents = s.players.map((x, i) => i).filter((i) => i !== p && !s.players[i].folded && !s.players[i].out);
  if (opponents.length === 0) return 1;
  const known = new Set([...me.hole, ...s.board]);
  const pool = newFrenchDeck(() => 0.5).filter((c) => !known.has(c));
  let wins = 0;
  for (let it = 0; it < iterations; it++) {
    // mescolamento parziale di quanto serve
    const need = opponents.length * 2 + (5 - s.board.length);
    const deck = pool.slice();
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rng() * (deck.length - i));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const board = [...s.board, ...deck.slice(opponents.length * 2, need)];
    const mine = evaluate([...me.hole, ...board]).score;
    let best = 0;
    for (let k = 0; k < opponents.length; k++) {
      const sc = evaluate([deck[k * 2], deck[k * 2 + 1], ...board]).score;
      if (sc > best) best = sc;
    }
    if (mine > best) wins += 1;
    else if (mine === best) wins += 0.5;
  }
  return wins / iterations;
}
