/**
 * Solitario con le carte italiane (il solitario classico adattato al mazzo da 40): 7 colonne con 1…7 carte,
 * solo l'ultima scoperta; le altre 12 nel mazzo. Le basi, una per seme, vanno dall'Asso al Re.
 * Nelle colonne si scende di uno cambiando seme (o con qualsiasi seme nella modalità Facile);
 * in una colonna vuota va solo un Re (con le carte sopra). Le carte coperte si girano da sole quando restano in fondo.
 */
import { Card, rankOf, Suit, SUITS, suitOf, newDeck } from '@/features/cards/engine/deck';
import { mulberry32 } from '@/features/game/engine/rng';

export const ITALIAN_TITLE = 'Solitario italiano';

export type ItalianMode = 'easy' | 'classic' | 'hard';
export const ITALIAN_MODE_IDS: ItalianMode[] = ['easy', 'classic', 'hard'];
export const ITALIAN_MODES: Record<ItalianMode, { label: string; description: string; draw: number; anySuit: boolean }> = {
  easy: { label: 'Facile', description: 'si gira 1 carta, si scende con qualsiasi seme', draw: 1, anySuit: true },
  classic: { label: 'Classico', description: 'si gira 1 carta, si scende cambiando seme', draw: 1, anySuit: false },
  hard: { label: 'Difficile', description: 'si girano 3 carte, si scende cambiando seme', draw: 3, anySuit: false },
};

export const ITALIAN_COLUMNS = 7;
/** Ordine delle basi: una per seme. */
export const ITALIAN_FOUNDATIONS: Suit[] = SUITS;
const KING = 10;

export interface ItalianState {
  mode: ItalianMode;
  /** Colonne: la carta in fondo (libera) è l'ultima. */
  columns: Card[][];
  /** Quante carte di ogni colonna sono coperte (le prime). */
  hidden: number[];
  /** Mazzo coperto: la cima è l'ultima. */
  stock: Card[];
  /** Carte girate: la cima (l'unica che si usa) è l'ultima. */
  waste: Card[];
  /** Valore della carta in cima a ogni base (0: vuota), nell'ordine di ITALIAN_FOUNDATIONS. */
  foundations: number[];
}

export type ItalianLoc = { kind: 'column'; i: number } | { kind: 'waste' } | { kind: 'foundation' };

export function dealItalian(mode: ItalianMode, seed: number): ItalianState {
  const deck = newDeck(mulberry32(seed));
  const columns: Card[][] = [];
  let k = 0;
  for (let i = 0; i < ITALIAN_COLUMNS; i++) {
    columns.push(deck.slice(k, k + i + 1));
    k += i + 1;
  }
  return {
    mode,
    columns,
    hidden: columns.map((c) => c.length - 1),
    stock: deck.slice(k),
    waste: [],
    foundations: [0, 0, 0, 0],
  };
}

const foundationOf = (c: Card) => ITALIAN_FOUNDATIONS.indexOf(suitOf(c));
export const canFound = (s: ItalianState, c: Card) => s.foundations[foundationOf(c)] === rankOf(c) - 1;

/** `card` si può mettere sopra `onto` in una colonna. */
export const canStack = (s: ItalianState, card: Card, onto: Card) =>
  rankOf(onto) === rankOf(card) + 1 && (ITALIAN_MODES[s.mode].anySuit || suitOf(card) !== suitOf(onto));

/** Quante carte scoperte in fondo alla colonna formano una scala (si spostano insieme). */
export function runLength(s: ItalianState, i: number): number {
  const col = s.columns[i];
  if (col.length === 0) return 0;
  let n = 1;
  while (n < col.length - s.hidden[i] && canStack(s, col[col.length - n], col[col.length - n - 1])) n++;
  return n;
}

function picked(s: ItalianState, from: ItalianLoc, count: number): Card[] | null {
  if (from.kind === 'waste') return count === 1 && s.waste.length ? [s.waste[s.waste.length - 1]] : null;
  if (from.kind !== 'column') return null;
  const col = s.columns[from.i];
  if (!col || count < 1 || count > runLength(s, from.i)) return null;
  return col.slice(col.length - count);
}

export function canMove(s: ItalianState, from: ItalianLoc, count: number, to: ItalianLoc): boolean {
  const cards = picked(s, from, count);
  if (!cards) return false;
  if (to.kind === 'foundation') return count === 1 && canFound(s, cards[0]);
  if (to.kind !== 'column' || (from.kind === 'column' && from.i === to.i)) return false;
  const dest = s.columns[to.i];
  if (!dest) return false;
  if (dest.length === 0) return rankOf(cards[0]) === KING;
  return canStack(s, cards[0], dest[dest.length - 1]);
}

/** Gira la carta in fondo alla colonna, se è rimasta coperta. */
const flip = (columns: Card[][], hidden: number[]) => hidden.map((h, i) => Math.min(h, Math.max(0, columns[i].length - 1)));

export function moveCards(s: ItalianState, from: ItalianLoc, count: number, to: ItalianLoc): ItalianState {
  if (!canMove(s, from, count, to)) return s;
  const cards = picked(s, from, count)!;
  const columns = s.columns.slice();
  const foundations = s.foundations.slice();
  let waste = s.waste;
  if (from.kind === 'waste') waste = waste.slice(0, -1);
  else if (from.kind === 'column') columns[from.i] = columns[from.i].slice(0, -count);
  if (to.kind === 'foundation') foundations[foundationOf(cards[0])]++;
  else if (to.kind === 'column') columns[to.i] = [...columns[to.i], ...cards];
  return { ...s, columns, hidden: flip(columns, s.hidden), waste, foundations };
}

/** Gira 1 o 3 carte dal mazzo; a mazzo finito rimette gli scarti nel mazzo (quante volte si vuole). */
export function draw(s: ItalianState): ItalianState {
  if (s.stock.length > 0) {
    const n = Math.min(ITALIAN_MODES[s.mode].draw, s.stock.length);
    const taken = s.stock.slice(-n).reverse();
    return { ...s, stock: s.stock.slice(0, -n), waste: [...s.waste, ...taken] };
  }
  if (s.waste.length > 0) return { ...s, stock: s.waste.slice().reverse(), waste: [] };
  return s;
}

/** Carta che conviene mandare subito alla base: nessuna carta degli altri semi può più servire a ospitarla. */
function safeToFound(s: ItalianState, c: Card): boolean {
  if (!canFound(s, c)) return false;
  const r = rankOf(c);
  return r <= 2 || s.foundations.every((f) => f >= r - 1);
}

/** Mazzo e scarti finiti e tutte le carte scoperte: la partita si chiude da sola. */
export const isSolvedPosition = (s: ItalianState) => s.stock.length === 0 && s.waste.length === 0 && s.hidden.every((h) => h === 0);

/** Manda alle basi le carte sicure (o tutte, se la partita ormai si chiude da sola). */
export function autoPlay(s: ItalianState): ItalianState {
  let cur = s;
  for (;;) {
    const all = isSolvedPosition(cur);
    const ok = (c: Card) => (all ? canFound(cur, c) : safeToFound(cur, c));
    let next: ItalianState | null = null;
    const top = cur.waste[cur.waste.length - 1];
    if (top && ok(top)) next = moveCards(cur, { kind: 'waste' }, 1, { kind: 'foundation' });
    else {
      const k = cur.columns.findIndex((col) => col.length > 0 && ok(col[col.length - 1]));
      if (k >= 0) next = moveCards(cur, { kind: 'column', i: k }, 1, { kind: 'foundation' });
    }
    if (!next || next === cur) return cur;
    cur = next;
  }
}

/** Mossa del giocatore seguita dalle mosse automatiche alle basi. */
export function play(s: ItalianState, from: ItalianLoc, count: number, to: ItalianLoc): ItalianState {
  const next = moveCards(s, from, count, to);
  return next === s ? s : autoPlay(next);
}

/** Verso una colonna si sposta la parte della selezione che ci sta sopra. 0: non si può. */
export function countFor(s: ItalianState, from: ItalianLoc, count: number, to: ItalianLoc): number {
  if (from.kind !== 'column' || to.kind !== 'column') return canMove(s, from, count, to) ? count : 0;
  for (let n = count; n >= 1; n--) if (canMove(s, from, n, to)) return n;
  return 0;
}

/** Mossa "automatica" per le carte selezionate: alla base, poi sopra un'altra colonna, poi in una colonna vuota. */
export function bestMove(s: ItalianState, from: ItalianLoc, count: number): { to: ItalianLoc; count: number } | null {
  if (count === 1 && canMove(s, from, 1, { kind: 'foundation' })) return { to: { kind: 'foundation' }, count: 1 };
  const cols = s.columns.map((_, i) => i).filter((i) => !(from.kind === 'column' && from.i === i));
  for (const i of cols) if (s.columns[i].length > 0 && canMove(s, from, count, { kind: 'column', i })) return { to: { kind: 'column', i }, count };
  // un Re già in cima a una colonna non si sposta in un'altra colonna vuota (non servirebbe a niente)
  const wholeColumn = from.kind === 'column' && s.columns[from.i].length === count;
  const empty = cols.find((i) => s.columns[i].length === 0);
  if (!wholeColumn && empty != null && canMove(s, from, count, { kind: 'column', i: empty })) return { to: { kind: 'column', i: empty }, count };
  for (const i of cols) {
    const n = s.columns[i].length > 0 ? countFor(s, from, count, { kind: 'column', i }) : 0;
    if (n > 0) return { to: { kind: 'column', i }, count: n };
  }
  return null;
}

export const isWon = (s: ItalianState) => s.foundations.every((f) => f === KING);

/** Carte che arrivano in cima agli scarti continuando a girare il mazzo (senza giocarne nessuna). */
export function reachableWaste(s: ItalianState): Card[] {
  const seen = new Set<Card>();
  let cur = s;
  const total = s.stock.length + s.waste.length;
  for (let k = 0; k <= 2 * total + 2; k++) {
    const top = cur.waste[cur.waste.length - 1];
    if (top) seen.add(top);
    cur = draw(cur);
  }
  return [...seen];
}

/**
 * La partita può ancora andare avanti con una mossa utile: una carta alla base, una carta del mazzo
 * in una colonna, oppure uno spostamento nelle colonne che scopre una carta coperta, che libera una
 * carta per la base o un posto per una carta del mazzo. Spostare scale avanti e indietro non conta.
 */
export function hasMoves(s: ItalianState): boolean {
  if (isWon(s)) return false;
  const fromStock = reachableWaste(s);
  const tops = s.columns.filter((c) => c.length > 0).map((c) => c[c.length - 1]);
  const emptyCol = s.columns.some((c) => c.length === 0);
  const placeable = (c: Card) => canFound(s, c) || tops.some((t) => canStack(s, c, t)) || (emptyCol && rankOf(c) === KING);
  if (fromStock.some(placeable)) return true;
  if (tops.some((c) => canFound(s, c))) return true;
  // la carta che resta in fondo dopo lo spostamento serve a qualcosa
  const usefulAfter = (c: Card) => canFound(s, c) || fromStock.some((w) => canStack(s, w, c));
  for (let i = 0; i < ITALIAN_COLUMNS; i++) {
    const col = s.columns[i];
    const run = runLength(s, i);
    for (let n = 1; n <= run; n++) {
      const reveals = n === col.length - s.hidden[i] && s.hidden[i] > 0;
      const below = col.length - n - 1;
      const exposes = below >= 0 && below >= s.hidden[i] && usefulAfter(col[below]);
      if (!reveals && !exposes) continue;
      for (let j = 0; j < ITALIAN_COLUMNS; j++) if (canMove(s, { kind: 'column', i }, n, { kind: 'column', i: j })) return true;
    }
  }
  return false;
}

export const cardsOnFoundations = (s: ItalianState) => s.foundations.reduce((a, b) => a + b, 0);
