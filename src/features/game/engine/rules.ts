import { CELLS, Grid, PEERS, UNITS } from './types';

export const MAX_HINTS = 3;
const HISTORY_LIMIT = 300;

/** Stato puro di una partita (serializzabile in JSON). */
export interface Board {
  puzzle: Grid; // indizi iniziali (immutabili)
  solution: Grid;
  values: Grid; // valori correnti (indizi inclusi)
  notes: number[]; // bitmask note per cella (bit 1..9)
  mistakes: number;
  hintsUsed: number;
  /** Celle rivelate con un suggerimento (non modificabili). */
  hinted: number[];
  past: Snapshot[];
  future: Snapshot[];
}

export interface Snapshot {
  values: Grid;
  notes: number[];
}

export type MoveFeedback = 'none' | 'placed' | 'mistake' | 'unit' | 'won' | 'note';

export interface MoveResult {
  board: Board;
  feedback: MoveFeedback;
}

export function createBoard(puzzle: Grid, solution: Grid): Board {
  return {
    puzzle: puzzle.slice(),
    solution: solution.slice(),
    values: puzzle.slice(),
    notes: new Array(CELLS).fill(0),
    mistakes: 0,
    hintsUsed: 0,
    hinted: [],
    past: [],
    future: [],
  };
}

export const isGiven = (b: Board, i: number) => b.puzzle[i] !== 0 || b.hinted.includes(i);
export const isWrong = (b: Board, i: number) => b.values[i] !== 0 && b.values[i] !== b.solution[i];
export const isWon = (b: Board) => b.values.every((v, i) => v === b.solution[i]);

/** Percentuale di celle (inizialmente vuote) riempite correttamente. */
export function progress(b: Board): number {
  let total = 0;
  let done = 0;
  for (let i = 0; i < CELLS; i++) {
    if (b.puzzle[i]) continue;
    total++;
    if (b.values[i] === b.solution[i]) done++;
  }
  return total === 0 ? 1 : done / total;
}

/** Quante volte ogni cifra è già piazzata correttamente (per il tastierino). */
export function digitCounts(b: Board): number[] {
  const counts = new Array(10).fill(0);
  for (let i = 0; i < CELLS; i++) if (b.values[i] && b.values[i] === b.solution[i]) counts[b.values[i]]++;
  return counts;
}

function snapshot(b: Board): Snapshot {
  return { values: b.values.slice(), notes: b.notes.slice() };
}

function withHistory(b: Board): Board {
  const past = [...b.past, snapshot(b)];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { ...b, past, future: [] };
}

function completesUnit(values: Grid, solution: Grid, i: number): boolean {
  return UNITS.some((u) => u.includes(i) && u.every((j) => values[j] === solution[j]));
}

/** Inserisce un numero (o lo toglie se è già lo stesso). */
export function setValue(b: Board, i: number, digit: number): MoveResult {
  if (isGiven(b, i) || b.values[i] === b.solution[i]) return { board: b, feedback: 'none' };
  const next = withHistory(b);
  const values = next.values.slice();
  const notes = next.notes.slice();

  if (values[i] === digit) {
    values[i] = 0;
    return { board: { ...next, values, notes }, feedback: 'placed' };
  }

  values[i] = digit;
  notes[i] = 0;
  let mistakes = next.mistakes;
  let feedback: MoveFeedback = 'placed';

  if (digit !== b.solution[i]) {
    mistakes++;
    feedback = 'mistake';
  } else {
    // Toglie automaticamente la cifra dalle note delle celle collegate.
    const bit = 1 << digit;
    for (const p of PEERS[i]) notes[p] &= ~bit;
    if (completesUnit(values, b.solution, i)) feedback = 'unit';
  }

  const board = { ...next, values, notes, mistakes };
  if (isWon(board)) feedback = 'won';
  return { board, feedback };
}

/** Attiva/disattiva una nota a matita. */
export function toggleNote(b: Board, i: number, digit: number): MoveResult {
  if (isGiven(b, i) || (b.values[i] !== 0 && b.values[i] === b.solution[i])) {
    return { board: b, feedback: 'none' };
  }
  const next = withHistory(b);
  const values = next.values.slice();
  const notes = next.notes.slice();
  values[i] = 0; // una nota sostituisce un valore errato
  notes[i] ^= 1 << digit;
  return { board: { ...next, values, notes }, feedback: 'note' };
}

export function erase(b: Board, i: number): MoveResult {
  if (isGiven(b, i) || (b.values[i] !== 0 && b.values[i] === b.solution[i])) {
    return { board: b, feedback: 'none' };
  }
  if (b.values[i] === 0 && b.notes[i] === 0) return { board: b, feedback: 'none' };
  const next = withHistory(b);
  const values = next.values.slice();
  const notes = next.notes.slice();
  values[i] = 0;
  notes[i] = 0;
  return { board: { ...next, values, notes }, feedback: 'placed' };
}

/**
 * Rivela una cella. Usa quella selezionata se vuota o errata,
 * altrimenti la cella vuota con meno candidati (la più "utile").
 */
export function useHint(b: Board, selected: number | null): MoveResult & { cell: number | null } {
  if (b.hintsUsed >= MAX_HINTS) return { board: b, feedback: 'none', cell: null };
  let target: number | null = null;
  if (selected !== null && b.values[selected] !== b.solution[selected]) target = selected;
  if (target === null) {
    let bestCount = 10;
    for (let i = 0; i < CELLS; i++) {
      if (b.values[i] === b.solution[i]) continue;
      const used = new Set(PEERS[i].map((p) => b.values[p]).filter(Boolean));
      const count = 9 - used.size;
      if (count < bestCount) {
        bestCount = count;
        target = i;
      }
    }
  }
  if (target === null) return { board: b, feedback: 'none', cell: null };

  const next = withHistory(b);
  const values = next.values.slice();
  const notes = next.notes.slice();
  const digit = b.solution[target];
  values[target] = digit;
  notes[target] = 0;
  for (const p of PEERS[target]) notes[p] &= ~(1 << digit);
  const board: Board = {
    ...next,
    values,
    notes,
    hintsUsed: b.hintsUsed + 1,
    hinted: [...b.hinted, target],
    // Un suggerimento non si può annullare.
    past: [],
    future: [],
  };
  return { board, feedback: isWon(board) ? 'won' : 'placed', cell: target };
}

export function undo(b: Board): Board {
  if (b.past.length === 0) return b;
  const prev = b.past[b.past.length - 1];
  return {
    ...b,
    values: prev.values,
    notes: prev.notes,
    past: b.past.slice(0, -1),
    future: [snapshot(b), ...b.future],
  };
}

export function redo(b: Board): Board {
  if (b.future.length === 0) return b;
  const [nextSnap, ...rest] = b.future;
  return {
    ...b,
    values: nextSnap.values,
    notes: nextSnap.notes,
    past: [...b.past, snapshot(b)],
    future: rest,
  };
}
