/**
 * Scopa (2 giocatori), Scopone scientifico (4 giocatori a coppie, 10 carte a testa, tavolo vuoto)
 * e Scopa accusa (2 giocatori: l'asso prende tutto e si accusano le coppie di carte basse).
 * Logica pura e immutabile.
 *
 * Accusi della Scopa accusa. "Mano" = le 3 carte di una distribuzione, fino alla distribuzione successiva.
 * Alla distribuzione gli accusi si trovano in automatico e si annunciano (gli altri sanno solo chi accusa); restano
 * in attesa e diventano validi (+3 ciascuno) solo se chi li ha fa almeno una presa in quella mano. Senza prese
 * sono persi alla distribuzione successiva o a fine smazzata (gli avanzi della tavola non contano come presa).
 */
import { mulberry32 } from '@/features/game/engine/rng';
import { Card, newDeck, rankOf, SUITS, suitOf } from './deck';

export type ScopaGame = 'scopa' | 'scopone' | 'scopa-accusa';

/** Un accuso: due carte della mano che valgono 3 punti. */
export interface Accuso {
  player: number;
  cards: [Card, Card];
}

export const ACCUSO_POINTS = 3;

export interface ScopaMove {
  card: Card;
  /** Carte prese dal tavolo (vuoto = la carta viene calata). */
  take: Card[];
}

export interface ScopaLastMove extends ScopaMove {
  player: number;
  scopa: boolean;
  /** Presa di tutta la tavola con l'asso (Scopa accusa). */
  aceSweep?: boolean;
  /** Accusi convalidati da questa presa (Scopa accusa): si scoprono a tutti con il +3. */
  accusi?: Accuso[];
}

export interface ScopaHandResult {
  cards: number[];
  denari: number[];
  settebello: number;
  primiera: number[];
  scope: number[];
  /** Punti degli accusi (Scopa accusa). */
  accusi: number[];
  /** Punti fatti nella smazzata, per squadra. */
  points: number[];
  /** Squadra che ha vinto ciascuna voce (null = pari). */
  winners: { carte: number | null; denari: number | null; settebello: number; primiera: number | null };
}

export interface ScopaState {
  kind: 'scopa';
  game: ScopaGame;
  numPlayers: number;
  hands: Card[][];
  stock: Card[];
  table: Card[];
  /** Carte prese, per squadra. */
  captured: Card[][];
  /** Scope fatte nella smazzata, per squadra. */
  scope: number[];
  /** Punti degli accusi CONVALIDATI nella smazzata, per squadra (solo questi contano). */
  accusi: number[];
  /**
   * Accusi convalidati nella mano corrente, con le carte: visibili a tutti. Si azzerano alla distribuzione
   * successiva. Nella vista online questo campo (letto anche dalle app vecchie) contiene in più i propri accusi in
   * attesa, mai quelli degli altri.
   */
  lastAccusi: Accuso[];
  /**
   * Accusi annunciati nella mano corrente e in attesa di una presa, con le carte. Nel motore ci sono quelli di tutti;
   * nella vista online solo i propri. Mancante negli stati salvati prima di questa regola = nessuno.
   */
  pendingAccusi?: Accuso[];
  /**
   * Per giocatore: ha annunciato accusi ancora in attesa ("<nome> accusa"). È l'unica cosa che si sa degli accusi
   * in attesa degli altri: niente carte, niente numero. Mancante negli stati vecchi = nessuno.
   */
  accusing?: boolean[];
  turn: number;
  dealer: number;
  lastTaker: number | null;
  lastMove: ScopaLastMove | null;
  /** Ultima presa della smazzata (per poterla rivedere), null se ancora nessuna. */
  lastCapture?: ScopaLastMove | null;
  phase: 'playing' | 'handOver' | 'gameOver';
  handNo: number;
  scores: number[];
  target: number;
  lastHand: ScopaHandResult | null;
  seed: number;
}

export const scopaTeam = (player: number) => player % 2;

export function createScopaGame(game: ScopaGame, seed: number): ScopaState {
  const numPlayers = game === 'scopone' ? 4 : 2;
  return deal({
    kind: 'scopa',
    game,
    numPlayers,
    hands: [],
    stock: [],
    table: [],
    captured: [[], []],
    scope: [0, 0],
    accusi: [0, 0],
    lastAccusi: [],
    pendingAccusi: [],
    accusing: [],
    turn: 0,
    dealer: Math.floor(mulberry32(seed)() * numPlayers),
    lastTaker: null,
    lastMove: null,
    phase: 'playing',
    handNo: 0,
    scores: [0, 0],
    target: game === 'scopa-accusa' ? 21 : 11,
    lastHand: null,
    seed,
  });
}

function deal(s: ScopaState): ScopaState {
  const handNo = s.handNo + 1;
  const n = s.numPlayers;
  let deck: Card[];
  let attempt = 0;
  // Scopa: se in tavola escono tre o più re si rimescola.
  do {
    deck = newDeck(mulberry32((s.seed + handNo * 7919 + attempt++ * 104729) >>> 0));
  } while (s.game !== 'scopone' && deck.slice(n * 3, n * 3 + 4).filter((c) => rankOf(c) === 10).length >= 3);

  const perHand = s.game === 'scopone' ? 10 : 3;
  const first = (s.dealer + 1) % n;
  const hands: Card[][] = new Array(n).fill(null).map(() => []);
  for (let k = 0; k < n; k++) hands[(first + k) % n] = deck.slice(k * perHand, (k + 1) * perHand);
  const rest = deck.slice(n * perHand);
  const table = s.game === 'scopone' ? [] : rest.slice(0, 4);
  return {
    ...s,
    hands,
    stock: s.game === 'scopone' ? [] : rest.slice(4),
    table,
    captured: [[], []],
    scope: [0, 0],
    accusi: [0, 0],
    ...announceAccusi(s, hands),
    turn: first,
    lastTaker: null,
    lastMove: null,
    lastCapture: null,
    phase: 'playing',
    handNo,
  };
}

// ---------- Accusi (Scopa accusa) ----------

const LOW = [1, 2, 3];

/** Due carte formano un accuso: coppia di assi/due/tre, oppure A-2, A-3, 2-3 dello stesso seme. */
export function isAccuso(a: Card, b: Card): boolean {
  const ra = rankOf(a);
  const rb = rankOf(b);
  if (!LOW.includes(ra) || !LOW.includes(rb)) return false;
  return ra === rb || suitOf(a) === suitOf(b);
}

/** Tutti gli accusi nelle mani appena distribuite (ogni coppia valida conta, sono cumulabili). */
export function findAccusi(hands: Card[][]): Accuso[] {
  const out: Accuso[] = [];
  hands.forEach((h, player) => {
    for (let i = 0; i < h.length; i++)
      for (let j = i + 1; j < h.length; j++) if (isAccuso(h[i], h[j])) out.push({ player, cards: [h[i], h[j]] });
  });
  return out;
}

function addAccusi(acc: number[] | undefined, list: Accuso[]): number[] {
  const next = (acc ?? [0, 0]).slice();
  for (const a of list) next[scopaTeam(a.player)] += ACCUSO_POINTS;
  return next;
}

/** Chi ha accusi in attesa, per giocatore. */
function accusingFrom(pending: Accuso[], numPlayers: number): boolean[] {
  return Array.from({ length: numPlayers }, (_, p) => pending.some((a) => a.player === p));
}

/**
 * Nuova mano: gli accusi delle carte appena distribuite si annunciano e restano in attesa. Quelli in attesa della
 * mano prima (senza prese) sono persi, e si azzerano gli accusi convalidati da mostrare.
 */
function announceAccusi(
  s: ScopaState,
  hands: Card[][],
): Pick<ScopaState, 'pendingAccusi' | 'accusing' | 'lastAccusi'> {
  const pendingAccusi = s.game === 'scopa-accusa' ? findAccusi(hands) : [];
  return { pendingAccusi, accusing: accusingFrom(pendingAccusi, s.numPlayers), lastAccusi: [] };
}

/** Chi ha accusi in attesa (anche negli stati salvati prima di questa regola, dove i campi mancano). */
export function accusingPlayers(s: ScopaState): boolean[] {
  return Array.from({ length: s.numPlayers }, (_, p) => !!s.accusing?.[p]);
}

/**
 * Prese possibili con una carta: prima le carte di pari valore, altrimenti le combinazioni.
 * Con `aceTakesAll` l'asso prende tutta la tavola, a meno che in tavola ci sia già un asso.
 */
export function captureOptions(table: Card[], card: Card, aceTakesAll = false): Card[][] {
  const r = rankOf(card);
  const singles = table.filter((c) => rankOf(c) === r);
  if (singles.length) return singles.map((c) => [c]);
  if (aceTakesAll && r === 1) return table.length ? [table.slice()] : [];
  const out: Card[][] = [];
  const n = table.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    const combo: Card[] = [];
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        sum += rankOf(table[i]);
        combo.push(table[i]);
      }
    }
    if (sum === r && combo.length >= 2) out.push(combo);
  }
  return out;
}

export function legalScopaMoves(s: ScopaState, player: number): ScopaMove[] {
  const moves: ScopaMove[] = [];
  for (const card of s.hands[player]) {
    const opts = captureOptions(s.table, card, s.game === 'scopa-accusa');
    if (opts.length) for (const take of opts) moves.push({ card, take });
    else moves.push({ card, take: [] });
  }
  return moves;
}

const sameSet = (a: Card[], b: Card[]) => a.length === b.length && a.every((c) => b.includes(c));

export function applyScopaMove(s: ScopaState, player: number, move: ScopaMove): ScopaState {
  if (s.phase !== 'playing' || s.turn !== player) throw new Error('Non è il tuo turno');
  const legal = legalScopaMoves(s, player);
  if (!legal.some((m) => m.card === move.card && sameSet(m.take, move.take))) throw new Error('Mossa non valida');

  const team = scopaTeam(player);
  const hands = s.hands.map((h, i) => (i === player ? h.filter((c) => c !== move.card) : h));
  const lastPlay = s.stock.length === 0 && hands.every((h) => h.length === 0);
  let { table, captured, scope, lastTaker } = s;
  let isScopa = false;
  // L'asso che prende tutto non fa scopa.
  const aceSweep =
    s.game === 'scopa-accusa' && rankOf(move.card) === 1 && move.take.length > 0 && !move.take.some((c) => rankOf(c) === 1);
  if (move.take.length) {
    table = table.filter((c) => !move.take.includes(c));
    captured = captured.map((c, i) => (i === team ? [...c, move.card, ...move.take] : c));
    lastTaker = player;
    // L'ultima presa della smazzata non vale come scopa.
    if (table.length === 0 && !lastPlay && !aceSweep) {
      isScopa = true;
      scope = scope.map((v, i) => (i === team ? v + 1 : v));
    }
  } else {
    table = [...table, move.card];
  }

  // Scopa accusa: alla prima presa della mano si convalidano tutti gli accusi in attesa di chi prende.
  const pending = s.pendingAccusi ?? [];
  const validated = move.take.length ? pending.filter((a) => a.player === player) : [];
  let accusiFields: Partial<ScopaState> = {};
  if (validated.length) {
    const pendingAccusi = pending.filter((a) => a.player !== player);
    accusiFields = {
      accusi: addAccusi(s.accusi, validated),
      lastAccusi: [...(s.lastAccusi ?? []), ...validated],
      pendingAccusi,
      accusing: accusingFrom(pendingAccusi, s.numPlayers),
    };
  }
  const moveInfo: ScopaLastMove = { ...move, player, scopa: isScopa, aceSweep, ...(validated.length ? { accusi: validated } : {}) };

  let next: ScopaState = {
    ...s,
    ...accusiFields,
    hands,
    table,
    captured,
    scope,
    lastTaker,
    lastMove: moveInfo,
    lastCapture: move.take.length ? moveInfo : s.lastCapture ?? null,
    turn: (player + 1) % s.numPlayers,
  };

  if (hands.every((h) => h.length === 0)) {
    if (next.stock.length) {
      // Nuova distribuzione di 3 carte a testa.
      const stock = next.stock.slice();
      const nh = hands.map(() => [] as Card[]);
      const first = (s.dealer + 1) % s.numPlayers;
      for (let k = 0; k < s.numPlayers; k++) nh[(first + k) % s.numPlayers] = stock.splice(0, 3);
      // gli accusi in attesa della mano finita (senza prese) sono persi; si annunciano quelli nuovi
      next = { ...next, hands: nh, stock, turn: first, ...announceAccusi(next, nh) };
    } else {
      next = endHand(next);
    }
  }
  return next;
}

/** Valori della primiera. */
const PRIMIERA = [0, 16, 12, 13, 14, 15, 18, 21, 10, 10, 10];

export function primieraScore(cards: Card[]): number {
  let total = 0;
  for (const su of SUITS) {
    const best = Math.max(0, ...cards.filter((c) => suitOf(c) === su).map((c) => PRIMIERA[rankOf(c)]));
    if (best === 0) return 0; // serve almeno una carta per seme
    total += best;
  }
  return total;
}

function cmpWinner(a: number, b: number): number | null {
  return a > b ? 0 : b > a ? 1 : null;
}

export function scoreHand(captured: Card[][], scope: number[], accusi: number[] = [0, 0]): ScopaHandResult {
  const cards = captured.map((c) => c.length);
  const denari = captured.map((c) => c.filter((x) => suitOf(x) === 'D').length);
  const settebello = captured[0].includes('7D') ? 0 : 1;
  const primiera = captured.map(primieraScore);
  const winners = {
    carte: cmpWinner(cards[0], cards[1]),
    denari: cmpWinner(denari[0], denari[1]),
    settebello,
    primiera: cmpWinner(primiera[0], primiera[1]),
  };
  const points = [0, 1].map(
    (t) =>
      scope[t] +
      accusi[t] +
      (winners.carte === t ? 1 : 0) +
      (winners.denari === t ? 1 : 0) +
      (winners.settebello === t ? 1 : 0) +
      (winners.primiera === t ? 1 : 0),
  );
  return { cards, denari, settebello, primiera, scope, accusi, points, winners };
}

function endHand(s: ScopaState): ScopaState {
  // Le carte rimaste in tavola vanno a chi ha fatto l'ultima presa.
  let captured = s.captured;
  if (s.table.length && s.lastTaker !== null) {
    const t = scopaTeam(s.lastTaker);
    captured = captured.map((c, i) => (i === t ? [...c, ...s.table] : c));
  }
  // contano solo gli accusi convalidati; quelli ancora in attesa (nessuna presa nell'ultima mano) sono persi,
  // anche se a chi li aveva vanno gli avanzi della tavola
  const lastHand = scoreHand(captured, s.scope, s.accusi ?? [0, 0]);
  const scores = s.scores.map((v, i) => v + lastHand.points[i]);
  const over = Math.max(...scores) >= s.target && scores[0] !== scores[1];
  return {
    ...s,
    captured,
    table: [],
    scores,
    lastHand,
    pendingAccusi: [],
    accusing: accusingFrom([], s.numPlayers),
    phase: over ? 'gameOver' : 'handOver',
  };
}

export function nextScopaHand(s: ScopaState): ScopaState {
  if (s.phase !== 'handOver') return s;
  return deal({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

export function scopaOutcome(s: ScopaState): 'won' | 'lost' | 'draw' {
  return s.scores[0] > s.scores[1] ? 'won' : s.scores[0] < s.scores[1] ? 'lost' : 'draw';
}
