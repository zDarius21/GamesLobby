/**
 * FreeCell: tutte le 52 carte scoperte in 8 colonne, 4 celle libere (una carta ciascuna) e 4 basi,
 * una per seme, da riempire dall'Asso al Re. Nelle colonne si scende di uno alternando rosso e nero;
 * in una colonna vuota va qualsiasi carta. Si sposta una carta alla volta: una scala intera si sposta
 * se ci sono abbastanza celle e colonne vuote per farlo una carta alla volta.
 */
import { FCard, FRENCH_SUITS, fRank, FSuit, fSuit, newFrenchDeck } from '@/features/cards/engine/french';
import { mulberry32 } from '@/features/game/engine/rng';

export const FREECELL_TITLE = 'FreeCell';

export type FreecellMode = 'classic' | 'hard' | 'expert';
export const FREECELL_MODE_IDS: FreecellMode[] = ['classic', 'hard', 'expert'];
export const FREECELL_MODES: Record<FreecellMode, { label: string; description: string; cells: number }> = {
  classic: { label: 'Classico', description: '4 celle libere', cells: 4 },
  hard: { label: 'Difficile', description: '3 celle libere', cells: 3 },
  expert: { label: 'Esperto', description: '2 celle libere', cells: 2 },
};

export const FREECELL_COLUMNS = 8;
/** Ordine delle basi: una per seme. */
export const FOUNDATION_SUITS = FRENCH_SUITS;

export interface FreecellState {
  mode: FreecellMode;
  cells: (FCard | null)[];
  /** Valore della carta in cima a ogni base (0: vuota), nell'ordine di FOUNDATION_SUITS. */
  foundations: number[];
  /** Colonne: la carta in fondo (libera) è l'ultima. */
  columns: FCard[][];
}

export type FreecellLoc = { kind: 'column'; i: number } | { kind: 'cell'; i: number } | { kind: 'foundation'; i: number };

export function dealFreecell(mode: FreecellMode, seed: number): FreecellState {
  const deck = newFrenchDeck(mulberry32(seed));
  const columns: FCard[][] = Array.from({ length: FREECELL_COLUMNS }, () => []);
  deck.forEach((c, k) => columns[k % FREECELL_COLUMNS].push(c));
  return { mode, cells: Array(FREECELL_MODES[mode].cells).fill(null), foundations: [0, 0, 0, 0], columns };
}

export const isRed = (c: FCard) => {
  const s = fSuit(c);
  return s === 'H' || s === 'D';
};
const foundationOf = (c: FCard) => FOUNDATION_SUITS.indexOf(fSuit(c) as Exclude<FSuit, 'X'>);

/** `card` si può mettere sopra `onto` in una colonna. */
export const canStack = (card: FCard, onto: FCard) => fRank(onto) === fRank(card) + 1 && isRed(card) !== isRed(onto);
export const canFound = (s: FreecellState, c: FCard) => s.foundations[foundationOf(c)] === fRank(c) - 1;

/** Quante carte in fondo alla colonna formano una scala (scendendo di uno, colori alterni). */
export function runLength(col: FCard[]): number {
  if (col.length === 0) return 0;
  let n = 1;
  while (n < col.length && canStack(col[col.length - n], col[col.length - n - 1])) n++;
  return n;
}

/** Carte che si possono spostare insieme verso una colonna (vuota o no). */
export function maxMovable(s: FreecellState, toEmptyColumn: boolean): number {
  const freeCells = s.cells.filter((c) => c == null).length;
  const emptyCols = s.columns.filter((c) => c.length === 0).length - (toEmptyColumn ? 1 : 0);
  return (freeCells + 1) * 2 ** Math.max(0, emptyCols);
}

/** Carte spostate da `from` (le ultime `count` di una colonna, oppure la carta di una cella). */
function picked(s: FreecellState, from: FreecellLoc, count: number): FCard[] | null {
  if (from.kind === 'cell') {
    const c = s.cells[from.i];
    return c && count === 1 ? [c] : null;
  }
  if (from.kind !== 'column') return null;
  const col = s.columns[from.i];
  if (!col || count < 1 || count > runLength(col)) return null;
  return col.slice(col.length - count);
}

export function canMove(s: FreecellState, from: FreecellLoc, count: number, to: FreecellLoc): boolean {
  const cards = picked(s, from, count);
  if (!cards) return false;
  if (to.kind === from.kind && to.i === from.i) return false;
  if (to.kind === 'foundation') return count === 1 && canFound(s, cards[0]);
  if (to.kind === 'cell') return count === 1 && s.cells[to.i] === null;
  const dest = s.columns[to.i];
  if (!dest) return false;
  if (dest.length === 0) return count <= maxMovable(s, true);
  return canStack(cards[0], dest[dest.length - 1]) && count <= maxMovable(s, false);
}

/** Sposta le carte (senza mosse automatiche); se non si può, torna lo stesso stato. */
export function moveCards(s: FreecellState, from: FreecellLoc, count: number, to: FreecellLoc): FreecellState {
  if (!canMove(s, from, count, to)) return s;
  const cards = picked(s, from, count)!;
  const cells = s.cells.slice();
  const columns = s.columns.slice();
  const foundations = s.foundations.slice();
  if (from.kind === 'cell') cells[from.i] = null;
  else columns[from.i] = columns[from.i].slice(0, -count);
  if (to.kind === 'foundation') foundations[foundationOf(cards[0])]++;
  else if (to.kind === 'cell') cells[to.i] = cards[0];
  else columns[to.i] = [...columns[to.i], ...cards];
  return { ...s, cells, columns, foundations };
}

/**
 * Carta che conviene mandare subito alla base: Assi e Due sempre, le altre quando le due basi
 * dell'altro colore sono già arrivate almeno al valore sotto (nessuna carta può più servire a ospitarle).
 */
function safeToFound(s: FreecellState, c: FCard): boolean {
  if (!canFound(s, c)) return false;
  const r = fRank(c);
  if (r <= 2) return true;
  const red = isRed(c);
  return FOUNDATION_SUITS.every((suit, i) => (suit === 'H' || suit === 'D') === red || s.foundations[i] >= r - 1);
}

/** Le colonne scendono tutte senza interruzioni: la partita si chiude da sola. */
export const isSolvedPosition = (s: FreecellState) => s.columns.every((col) => col.every((c, k) => k === 0 || fRank(c) < fRank(col[k - 1])));

/** Manda alle basi le carte sicure (o tutte, se la partita ormai si chiude da sola). */
export function autoPlay(s: FreecellState): FreecellState {
  let cur = s;
  for (;;) {
    const all = isSolvedPosition(cur);
    const ok = (c: FCard) => (all ? canFound(cur, c) : safeToFound(cur, c));
    let next: FreecellState | null = null;
    const ci = cur.cells.findIndex((c) => c != null && ok(c));
    if (ci >= 0) next = moveCards(cur, { kind: 'cell', i: ci }, 1, { kind: 'foundation', i: 0 });
    else {
      const k = cur.columns.findIndex((col) => col.length > 0 && ok(col[col.length - 1]));
      if (k >= 0) next = moveCards(cur, { kind: 'column', i: k }, 1, { kind: 'foundation', i: 0 });
    }
    if (!next || next === cur) return cur;
    cur = next;
  }
}

/** Mossa del giocatore seguita dalle mosse automatiche alle basi. */
export function play(s: FreecellState, from: FreecellLoc, count: number, to: FreecellLoc): FreecellState {
  const next = moveCards(s, from, count, to);
  return next === s ? s : autoPlay(next);
}

/**
 * Quante carte spostare da `from` (selezionate a partire dalla `count`-esima dal fondo) verso `to`:
 * verso una colonna non vuota si usa la parte della scala che ci sta sopra. 0: la mossa non si può fare.
 */
export function countFor(s: FreecellState, from: FreecellLoc, count: number, to: FreecellLoc): number {
  if (from.kind !== 'column' || to.kind !== 'column' || s.columns[to.i].length === 0) return canMove(s, from, count, to) ? count : 0;
  for (let n = count; n >= 1; n--) if (canMove(s, from, n, to)) return n;
  return 0;
}

/**
 * Mossa "automatica" per le carte selezionate (tocco sulla stessa carta): alla base, poi sopra un'altra
 * colonna, poi in una colonna vuota, poi in una cella libera.
 */
export function bestMove(s: FreecellState, from: FreecellLoc, count: number): { to: FreecellLoc; count: number } | null {
  if (count === 1 && canMove(s, from, 1, { kind: 'foundation', i: 0 })) return { to: { kind: 'foundation', i: 0 }, count: 1 };
  const cols = s.columns.map((_, i) => i).filter((i) => !(from.kind === 'column' && from.i === i));
  for (const i of cols) {
    if (s.columns[i].length === 0) continue;
    const n = countFor(s, from, count, { kind: 'column', i });
    if (n === count) return { to: { kind: 'column', i }, count: n };
  }
  // una colonna intera non si sposta in un'altra colonna vuota (non servirebbe a niente)
  const wholeColumn = from.kind === 'column' && s.columns[from.i].length === count;
  if (!wholeColumn && from.kind !== 'cell') {
    const empty = cols.find((i) => s.columns[i].length === 0);
    if (empty != null && canMove(s, from, count, { kind: 'column', i: empty })) return { to: { kind: 'column', i: empty }, count };
  }
  if (from.kind === 'cell') {
    const empty = cols.find((i) => s.columns[i].length === 0);
    if (empty != null) return { to: { kind: 'column', i: empty }, count: 1 };
  }
  const cell = s.cells.findIndex((c) => c == null);
  if (count === 1 && from.kind === 'column' && cell >= 0) return { to: { kind: 'cell', i: cell }, count: 1 };
  // in mancanza d'altro: parte della scala sopra un'altra colonna
  for (const i of cols) {
    if (s.columns[i].length === 0) continue;
    const n = countFor(s, from, count, { kind: 'column', i });
    if (n > 0) return { to: { kind: 'column', i }, count: n };
  }
  return null;
}

export const isWon = (s: FreecellState) => s.foundations.every((f) => f === 13);

/** C'è almeno una mossa possibile. */
export function hasMoves(s: FreecellState): boolean {
  if (isWon(s)) return false;
  if (s.cells.some((c) => c == null) || s.columns.some((c) => c.length === 0)) return true;
  const tops: FCard[] = [...(s.cells.filter(Boolean) as FCard[]), ...s.columns.map((c) => c[c.length - 1])];
  if (tops.some((c) => canFound(s, c))) return true;
  // celle piene e nessuna colonna vuota: si sposta solo una carta alla volta sopra un'altra colonna
  return tops.some((c) => s.columns.some((col) => canStack(c, col[col.length - 1])));
}

export const cardsOnFoundations = (s: FreecellState) => s.foundations.reduce((a, b) => a + b, 0);
