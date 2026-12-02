import { puzzleRanking, roundPoints } from '../rounds';

describe('punti di un round', () => {
  it('più punti a chi indovina con meno tentativi', () => {
    expect(roundPoints(6, 1, true)).toBe(6);
    expect(roundPoints(6, 3, true)).toBe(4);
    expect(roundPoints(6, 6, true)).toBe(1);
    expect(roundPoints(4, 1, true)).toBe(4);
    expect(roundPoints(4, 4, true)).toBe(1);
  });
  it('zero se non indovinato', () => {
    expect(roundPoints(6, 6, false)).toBe(0);
    expect(roundPoints(4, 2, false)).toBe(0);
  });
});

describe('classifica della sfida', () => {
  const p = (id: string, score: number, done_at: string | null, left = false) => ({
    id,
    score,
    done: done_at !== null,
    done_at,
    left,
  });
  const ids = (list: { id: string }[]) => list.map((x) => x.id);

  it('prima chi ha più punti', () => {
    expect(ids(puzzleRanking([p('a', 10, '2026-12-06T10:05:00Z'), p('b', 18, '2026-12-06T10:09:00Z'), p('c', 0, null)]))).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  it('a parità di punti chi ha finito prima, poi chi sta ancora giocando', () => {
    const list = [p('a', 12, null), p('b', 12, '2026-12-06T10:09:00Z'), p('c', 12, '2026-12-06T10:04:00Z')];
    expect(ids(puzzleRanking(list))).toEqual(['c', 'b', 'a']);
  });

  it('chi ha abbandonato va in fondo anche con più punti', () => {
    const list = [p('a', 20, '2026-12-06T10:02:00Z', true), p('b', 3, '2026-12-06T10:09:00Z')];
    expect(ids(puzzleRanking(list))).toEqual(['b', 'a']);
  });

  it('non modifica la lista originale', () => {
    const list = [p('a', 1, null), p('b', 2, null)];
    puzzleRanking(list);
    expect(ids(list)).toEqual(['a', 'b']);
  });
});
