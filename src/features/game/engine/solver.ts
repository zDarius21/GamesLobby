import { CELLS, Grid, boxOf, colOf, rowOf } from './types';
import type { Rng } from './rng';

const ALL = 0x3fe; // bit 1..9

function popcount(x: number): number {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

interface State {
  grid: Grid;
  rows: number[];
  cols: number[];
  boxes: number[];
}

function init(grid: Grid): State | null {
  const rows = new Array(9).fill(0);
  const cols = new Array(9).fill(0);
  const boxes = new Array(9).fill(0);
  for (let i = 0; i < CELLS; i++) {
    const v = grid[i];
    if (!v) continue;
    const bit = 1 << v;
    const r = rowOf(i), c = colOf(i), b = boxOf(i);
    if (rows[r] & bit || cols[c] & bit || boxes[b] & bit) return null; // griglia non valida
    rows[r] |= bit;
    cols[c] |= bit;
    boxes[b] |= bit;
  }
  return { grid: grid.slice(), rows, cols, boxes };
}

/**
 * Backtracking con euristica MRV (cella con meno candidati).
 * Si ferma dopo `limit` soluzioni. Se `rng` è fornito, prova i candidati in ordine casuale.
 */
function search(s: State, limit: number, out: Grid[], rng?: Rng): number {
  let best = -1;
  let bestMask = 0;
  let bestCount = 10;
  for (let i = 0; i < CELLS; i++) {
    if (s.grid[i]) continue;
    const mask = ALL & ~(s.rows[rowOf(i)] | s.cols[colOf(i)] | s.boxes[boxOf(i)]);
    const n = popcount(mask);
    if (n === 0) return 0;
    if (n < bestCount) {
      best = i;
      bestMask = mask;
      bestCount = n;
      if (n === 1) break;
    }
  }
  if (best === -1) {
    out.push(s.grid.slice());
    return 1;
  }
  const digits: number[] = [];
  for (let d = 1; d <= 9; d++) if (bestMask & (1 << d)) digits.push(d);
  if (rng) {
    for (let k = digits.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [digits[k], digits[j]] = [digits[j], digits[k]];
    }
  }
  const r = rowOf(best), c = colOf(best), b = boxOf(best);
  let found = 0;
  for (const d of digits) {
    const bit = 1 << d;
    s.grid[best] = d;
    s.rows[r] |= bit;
    s.cols[c] |= bit;
    s.boxes[b] |= bit;
    found += search(s, limit - found, out, rng);
    s.grid[best] = 0;
    s.rows[r] &= ~bit;
    s.cols[c] &= ~bit;
    s.boxes[b] &= ~bit;
    if (found >= limit) break;
  }
  return found;
}

/** Restituisce la (prima) soluzione, oppure null se non esiste. */
export function solve(grid: Grid, rng?: Rng): Grid | null {
  const s = init(grid);
  if (!s) return null;
  const out: Grid[] = [];
  search(s, 1, out, rng);
  return out[0] ?? null;
}

/** Conta le soluzioni fino a `limit` (default 2: basta per verificare l'unicità). */
export function countSolutions(grid: Grid, limit = 2): number {
  const s = init(grid);
  if (!s) return 0;
  return search(s, limit, []);
}

export function hasUniqueSolution(grid: Grid): boolean {
  return countSolutions(grid, 2) === 1;
}

/** Verifica che una griglia completa rispetti tutte le regole. */
export function isValidSolution(grid: Grid): boolean {
  if (grid.length !== CELLS || grid.some((v) => v < 1 || v > 9)) return false;
  return init(grid) !== null;
}
