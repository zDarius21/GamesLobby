import { CELLS, Grid, PEERS, UNITS, boxOf, colOf, rowOf } from './types';

/**
 * Solver "umano" usato per classificare la difficoltà.
 * Livelli di tecnica:
 *  1 – singolo nudo, singolo nascosto
 *  2 – pointing, box/line reduction, coppia nuda
 *  3 – coppia nascosta, tripla nuda, X-Wing
 *  4 – nessuna tecnica basta: serve tentativo/backtracking
 */
export interface GradeResult {
  solved: boolean;
  /** Livello massimo di tecnica usato (4 se bloccato). */
  level: number;
  grid: Grid;
}

const bitCount = (x: number) => {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
};
const firstDigit = (mask: number) => {
  for (let d = 1; d <= 9; d++) if (mask & (1 << d)) return d;
  return 0;
};

const ROWS = UNITS.slice(0, 9);
const COLS = UNITS.slice(9, 18);
const BOXES = UNITS.slice(18, 27);

class Board {
  grid: Grid;
  cand: number[];
  constructor(grid: Grid) {
    this.grid = grid.slice();
    this.cand = new Array(CELLS).fill(0);
    for (let i = 0; i < CELLS; i++) {
      if (this.grid[i]) continue;
      let m = 0x3fe;
      for (const p of PEERS[i]) if (this.grid[p]) m &= ~(1 << this.grid[p]);
      this.cand[i] = m;
    }
  }
  place(i: number, d: number) {
    this.grid[i] = d;
    this.cand[i] = 0;
    const bit = 1 << d;
    for (const p of PEERS[i]) this.cand[p] &= ~bit;
  }
  /** Rimuove candidati; restituisce true se qualcosa è cambiato. */
  eliminate(i: number, mask: number): boolean {
    if (this.grid[i] || !(this.cand[i] & mask)) return false;
    this.cand[i] &= ~mask;
    return true;
  }
  solved() {
    return this.grid.every((v) => v !== 0);
  }
  broken() {
    for (let i = 0; i < CELLS; i++) if (!this.grid[i] && !this.cand[i]) return true;
    return false;
  }
}

// ---- Livello 1 ----
function nakedSingle(b: Board): boolean {
  for (let i = 0; i < CELLS; i++) {
    if (!b.grid[i] && bitCount(b.cand[i]) === 1) {
      b.place(i, firstDigit(b.cand[i]));
      return true;
    }
  }
  return false;
}

function hiddenSingle(b: Board): boolean {
  for (const unit of UNITS) {
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      let pos = -1;
      let count = 0;
      for (const i of unit) {
        if (b.grid[i] === d) {
          count = -1;
          break;
        }
        if (b.cand[i] & bit) {
          pos = i;
          count++;
        }
      }
      if (count === 1) {
        b.place(pos, d);
        return true;
      }
    }
  }
  return false;
}

// ---- Livello 2 ----
function pointingAndClaiming(b: Board): boolean {
  let changed = false;
  for (let d = 1; d <= 9; d++) {
    const bit = 1 << d;
    // Pointing: in un riquadro il candidato sta su una sola riga/colonna.
    for (const box of BOXES) {
      const cells = box.filter((i) => b.cand[i] & bit);
      if (cells.length < 2) continue;
      const r = rowOf(cells[0]);
      if (cells.every((i) => rowOf(i) === r)) {
        for (const i of ROWS[r]) if (!box.includes(i)) changed = b.eliminate(i, bit) || changed;
      }
      const c = colOf(cells[0]);
      if (cells.every((i) => colOf(i) === c)) {
        for (const i of COLS[c]) if (!box.includes(i)) changed = b.eliminate(i, bit) || changed;
      }
      if (changed) return true;
    }
    // Box/line: in una riga/colonna il candidato sta in un solo riquadro.
    for (const line of [...ROWS, ...COLS]) {
      const cells = line.filter((i) => b.cand[i] & bit);
      if (cells.length < 2) continue;
      const bx = boxOf(cells[0]);
      if (cells.every((i) => boxOf(i) === bx)) {
        for (const i of BOXES[bx]) if (!line.includes(i)) changed = b.eliminate(i, bit) || changed;
      }
      if (changed) return true;
    }
  }
  return false;
}

function nakedSubset(b: Board, size: number): boolean {
  for (const unit of UNITS) {
    const empty = unit.filter((i) => !b.grid[i] && bitCount(b.cand[i]) <= size);
    if (empty.length < size) continue;
    const combos = combinations(empty, size);
    for (const combo of combos) {
      let mask = 0;
      for (const i of combo) mask |= b.cand[i];
      if (bitCount(mask) !== size) continue;
      let changed = false;
      for (const i of unit) if (!combo.includes(i)) changed = b.eliminate(i, mask) || changed;
      if (changed) return true;
    }
  }
  return false;
}

// ---- Livello 3 ----
function hiddenPair(b: Board): boolean {
  for (const unit of UNITS) {
    const positions: number[][] = [];
    for (let d = 1; d <= 9; d++) positions[d] = unit.filter((i) => b.cand[i] & (1 << d));
    for (let d1 = 1; d1 <= 8; d1++) {
      if (positions[d1].length !== 2) continue;
      for (let d2 = d1 + 1; d2 <= 9; d2++) {
        const p1 = positions[d1], p2 = positions[d2];
        if (p2.length !== 2 || p1[0] !== p2[0] || p1[1] !== p2[1]) continue;
        const keep = (1 << d1) | (1 << d2);
        let changed = false;
        for (const i of p1) changed = b.eliminate(i, 0x3fe & ~keep) || changed;
        if (changed) return true;
      }
    }
  }
  return false;
}

function xWing(b: Board): boolean {
  for (let d = 1; d <= 9; d++) {
    const bit = 1 << d;
    for (const [lines, cross, pos] of [
      [ROWS, COLS, colOf],
      [COLS, ROWS, rowOf],
    ] as const) {
      const pairs: { line: number; a: number; b: number }[] = [];
      lines.forEach((line, li) => {
        const cells = line.filter((i) => b.cand[i] & bit);
        if (cells.length === 2) pairs.push({ line: li, a: pos(cells[0]), b: pos(cells[1]) });
      });
      for (let x = 0; x < pairs.length; x++) {
        for (let y = x + 1; y < pairs.length; y++) {
          if (pairs[x].a !== pairs[y].a || pairs[x].b !== pairs[y].b) continue;
          let changed = false;
          for (const k of [pairs[x].a, pairs[x].b]) {
            for (const i of cross[k]) {
              const li = lines === ROWS ? rowOf(i) : colOf(i);
              if (li !== pairs[x].line && li !== pairs[y].line) changed = b.eliminate(i, bit) || changed;
            }
          }
          if (changed) return true;
        }
      }
    }
  }
  return false;
}

function combinations<T>(arr: T[], k: number): T[][] {
  const out: T[][] = [];
  const rec = (start: number, acc: T[]) => {
    if (acc.length === k) {
      out.push(acc.slice());
      return;
    }
    for (let i = start; i < arr.length; i++) {
      acc.push(arr[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

const TECHNIQUES: { level: number; run: (b: Board) => boolean }[] = [
  { level: 1, run: nakedSingle },
  { level: 1, run: hiddenSingle },
  { level: 2, run: pointingAndClaiming },
  { level: 2, run: (b) => nakedSubset(b, 2) },
  { level: 3, run: hiddenPair },
  { level: 3, run: (b) => nakedSubset(b, 3) },
  { level: 3, run: xWing },
];

/** Prova a risolvere con sole tecniche logiche, applicando sempre la più semplice disponibile. */
export function gradePuzzle(grid: Grid, maxLevel = 3): GradeResult {
  const b = new Board(grid);
  let level = 1;
  while (!b.solved()) {
    if (b.broken()) return { solved: false, level: 4, grid: b.grid };
    let progressed = false;
    for (const t of TECHNIQUES) {
      if (t.level > maxLevel) break;
      if (t.run(b)) {
        level = Math.max(level, t.level);
        progressed = true;
        break;
      }
    }
    if (!progressed) return { solved: false, level: 4, grid: b.grid };
  }
  return { solved: true, level, grid: b.grid };
}
