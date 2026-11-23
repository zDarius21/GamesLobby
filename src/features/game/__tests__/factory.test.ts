import {
  CELLS,
  DIFFICULTIES,
  POOL,
  applyTransform,
  countSolutions,
  createPuzzle,
  dailySeed,
  gradePuzzle,
  isValidSolution,
  mulberry32,
  randomTransform,
  stringToGrid,
} from '../engine';

describe('trasformazioni', () => {
  it('preservano validità, unicità e difficoltà', () => {
    const rng = mulberry32(99);
    for (const [p, s] of POOL.hard.slice(0, 5)) {
      const t = randomTransform(rng);
      const puzzle = applyTransform(stringToGrid(p), t);
      const solution = applyTransform(stringToGrid(s), t);
      expect(isValidSolution(solution)).toBe(true);
      expect(countSolutions(puzzle)).toBe(1);
      expect(gradePuzzle(puzzle).level).toBe(gradePuzzle(stringToGrid(p)).level);
      puzzle.forEach((v, i) => v && expect(v).toBe(solution[i]));
    }
  });
});

describe('pool', () => {
  it.each(['hard', 'expert'] as const)('%s: tutti i puzzle sono validi e del livello giusto', (d) => {
    const expected = d === 'hard' ? 3 : 4;
    for (const [p, s] of POOL[d]) {
      const puzzle = stringToGrid(p);
      expect(puzzle).toHaveLength(CELLS);
      expect(isValidSolution(stringToGrid(s))).toBe(true);
      expect(gradePuzzle(puzzle).level).toBe(expected);
    }
  });
});

describe('createPuzzle', () => {
  it.each(DIFFICULTIES)('%s: deterministico e a soluzione unica', (d) => {
    const a = createPuzzle(d, 2026);
    const b = createPuzzle(d, 2026);
    expect(a.puzzle).toEqual(b.puzzle);
    expect(countSolutions(a.puzzle)).toBe(1);
  });
  it('seed giornaliero diverso ogni giorno', () => {
    expect(dailySeed('2026-11-17')).not.toBe(dailySeed('2026-11-18'));
  });
});
