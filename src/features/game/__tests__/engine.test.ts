import {
  CELLS,
  DIFFICULTIES,
  PROFILES,
  countSolutions,
  generatePuzzle,
  generateSolvedGrid,
  gradePuzzle,
  hashString,
  isValidSolution,
  mulberry32,
  solve,
  stringToGrid,
} from '../engine';

// Puzzle classico a soluzione unica.
const KNOWN = stringToGrid(
  '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
);
const KNOWN_SOLUTION = stringToGrid(
  '534678912672195348198342567859761423426853791713924856961537284287419635345286179',
);

describe('rng', () => {
  it('è deterministico con lo stesso seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });
  it('produce valori in [0, 1)', () => {
    const r = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it('hash di date diverse è diverso', () => {
    expect(hashString('2026-11-17')).not.toBe(hashString('2026-11-18'));
  });
});

describe('solver', () => {
  it('risolve un puzzle noto', () => {
    expect(solve(KNOWN)).toEqual(KNOWN_SOLUTION);
  });
  it('riconosce la soluzione unica', () => {
    expect(countSolutions(KNOWN)).toBe(1);
  });
  it('rileva soluzioni multiple', () => {
    const g = KNOWN.slice();
    // Togliendo molti indizi la soluzione non è più unica.
    for (let i = 0; i < 40; i++) g[i] = 0;
    expect(countSolutions(g)).toBe(2);
  });
  it('restituisce null per una griglia contraddittoria', () => {
    const g = KNOWN.slice();
    g[2] = 5; // due 5 nella prima riga
    expect(solve(g)).toBeNull();
  });
  it('valida una soluzione completa', () => {
    expect(isValidSolution(KNOWN_SOLUTION)).toBe(true);
    const bad = KNOWN_SOLUTION.slice();
    [bad[0], bad[1]] = [bad[1], bad[0]];
    expect(isValidSolution(bad)).toBe(false);
  });
  it('genera griglie complete valide', () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 5; i++) expect(isValidSolution(generateSolvedGrid(rng))).toBe(true);
  });
});

describe('human solver', () => {
  it('risolve un puzzle facile con sole tecniche di base', () => {
    const r = gradePuzzle(KNOWN);
    expect(r.solved).toBe(true);
    expect(r.level).toBe(1);
    expect(r.grid).toEqual(KNOWN_SOLUTION);
  });
});

describe('generator', () => {
  it.each(DIFFICULTIES)('%s: soluzione unica, coerente e del livello giusto', (difficulty) => {
    for (let seed = 1; seed <= 3; seed++) {
      const p = generatePuzzle(difficulty, seed * 1000 + 17);
      expect(p.puzzle).toHaveLength(CELLS);
      expect(countSolutions(p.puzzle)).toBe(1);
      expect(isValidSolution(p.solution)).toBe(true);
      // Gli indizi coincidono con la soluzione.
      p.puzzle.forEach((v, i) => v && expect(v).toBe(p.solution[i]));
      expect(p.grade).toBe(PROFILES[difficulty].grade);
      expect(p.clues).toBeGreaterThanOrEqual(PROFILES[difficulty].minClues);
      expect(p.clues).toBeLessThanOrEqual(PROFILES[difficulty].maxClues);
    }
  });

  it('stesso seed → stesso puzzle', () => {
    expect(generatePuzzle('medium', 123).puzzle).toEqual(generatePuzzle('medium', 123).puzzle);
  });
});
