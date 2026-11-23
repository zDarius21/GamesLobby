import { gradePuzzle } from './humanSolver';
import { Rng, mulberry32, randomSeed, shuffle } from './rng';
import { countSolutions, solve } from './solver';
import { CELLS, Difficulty, Grid, Puzzle } from './types';

interface Profile {
  /** Livello di tecnica richiesto (vedi humanSolver). */
  grade: number;
  minClues: number;
  maxClues: number;
}

export const PROFILES: Record<Difficulty, Profile> = {
  easy: { grade: 1, minClues: 36, maxClues: 40 },
  medium: { grade: 2, minClues: 28, maxClues: 34 },
  hard: { grade: 3, minClues: 22, maxClues: 30 },
  expert: { grade: 4, minClues: 17, maxClues: 27 },
};

const MAX_ATTEMPTS = 80;

/** Griglia completa casuale e valida. */
export function generateSolvedGrid(rng: Rng): Grid {
  const solved = solve(new Array(CELLS).fill(0), rng);
  if (!solved) throw new Error('Impossibile generare una griglia');
  return solved;
}

/**
 * Livello del puzzle, oppure 0 se la soluzione non è unica.
 * Scorciatoia: se il solver logico lo risolve, la soluzione è necessariamente unica
 * e si evita il costoso conteggio delle soluzioni.
 */
function gradeIfUnique(puzzle: Grid): number {
  const g = gradePuzzle(puzzle);
  if (g.solved) return g.level;
  return countSolutions(puzzle, 2) === 1 ? 4 : 0;
}

/**
 * Scava rimuovendo indizi in ordine casuale finché resta unico e non supera `maxGrade`.
 * Si ferma a `stopAtClues` indizi o quando non si può togliere altro.
 */
function dig(solution: Grid, rng: Rng, maxGrade: number, stopAtClues: number) {
  const puzzle = solution.slice();
  let clues = CELLS;
  let grade = 1;
  for (const idx of shuffle([...Array(CELLS).keys()], rng)) {
    if (clues <= stopAtClues) break;
    const saved = puzzle[idx];
    puzzle[idx] = 0;
    const g = maxGrade < 4 ? quickGrade(puzzle, maxGrade) : gradeIfUnique(puzzle);
    if (g === 0 || g > maxGrade) {
      puzzle[idx] = saved;
      continue;
    }
    clues--;
    grade = g;
  }
  return { puzzle, grade, clues };
}

/** Come gradeIfUnique ma, se il livello supererebbe `maxGrade`, non verifica l'unicità. */
function quickGrade(puzzle: Grid, maxGrade: number): number {
  const g = gradePuzzle(puzzle);
  return g.solved ? g.level : maxGrade + 1;
}

/**
 * Per Difficile: parte da un puzzle minimale (spesso di livello 4) e rimette
 * indizi dalla soluzione finché il livello scende esattamente a quello richiesto.
 */
function fillBack(solution: Grid, start: Grid, target: number, maxClues: number, rng: Rng) {
  const puzzle = start.slice();
  let clues = puzzle.filter(Boolean).length;
  while (clues < maxClues) {
    const empty = shuffle(
      [...Array(CELLS).keys()].filter((i) => !puzzle[i]),
      rng,
    );
    let fallback = -1;
    for (const i of empty) {
      puzzle[i] = solution[i];
      const g = gradePuzzle(puzzle).level;
      if (g === target) return { puzzle, grade: g, clues: clues + 1 };
      if (g > target && fallback === -1) fallback = i;
      puzzle[i] = 0;
    }
    if (fallback === -1) break; // ogni indizio aggiunto rende il puzzle troppo facile
    puzzle[fallback] = solution[fallback];
    clues++;
  }
  return null;
}

function attempt(difficulty: Difficulty, rng: Rng): Omit<Puzzle, 'difficulty'> | null {
  const p = PROFILES[difficulty];
  const solution = generateSolvedGrid(rng);

  if (difficulty === 'easy') {
    const target = p.minClues + Math.floor(rng() * (p.maxClues - p.minClues + 1));
    const r = dig(solution, rng, 1, target);
    return { puzzle: r.puzzle, solution, grade: 1, clues: r.clues };
  }
  if (difficulty === 'medium') {
    const target = p.minClues + Math.floor(rng() * 4);
    const r = dig(solution, rng, 2, target);
    if (r.grade !== 2 || r.clues > p.maxClues) return null;
    return { puzzle: r.puzzle, solution, grade: 2, clues: r.clues };
  }
  // Difficile ed Esperto partono da un puzzle minimale.
  const minimal = dig(solution, rng, 4, p.minClues);
  if (difficulty === 'expert') {
    if (minimal.grade !== 4 || minimal.clues > p.maxClues) return null;
    return { puzzle: minimal.puzzle, solution, grade: 4, clues: minimal.clues };
  }
  if (minimal.grade < 3) return null;
  if (minimal.grade === 3 && minimal.clues <= p.maxClues) {
    return { puzzle: minimal.puzzle, solution, grade: 3, clues: minimal.clues };
  }
  const r = fillBack(solution, minimal.puzzle, 3, p.maxClues, rng);
  return r ? { ...r, solution } : null;
}

/**
 * Genera un sudoku con soluzione unica della difficoltà richiesta.
 * Con lo stesso seed restituisce sempre lo stesso puzzle (usato per la sfida giornaliera).
 */
export function generatePuzzle(difficulty: Difficulty, seed: number = randomSeed()): Puzzle {
  const rng = mulberry32(seed);
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const r = attempt(difficulty, rng);
    if (r) return { ...r, difficulty };
  }
  // Ripiego molto improbabile: un puzzle Medio, comunque a soluzione unica.
  const solution = generateSolvedGrid(rng);
  const r = dig(solution, rng, 2, PROFILES.medium.minClues);
  return { puzzle: r.puzzle, solution, difficulty, grade: r.grade, clues: r.clues };
}
