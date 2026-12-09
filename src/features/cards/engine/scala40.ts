/**
 * Scala 40 a due giocatori: 2 mazzi francesi + 4 jolly, 13 carte a testa.
 * A ogni turno si pesca (dal mazzo o dagli scarti), si cala/attacca e si scarta.
 * Per "aprire" servono combinazioni da almeno 40 punti calate nello stesso turno.
 * Chi resta senza carte chiude; gli altri prendono i punti delle carte in mano (100 se non aperti).
 * Chi arriva a 101 punti perde.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import { FCard, fRank, fSuit, isJoker, newFrenchDeck } from './french';

export interface Meld {
  id: number;
  owner: number;
  cards: FCard[];
}

export interface MeldInfo {
  kind: 'set' | 'run';
  /** Carte in ordine di visualizzazione. */
  cards: FCard[];
  value: number;
}

export interface Scala40HandResult {
  /** Chi ha chiuso (-1: mazzo finito troppe volte, nessuno). */
  closer: number;
  penalties: number[];
}

export interface Scala40State {
  kind: 'scala40';
  game: 'scala40';
  numPlayers: number;
  hands: FCard[][];
  stock: FCard[];
  discard: FCard[];
  melds: Meld[];
  nextMeldId: number;
  opened: boolean[];
  turn: number;
  phase: 'draw' | 'play' | 'handOver' | 'gameOver';
  /** Carta presa dagli scarti: va usata in questo turno. */
  mustUse: FCard | null;
  /** Nel turno corrente si è già calato o attaccato qualcosa. */
  actedThisTurn: boolean;
  /** Ultima azione dell'avversario (per mostrarla). */
  lastAction: string | null;
  /** Quante volte sono stati rimescolati gli scarti in questa smazzata. */
  reshuffles?: number;
  dealer: number;
  handNo: number;
  scores: number[];
  target: number;
  lastHand: Scala40HandResult | null;
  seed: number;
}

export const OPEN_POINTS = 40;

// ---------- Valori e combinazioni ----------

/** Penalità di una carta rimasta in mano. */
export function penaltyValue(c: FCard): number {
  if (isJoker(c)) return 25;
  const r = fRank(c);
  return r === 1 ? 11 : r >= 11 ? 10 : r;
}

const posValue = (p: number) => (p === 1 ? 1 : p === 14 ? 11 : p >= 11 ? 10 : p);
const setValue = (r: number) => (r === 1 ? 11 : r >= 11 ? 10 : r);

/** Verifica una combinazione: tris/poker (stesso valore, semi diversi) o scala (stesso seme, consecutive). Max un jolly. */
export function analyzeMeld(cards: FCard[]): MeldInfo | null {
  if (cards.length < 3) return null;
  const jokers = cards.filter(isJoker);
  const nat = cards.filter((c) => !isJoker(c));
  if (jokers.length > 1 || nat.length < 2) return null;

  // Tris / poker
  if (cards.length <= 4 && nat.every((c) => fRank(c) === fRank(nat[0]))) {
    const suits = new Set(nat.map(fSuit));
    if (suits.size === nat.length) {
      const order = ['H', 'D', 'C', 'S'];
      const sorted = nat.slice().sort((a, b) => order.indexOf(fSuit(a)) - order.indexOf(fSuit(b)));
      return { kind: 'set', cards: [...sorted, ...jokers], value: setValue(fRank(nat[0])) * cards.length };
    }
  }

  // Scala
  if (cards.length > 14 || !nat.every((c) => fSuit(c) === fSuit(nat[0]))) return null;
  for (const aceHigh of [false, true]) {
    const pos = nat.map((c) => (fRank(c) === 1 && aceHigh ? 14 : fRank(c)));
    if (new Set(pos).size !== pos.length) continue;
    const byPos = new Map(nat.map((c, i) => [pos[i], c]));
    let min = Math.min(...pos);
    let max = Math.max(...pos);
    const gaps = max - min + 1 - nat.length;
    if (gaps > jokers.length) continue;
    let extra = jokers.length - gaps;
    while (extra > 0 && max < 14) {
      max++;
      extra--;
    }
    while (extra > 0 && min > 1) {
      min--;
      extra--;
    }
    if (extra > 0) continue;
    const ordered: FCard[] = [];
    let value = 0;
    for (let p = min; p <= max; p++) {
      ordered.push(byPos.get(p) ?? jokers[0]);
      value += posValue(p);
    }
    return { kind: 'run', cards: ordered, value };
  }
  return null;
}

/**
 * Divide le carte selezionate in combinazioni valide (es. due tris insieme), scegliendo la divisione che vale di più.
 * `null` se non si possono usare tutte le carte.
 */
export function splitMelds(cards: FCard[]): MeldInfo[] | null {
  if (cards.length < 3 || cards.length > 14) return null;
  let best: MeldInfo[] | null = null;
  let bestValue = -1;
  const total = (ms: MeldInfo[]) => ms.reduce((a, m) => a + m.value, 0);
  const search = (rest: FCard[], acc: MeldInfo[]) => {
    if (rest.length === 0) {
      const v = total(acc);
      if (v > bestValue) {
        best = acc;
        bestValue = v;
      }
      return;
    }
    if (rest.length < 3) return;
    // la prima carta rimasta sta per forza in una delle combinazioni: si provano tutti i gruppi che la contengono
    const [first, ...others] = rest;
    const n = others.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      let bits = 0;
      for (let m = mask; m; m &= m - 1) bits++;
      if (bits < 2 || bits > 13) continue;
      const group = [first];
      const left: FCard[] = [];
      for (let i = 0; i < n; i++) (mask & (1 << i) ? group : left).push(others[i]);
      if (left.length > 0 && left.length < 3) continue;
      const info = analyzeMeld(group);
      if (info) search(left, [...acc, info]);
    }
  };
  search(cards, []);
  return best;
}

// ---------- Creazione ----------

export function createScala40Game(seed: number): Scala40State {
  return deal({
    kind: 'scala40',
    game: 'scala40',
    numPlayers: 2,
    hands: [],
    stock: [],
    discard: [],
    melds: [],
    nextMeldId: 1,
    opened: [false, false],
    turn: 0,
    phase: 'draw',
    mustUse: null,
    actedThisTurn: false,
    lastAction: null,
    dealer: Math.floor(mulberry32(seed)() * 2),
    handNo: 0,
    scores: [0, 0],
    target: 101,
    lastHand: null,
    seed,
  });
}

function deal(s: Scala40State): Scala40State {
  const handNo = s.handNo + 1;
  const deck = newFrenchDeck(mulberry32((s.seed + handNo * 7919) >>> 0), 2, 4);
  const n = s.numPlayers;
  const hands = Array.from({ length: n }, (_, p) => deck.slice(p * 13, (p + 1) * 13));
  const rest = deck.slice(n * 13);
  const first = (s.dealer + 1) % n;
  return {
    ...s,
    hands,
    discard: [rest[0]],
    stock: rest.slice(1),
    melds: [],
    opened: new Array(n).fill(false),
    turn: first,
    phase: 'draw',
    mustUse: null,
    actedThisTurn: false,
    lastAction: null,
    reshuffles: 0,
    handNo,
  };
}

// ---------- Azioni ----------

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const removeCards = (hand: FCard[], cards: FCard[]) => hand.filter((c) => !cards.includes(c));

export function drawCard(s: Scala40State, p: number, from: 'stock' | 'discard'): Scala40State {
  check(s.turn === p && s.phase === 'draw', 'Non puoi pescare adesso');
  let stock = s.stock;
  let discard = s.discard;
  if (from === 'discard') {
    check(discard.length > 0, 'Non ci sono scarti');
    const card = discard[discard.length - 1];
    return {
      ...s,
      hands: s.hands.map((h, i) => (i === p ? [...h, card] : h)),
      discard: discard.slice(0, -1),
      phase: 'play',
      mustUse: card,
      actedThisTurn: false,
    };
  }
  let reshuffles = s.reshuffles ?? 0;
  if (stock.length === 0) {
    // Dopo due rimescolate la smazzata finisce senza vincitore (evita stalli, es. solo jolly in mano).
    if (reshuffles >= 2) return endHand(s, -1);
    reshuffles++;
    // Si rimescolano gli scarti (tranne l'ultimo).
    stock = shuffleWith(discard.slice(0, -1), s.seed + discard.length);
    discard = discard.slice(-1);
  }
  check(stock.length > 0, 'Il mazzo è finito');
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === p ? [...h, stock[0]] : h)),
    stock: stock.slice(1),
    discard,
    reshuffles,
    phase: 'play',
    mustUse: null,
    actedThisTurn: false,
  };
}

function shuffleWith(cards: FCard[], seed: number): FCard[] {
  const rng = mulberry32(seed >>> 0);
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Rimette negli scarti la carta appena presa (se non è ancora stata usata nulla). */
export function undoDiscardDraw(s: Scala40State, p: number): Scala40State {
  check(s.turn === p && s.phase === 'play' && s.mustUse && !s.actedThisTurn, 'Non puoi annullare');
  const card = s.mustUse;
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === p ? h.filter((c) => c !== card) : h)),
    discard: [...s.discard, card],
    phase: 'draw',
    mustUse: null,
  };
}

/** Apertura: una o più combinazioni da almeno 40 punti in tutto. */
export function openWith(s: Scala40State, p: number, groups: FCard[][]): Scala40State {
  check(s.turn === p && s.phase === 'play', 'Non è il momento di calare');
  check(!s.opened[p], 'Hai già aperto');
  const all = groups.flat();
  check(new Set(all).size === all.length && all.every((c) => s.hands[p].includes(c)), 'Carte non valide');
  const infos = groups.map(analyzeMeld);
  check(infos.every(Boolean), 'Una delle combinazioni non è valida');
  const total = infos.reduce((a, m) => a + m!.value, 0);
  check(total >= OPEN_POINTS, `Per aprire servono ${OPEN_POINTS} punti (ne hai ${total})`);
  check(s.hands[p].length - all.length >= 1, 'Devi tenere una carta da scartare');
  let id = s.nextMeldId;
  const melds = [...s.melds, ...infos.map((m) => ({ id: id++, owner: p, cards: m!.cards }))];
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === p ? removeCards(h, all) : h)),
    melds,
    nextMeldId: id,
    opened: s.opened.map((o, i) => (i === p ? true : o)),
    actedThisTurn: true,
  };
}

export function layMeld(s: Scala40State, p: number, cards: FCard[]): Scala40State {
  check(s.turn === p && s.phase === 'play', 'Non è il momento di calare');
  check(s.opened[p], 'Prima devi aprire con almeno 40 punti');
  check(cards.every((c) => s.hands[p].includes(c)), 'Carte non valide');
  const info = analyzeMeld(cards);
  check(info, 'Combinazione non valida');
  check(s.hands[p].length - cards.length >= 1, 'Devi tenere una carta da scartare');
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === p ? removeCards(h, cards) : h)),
    melds: [...s.melds, { id: s.nextMeldId, owner: p, cards: info.cards }],
    nextMeldId: s.nextMeldId + 1,
    actedThisTurn: true,
  };
}

/** Cala più combinazioni insieme (dopo l'apertura). */
export function layMelds(s: Scala40State, p: number, groups: FCard[][]): Scala40State {
  check(s.turn === p && s.phase === 'play', 'Non è il momento di calare');
  check(s.opened[p], 'Prima devi aprire con almeno 40 punti');
  const all = groups.flat();
  check(groups.length > 0 && new Set(all).size === all.length && all.every((c) => s.hands[p].includes(c)), 'Carte non valide');
  const infos = groups.map(analyzeMeld);
  check(infos.every(Boolean), 'Una delle combinazioni non è valida');
  check(s.hands[p].length - all.length >= 1, 'Devi tenere una carta da scartare');
  let id = s.nextMeldId;
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === p ? removeCards(h, all) : h)),
    melds: [...s.melds, ...infos.map((m) => ({ id: id++, owner: p, cards: m!.cards }))],
    nextMeldId: id,
    actedThisTurn: true,
  };
}

/** Attacca una carta a una combinazione in tavola, o sostituisce il jolly con la carta vera. */
export function attachCard(s: Scala40State, p: number, card: FCard, meldId: number): Scala40State {
  check(s.turn === p && s.phase === 'play', 'Non è il momento di attaccare');
  check(s.opened[p], 'Prima devi aprire con almeno 40 punti');
  check(s.hands[p].includes(card), 'Carta non valida');
  const meld = s.melds.find((m) => m.id === meldId);
  check(meld, 'Combinazione inesistente');
  const before = analyzeMeld(meld.cards)!;
  const attached = analyzeMeld([...meld.cards, card]);
  if (attached && attached.kind === before.kind) {
    check(s.hands[p].length >= 2, 'Devi tenere una carta da scartare');
    return replaceMeld(s, p, meld.id, attached.cards, [card], []);
  }
  // Sostituzione del jolly.
  const joker = meld.cards.find(isJoker);
  if (joker && !isJoker(card)) {
    const swapped = analyzeMeld(meld.cards.map((c) => (c === joker ? card : c)));
    if (swapped && swapped.kind === before.kind && swapped.cards.length === meld.cards.length) {
      return replaceMeld(s, p, meld.id, swapped.cards, [card], [joker]);
    }
  }
  throw new Error('Questa carta non si attacca qui');
}

function replaceMeld(s: Scala40State, p: number, id: number, cards: FCard[], out: FCard[], back: FCard[]): Scala40State {
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === p ? [...removeCards(h, out), ...back] : h)),
    melds: s.melds.map((m) => (m.id === id ? { ...m, cards } : m)),
    actedThisTurn: true,
  };
}

export function discardCard(s: Scala40State, p: number, card: FCard): Scala40State {
  check(s.turn === p && s.phase === 'play', 'Prima devi pescare');
  check(s.hands[p].includes(card), 'Carta non valida');
  check(!s.mustUse || !s.hands[p].includes(s.mustUse), 'Devi usare la carta presa dagli scarti');
  const hands = s.hands.map((h, i) => (i === p ? h.filter((c) => c !== card) : h));
  const next: Scala40State = {
    ...s,
    hands,
    discard: [...s.discard, card],
    turn: (p + 1) % s.numPlayers,
    phase: 'draw',
    mustUse: null,
    actedThisTurn: false,
  };
  return hands[p].length === 0 ? endHand(next, p) : next;
}

function endHand(s: Scala40State, closer: number): Scala40State {
  const penalties = s.hands.map((h, p) =>
    p === closer ? 0 : s.opened[p] ? h.reduce((a, c) => a + penaltyValue(c), 0) : 100,
  );
  const scores = s.scores.map((v, i) => v + penalties[i]);
  const over = scores.some((v) => v >= s.target);
  return { ...s, scores, lastHand: { closer, penalties }, phase: over ? 'gameOver' : 'handOver' };
}

export function nextScala40Hand(s: Scala40State): Scala40State {
  if (s.phase !== 'handOver') return s;
  return deal({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

export function scala40Outcome(s: Scala40State): 'won' | 'lost' | 'draw' {
  const lost = s.scores.map((v) => v >= s.target);
  if (lost[0] && lost.slice(1).every(Boolean)) {
    const other = Math.min(...s.scores.slice(1));
    return s.scores[0] < other ? 'won' : s.scores[0] === other ? 'draw' : 'lost';
  }
  return lost[0] ? 'lost' : 'won';
}
