import { generatePuzzle } from './generator';
import { POOL } from './pool';
import { hashString, mulberry32, randomSeed } from './rng';
import { applyTransform, randomTransform } from './transform';
import { Difficulty, Puzzle, stringToGrid } from './types';

/**
 * Puzzle da usare nell'app.
 * - Facile/Medio: generati al momento (pochi millisecondi).
 * - Difficile/Esperto: presi dal pool pre-generato e rimescolati con una trasformazione
 *   casuale che preserva unicità e difficoltà → istantanei anche su telefoni lenti.
 * Deterministico: stesso seed → stesso puzzle.
 */
export function createPuzzle(difficulty: Difficulty, seed: number = randomSeed()): Puzzle {
  if (difficulty === 'easy' || difficulty === 'medium') return generatePuzzle(difficulty, seed);
  const rng = mulberry32(seed);
  const entries = POOL[difficulty];
  const [p, s] = entries[Math.floor(rng() * entries.length)];
  const t = randomTransform(rng);
  const puzzle = applyTransform(stringToGrid(p), t);
  const solution = applyTransform(stringToGrid(s), t);
  return {
    puzzle,
    solution,
    difficulty,
    grade: difficulty === 'hard' ? 3 : 4,
    clues: puzzle.filter(Boolean).length,
  };
}

/** Seed della sfida giornaliera (Fase 3): uguale per tutti nello stesso giorno. */
export function dailySeed(isoDate: string): number {
  return hashString(`sudoku+:${isoDate}`);
}
