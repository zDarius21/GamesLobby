/** Griglia 9x9 appiattita: indice = riga * 9 + colonna, 0 = cella vuota. */
export type Grid = number[];

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Facile',
  medium: 'Medio',
  hard: 'Difficile',
  expert: 'Esperto',
};

export interface Puzzle {
  puzzle: Grid;
  solution: Grid;
  difficulty: Difficulty;
  /** Livello di tecnica richiesto dal solver umano (1-4). */
  grade: number;
  clues: number;
}

export const SIZE = 9;
export const CELLS = 81;

export const rowOf = (i: number) => Math.floor(i / 9);
export const colOf = (i: number) => i % 9;
export const boxOf = (i: number) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

/** Le 27 unità: 9 righe, 9 colonne, 9 riquadri. */
export const UNITS: number[][] = (() => {
  const units: number[][] = [];
  for (let r = 0; r < 9; r++) units.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) units.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const r0 = Math.floor(b / 3) * 3;
    const c0 = (b % 3) * 3;
    const box: number[] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) box.push((r0 + r) * 9 + c0 + c);
    units.push(box);
  }
  return units;
})();

/** Per ogni cella: le 20 celle che condividono riga, colonna o riquadro. */
export const PEERS: number[][] = Array.from({ length: CELLS }, (_, i) => {
  const set = new Set<number>();
  for (const u of UNITS) if (u.includes(i)) for (const j of u) if (j !== i) set.add(j);
  return [...set];
});

export const gridToString = (g: Grid) => g.join('');
export const stringToGrid = (s: string): Grid => s.split('').map((ch) => (ch >= '1' && ch <= '9' ? Number(ch) : 0));
