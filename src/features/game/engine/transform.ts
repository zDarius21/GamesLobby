import { Rng, shuffle } from './rng';
import { CELLS, Grid } from './types';

/**
 * Trasformazioni che preservano la validità di un sudoku (e quindi unicità e difficoltà):
 * permutazione delle cifre, delle righe dentro ogni banda, delle bande,
 * delle colonne dentro ogni pila, delle pile e trasposizione.
 */
export interface Transform {
  digits: number[]; // digits[d] = nuova cifra per d (indice 0 inutilizzato)
  rows: number[]; // rows[newRow] = vecchia riga
  cols: number[];
  transpose: boolean;
}

function lineOrder(rng: Rng): number[] {
  const bands = shuffle([0, 1, 2], rng);
  const out: number[] = [];
  for (const b of bands) for (const r of shuffle([0, 1, 2], rng)) out.push(b * 3 + r);
  return out;
}

export function randomTransform(rng: Rng): Transform {
  return {
    digits: [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)],
    rows: lineOrder(rng),
    cols: lineOrder(rng),
    transpose: rng() < 0.5,
  };
}

export function applyTransform(grid: Grid, t: Transform): Grid {
  const out: Grid = new Array(CELLS).fill(0);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const src = t.rows[r] * 9 + t.cols[c];
      const dst = t.transpose ? c * 9 + r : r * 9 + c;
      const v = grid[src];
      out[dst] = v ? t.digits[v] : 0;
    }
  }
  return out;
}
