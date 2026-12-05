/**
 * Burraco: 2 mazzi francesi + 4 jolly (108 carte), in due oppure in quattro a coppie (compagno di fronte).
 * Si ricevono 11 carte; altre due mani da 11 carte coperte sono i pozzetti, uno per squadra.
 * A ogni turno si pesca una carta dal mazzo oppure si prendono tutti gli scarti, poi si calano combinazioni
 * (scale dello stesso seme o carte dello stesso valore, almeno 3 carte, al massimo una matta) o si attaccano
 * carte a quelle della propria squadra, e infine si scarta.
 * Matte: jolly e pinelle (i 2). Un 2 nella scala del suo seme, al suo posto, è una carta normale.
 * Chi finisce le carte prende il pozzetto della squadra; per chiudere serve il pozzetto già preso e almeno un
 * burraco (combinazione di 7 carte o più) e si chiude scartando l'ultima carta.
 * La smazzata finisce anche quando nel mazzo restano 2 carte. Vince la squadra che arriva per prima all'obiettivo.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import { FCard, FRENCH_SUITS, fCardName, fRank, fSuit, isJoker, newFrenchDeck } from './french';

export type BurracoMeldKind = 'set' | 'run';

export interface BurracoMeld {
  id: number;
  /** Squadra (0 o 1: posti pari e dispari). */
  team: number;
  kind: BurracoMeldKind;
  /** Carte in ordine di visualizzazione (la matta al posto che occupa). */
  cards: FCard[];
}

export interface BurracoMeldInfo {
  kind: BurracoMeldKind;
  cards: FCard[];
  /** La carta che fa da matta (null: combinazione senza matte). */
  wild: FCard | null;
}

export interface BurracoHandResult {
  /** Squadra che ha chiuso (-1: mazzo finito, nessuno ha chiuso). */
  closer: number;
  /** Per squadra: valore delle carte calate. */
  melded: number[];
  /** Per squadra: burraco puliti e sporchi. */
  burraco: { clean: number; dirty: number }[];
  /** Per squadra: premio dei burraco (200 pulito, 100 sporco). */
  bonus: number[];
  /** Per squadra: valore delle carte rimaste in mano (si toglie). */
  inHand: number[];
  /** Per squadra: -100 se il pozzetto non è stato preso. */
  pozzetto: number[];
  /** Per squadra: 100 a chi ha chiuso. */
  closing: number[];
  /** Per squadra: punti della smazzata. */
  points: number[];
}

export interface BurracoState {
  kind: 'burraco';
  game: 'burraco';
  numPlayers: number;
  hands: FCard[][];
  stock: FCard[];
  /** Scarti: tutti visibili, si prendono tutti insieme. */
  discard: FCard[];
  /** Pozzetto di ogni squadra (vuoto quando è stato preso). */
  pozzetti: FCard[][];
  /** Per squadra: chi ha preso il pozzetto (-1: non ancora). */
  pozzettoBy: number[];
  melds: BurracoMeld[];
  nextMeldId: number;
  turn: number;
  phase: 'draw' | 'play' | 'handOver' | 'gameOver';
  /** Ultima cosa fatta, da mostrare: «pesca dal mazzo», «prende 4 carte dagli scarti»… */
  lastAction: { player: number; text: string } | null;
  /** Carte appena prese dagli scarti (le vedono tutti), per evidenziarle nella mano. */
  lastTake: { player: number; cards: FCard[] } | null;
  dealer: number;
  handNo: number;
  /** Punti per squadra. */
  scores: number[];
  target: number;
  lastHand: BurracoHandResult | null;
  seed: number;
}

export const BURRACO_HAND = 11;
/** Lunghezze di partita a scelta (punti da raggiungere). */
export const BURRACO_GOALS = [2005, 1505, 1005];
export const BURRACO_BONUS = { clean: 200, dirty: 100 };
export const CLOSING_BONUS = 100;
export const POZZETTO_PENALTY = 100;
/** Con queste carte (o meno) nel mazzo la smazzata finisce. */
export const STOCK_END = 2;

export const burracoTeam = (p: number) => p % 2;

// ---------- Carte e combinazioni ----------

/** Matta: jolly o pinella (2). */
export const isWild = (c: FCard) => isJoker(c) || fRank(c) === 2;

/** Valore di una carta: jolly 30, pinella 20, asso 15, dall'8 al re 10, dal 3 al 7 5. */
export function burracoValue(c: FCard): number {
  if (isJoker(c)) return 30;
  const r = fRank(c);
  if (r === 2) return 20;
  if (r === 1) return 15;
  return r >= 8 ? 10 : 5;
}

export const cardsValue = (cards: FCard[]) => cards.reduce((a, c) => a + burracoValue(c), 0);

const SUIT_ORDER = ['H', 'D', 'C', 'S'];

function asSet(cards: FCard[]): BurracoMeldInfo | null {
  const wilds = cards.filter(isWild);
  const nat = cards.filter((c) => !isWild(c));
  if (wilds.length > 1 || nat.length < 2) return null;
  const r = fRank(nat[0]);
  if (!nat.every((c) => fRank(c) === r)) return null;
  const sorted = nat.slice().sort((a, b) => SUIT_ORDER.indexOf(fSuit(a)) - SUIT_ORDER.indexOf(fSuit(b)) || a.localeCompare(b));
  return { kind: 'set', cards: [...sorted, ...wilds], wild: wilds[0] ?? null };
}

/** Mette in fila le carte naturali di una scala (stesso seme) con al più una matta. */
function placeRun(nat: FCard[], wild: FCard | null): FCard[] | null {
  const aces = nat.filter((c) => fRank(c) === 1);
  if (aces.length > 2) return null;
  // ogni asso può stare in fondo (dopo il re, posizione 14) o in cima (prima del 2, posizione 1)
  for (let mask = 0; mask < 1 << aces.length; mask++) {
    const pos = nat.map((c) => {
      if (fRank(c) !== 1) return fRank(c);
      return mask & (1 << aces.indexOf(c)) ? 14 : 1;
    });
    if (new Set(pos).size !== pos.length) continue;
    const min = Math.min(...pos);
    const max = Math.max(...pos);
    const gaps = max - min + 1 - nat.length;
    if (gaps > (wild ? 1 : 0)) continue;
    const byPos = new Map(nat.map((c, i) => [pos[i], c]));
    let lo = min;
    let hi = max;
    if (wild && gaps === 0) {
      // la matta si mette in fondo alla scala (o in cima, se la scala arriva già all'asso)
      if (hi < 14) hi++;
      else if (lo > 1) lo--;
      else continue;
    }
    const out: FCard[] = [];
    for (let p = lo; p <= hi; p++) out.push(byPos.get(p) ?? wild!);
    return out;
  }
  return null;
}

function asRun(cards: FCard[]): BurracoMeldInfo | null {
  if (cards.length > 14) return null;
  const jokers = cards.filter(isJoker);
  if (jokers.length > 1) return null;
  // prima senza matte (un 2 dello stesso seme al suo posto è naturale), poi provando ogni matta possibile
  const choices: (FCard | null)[] = jokers.length ? [jokers[0]] : [null, ...cards.filter((c) => fRank(c) === 2)];
  for (const wild of choices) {
    const nat = cards.filter((c) => c !== wild);
    if (nat.length < 2 || nat.some(isJoker)) continue;
    const suit = fSuit(nat[0]);
    if (!nat.every((c) => fSuit(c) === suit)) continue;
    const ordered = placeRun(nat, wild);
    if (ordered) return { kind: 'run', cards: ordered, wild };
  }
  return null;
}

/**
 * Verifica una combinazione: scala (stesso seme, consecutive; l'asso prima del 2 o dopo il re) o carte dello
 * stesso valore (semi qualsiasi), almeno 3 carte e al massimo una matta. `kind` obbliga il tipo (per attaccare).
 */
export function analyzeBurracoMeld(cards: FCard[], kind?: BurracoMeldKind): BurracoMeldInfo | null {
  if (cards.length < 3 || new Set(cards).size !== cards.length) return null;
  if (kind !== 'run') {
    const set = asSet(cards);
    if (set) return set;
  }
  return kind === 'set' ? null : asRun(cards);
}

/** Burraco: combinazione di almeno 7 carte. Pulito se senza matte. */
export const isBurraco = (m: { cards: FCard[] }) => m.cards.length >= 7;
export function isCleanMeld(m: { cards: FCard[]; kind: BurracoMeldKind }): boolean {
  return analyzeBurracoMeld(m.cards, m.kind)?.wild === null;
}

export const teamHasBurraco = (s: BurracoState, team: number) => s.melds.some((m) => m.team === team && isBurraco(m));

// ---------- Creazione ----------

export function createBurracoGame(seed: number, players = 2, target = BURRACO_GOALS[0]): BurracoState {
  const n = players === 4 ? 4 : 2;
  return deal({
    kind: 'burraco',
    game: 'burraco',
    numPlayers: n,
    hands: [],
    stock: [],
    discard: [],
    pozzetti: [[], []],
    pozzettoBy: [-1, -1],
    melds: [],
    nextMeldId: 1,
    turn: 0,
    phase: 'draw',
    lastAction: null,
    lastTake: null,
    dealer: Math.floor(mulberry32(seed)() * n),
    handNo: 0,
    scores: [0, 0],
    target: BURRACO_GOALS.includes(target) ? target : BURRACO_GOALS[0],
    lastHand: null,
    seed,
  });
}

function deal(s: BurracoState): BurracoState {
  const handNo = s.handNo + 1;
  const deck = newFrenchDeck(mulberry32((s.seed + handNo * 7919) >>> 0), 2, 4);
  const n = s.numPlayers;
  const hands = Array.from({ length: n }, (_, p) => deck.slice(p * BURRACO_HAND, (p + 1) * BURRACO_HAND));
  let k = n * BURRACO_HAND;
  const pozzetti = [deck.slice(k, k + BURRACO_HAND), deck.slice(k + BURRACO_HAND, k + 2 * BURRACO_HAND)];
  k += 2 * BURRACO_HAND;
  return {
    ...s,
    hands,
    pozzetti,
    pozzettoBy: [-1, -1],
    discard: [deck[k]],
    stock: deck.slice(k + 1),
    melds: [],
    turn: (s.dealer + 1) % n,
    phase: 'draw',
    lastAction: null,
    lastTake: null,
    handNo,
  };
}

// ---------- Azioni ----------

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const without = (hand: FCard[], cards: FCard[]) => hand.filter((c) => !cards.includes(c));
const setHand = (s: BurracoState, p: number, hand: FCard[]) => s.hands.map((h, i) => (i === p ? hand : h));

const articled = (c: FCard) => {
  if (isJoker(c)) return 'un jolly';
  const r = fRank(c);
  const art = r === 1 || r === 8 ? "l'" : r === 11 ? 'il ' : r === 12 ? 'la ' : 'il ';
  return `${art}${fCardName(c).toLowerCase()}`;
};

/** Prende il pozzetto della squadra: la mano vuota diventa il pozzetto. */
function takePozzetto(s: BurracoState, p: number): BurracoState {
  const t = burracoTeam(p);
  return {
    ...s,
    hands: setHand(s, p, s.pozzetti[t]),
    pozzetti: s.pozzetti.map((x, i) => (i === t ? [] : x)),
    pozzettoBy: s.pozzettoBy.map((x, i) => (i === t ? p : x)),
  };
}

/**
 * Dopo aver calato o attaccato: con la mano vuota si prende il pozzetto (se la squadra non l'ha ancora preso);
 * dopo il pozzetto bisogna tenere una carta da scartare per chiudere, e due se la squadra non ha ancora un burraco.
 */
function settle(s: BurracoState, p: number): BurracoState {
  const t = burracoTeam(p);
  const left = s.hands[p].length;
  if (left === 0) {
    check(s.pozzettoBy[t] < 0, "Devi tenere una carta: si chiude scartando l'ultima");
    const next = takePozzetto(s, p);
    return { ...next, lastAction: { player: p, text: 'prende il pozzetto al volo' } };
  }
  if (left === 1 && s.pozzettoBy[t] >= 0) {
    check(teamHasBurraco(s, t), 'Per chiudere serve almeno un burraco: tieni almeno due carte');
  }
  return s;
}

/** Pesca una carta dal mazzo oppure prende tutti gli scarti. */
export function burracoDraw(s: BurracoState, p: number, from: 'stock' | 'discard'): BurracoState {
  check(s.turn === p && s.phase === 'draw', 'Non puoi pescare adesso');
  if (from === 'discard') {
    check(s.discard.length > 0, 'Non ci sono scarti');
    const n = s.discard.length;
    return {
      ...s,
      hands: setHand(s, p, [...s.hands[p], ...s.discard]),
      discard: [],
      phase: 'play',
      lastTake: { player: p, cards: s.discard },
      lastAction: { player: p, text: n === 1 ? 'prende lo scarto' : `prende gli scarti (${n} carte)` },
    };
  }
  check(s.stock.length > 0, 'Il mazzo è finito');
  return {
    ...s,
    hands: setHand(s, p, [...s.hands[p], s.stock[0]]),
    stock: s.stock.slice(1),
    phase: 'play',
    lastTake: null,
    lastAction: { player: p, text: 'pesca dal mazzo' },
  };
}

/** Cala una nuova combinazione. */
export function burracoMeld(s: BurracoState, p: number, cards: FCard[]): BurracoState {
  check(s.turn === p && s.phase === 'play', 'Prima devi pescare');
  check(cards.length > 0 && cards.every((c) => s.hands[p].includes(c)), 'Carte non valide');
  const info = analyzeBurracoMeld(cards);
  check(info, 'Le carte non formano una combinazione valida (scala dello stesso seme o carte dello stesso valore, una sola matta)');
  const next: BurracoState = {
    ...s,
    hands: setHand(s, p, without(s.hands[p], cards)),
    melds: [...s.melds, { id: s.nextMeldId, team: burracoTeam(p), kind: info.kind, cards: info.cards }],
    nextMeldId: s.nextMeldId + 1,
    lastAction: { player: p, text: info.kind === 'run' ? 'cala una scala' : 'cala un tris' },
  };
  return settle(next, p);
}

/** Attacca una o più carte a una combinazione della propria squadra. */
export function burracoAttach(s: BurracoState, p: number, cards: FCard[], meldId: number): BurracoState {
  check(s.turn === p && s.phase === 'play', 'Prima devi pescare');
  check(cards.length > 0 && cards.every((c) => s.hands[p].includes(c)), 'Carte non valide');
  const meld = s.melds.find((m) => m.id === meldId);
  check(meld, 'Combinazione inesistente');
  check(meld.team === burracoTeam(p), 'Puoi attaccare solo alle combinazioni della tua squadra');
  const info = analyzeBurracoMeld([...meld.cards, ...cards], meld.kind);
  check(info, cards.length === 1 ? 'Questa carta non si attacca qui' : 'Queste carte non si attaccano qui');
  const before = isBurraco(meld);
  const next: BurracoState = {
    ...s,
    hands: setHand(s, p, without(s.hands[p], cards)),
    melds: s.melds.map((m) => (m.id === meldId ? { ...m, cards: info.cards } : m)),
    lastAction: {
      player: p,
      text:
        !before && info.cards.length >= 7
          ? `fa un burraco ${info.wild ? 'sporco' : 'pulito'}!`
          : cards.length === 1
            ? `attacca ${articled(cards[0])}`
            : `attacca ${cards.length} carte`,
    },
  };
  return settle(next, p);
}

/** Scarta una carta e passa il turno. Con l'ultima carta si prende il pozzetto oppure si chiude. */
export function burracoDiscard(s: BurracoState, p: number, card: FCard): BurracoState {
  check(s.turn === p && s.phase === 'play', 'Prima devi pescare');
  check(s.hands[p].includes(card), 'Carta non valida');
  const t = burracoTeam(p);
  const hand = s.hands[p].filter((c) => c !== card);
  let next: BurracoState = {
    ...s,
    hands: setHand(s, p, hand),
    discard: [...s.discard, card],
    turn: (p + 1) % s.numPlayers,
    phase: 'draw',
    lastTake: null,
    lastAction: { player: p, text: `scarta ${articled(card)}` },
  };
  if (hand.length === 0) {
    if (s.pozzettoBy[t] >= 0) {
      check(teamHasBurraco(s, t), 'Per chiudere serve almeno un burraco');
      return endHand({ ...next, lastAction: { player: p, text: 'chiude!' } }, t);
    }
    next = { ...takePozzetto(next, p), lastAction: { player: p, text: `scarta ${articled(card)} e prende il pozzetto` } };
  }
  return next.stock.length <= STOCK_END ? endHand(next, -1) : next;
}

function endHand(s: BurracoState, closer: number): BurracoState {
  const teams = [0, 1];
  const melds = (t: number) => s.melds.filter((m) => m.team === t);
  const melded = teams.map((t) => melds(t).reduce((a, m) => a + cardsValue(m.cards), 0));
  const burraco = teams.map((t) => {
    const b = melds(t).filter(isBurraco);
    const clean = b.filter(isCleanMeld).length;
    return { clean, dirty: b.length - clean };
  });
  const bonus = burraco.map((b) => b.clean * BURRACO_BONUS.clean + b.dirty * BURRACO_BONUS.dirty);
  const inHand = teams.map((t) => s.hands.reduce((a, h, p) => (burracoTeam(p) === t ? a + cardsValue(h) : a), 0));
  const pozzetto = teams.map((t) => (s.pozzettoBy[t] < 0 ? -POZZETTO_PENALTY : 0));
  const closing = teams.map((t) => (t === closer ? CLOSING_BONUS : 0));
  const points = teams.map((t) => melded[t] + bonus[t] - inHand[t] + pozzetto[t] + closing[t]);
  const scores = s.scores.map((v, t) => v + points[t]);
  // vince chi arriva all'obiettivo con più punti; a pari punti si gioca un'altra smazzata
  const over = Math.max(...scores) >= s.target && scores[0] !== scores[1];
  return {
    ...s,
    scores,
    lastHand: { closer, melded, burraco, bonus, inHand, pozzetto, closing, points },
    phase: over ? 'gameOver' : 'handOver',
  };
}

export function nextBurracoHand(s: BurracoState): BurracoState {
  if (s.phase !== 'handOver') return s;
  return deal({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

export function burracoOutcome(s: BurracoState): 'won' | 'lost' | 'draw' {
  return s.scores[0] > s.scores[1] ? 'won' : s.scores[0] < s.scores[1] ? 'lost' : 'draw';
}

/** Ordina la mano: per seme (le matte in fondo) o per valore. */
export function sortBurracoHand(hand: FCard[], bySuit = true): FCard[] {
  const so = (c: FCard) => (isWild(c) ? 9 : FRENCH_SUITS.indexOf(fSuit(c) as (typeof FRENCH_SUITS)[number]));
  // le matte in fondo anche ordinando per valore
  const ro = (c: FCard) => (isJoker(c) ? 99 : fRank(c) === 2 ? 98 : fRank(c) === 1 ? 14 : fRank(c));
  return hand
    .slice()
    .sort((a, b) => (bySuit ? so(a) - so(b) || ro(a) - ro(b) : ro(a) - ro(b) || so(a) - so(b)) || a.localeCompare(b));
}
