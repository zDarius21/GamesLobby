import { contributions, coopGrid, extractRoomCode, fillPercent, normalizeRoomCode, raceRanking } from '../logic';
import type { Player } from '../types';

const player = (p: Partial<Player>): Player => ({
  user_id: 'u',
  username: 'x',
  avatar_url: null,
  color: '#000',
  progress: 0,
  mistakes: 0,
  finished_at: null,
  joined_at: '2026-11-17T10:00:00Z',
  ...p,
});

describe('codici stanza', () => {
  it('normalizza spazi e minuscole', () => {
    expect(normalizeRoomCode(' ab c2 34 ')).toBe('ABC234');
  });
  it('rifiuta codici non validi', () => {
    expect(normalizeRoomCode('ABC12')).toBeNull();
    expect(normalizeRoomCode('ABC1O0')).toBeNull(); // 0, 1 e O non sono nell'alfabeto
  });
  it('estrae il codice da un messaggio condiviso', () => {
    expect(extractRoomCode('Gioca con me! gameslobby://join/K7PQ2M')).toBe('K7PQ2M');
    // i link vecchi contengono comunque il codice
    expect(extractRoomCode('Gioca con me! sudokuplus://join/K7PQ2M')).toBe('K7PQ2M');
  });
});

describe('classifica della gara', () => {
  it('prima chi ha finito (in ordine di tempo), poi per percentuale', () => {
    const r = raceRanking([
      player({ user_id: 'a', progress: 80 }),
      player({ user_id: 'b', progress: 100, finished_at: '2026-11-17T10:05:00Z' }),
      player({ user_id: 'c', progress: 100, finished_at: '2026-11-17T10:03:00Z' }),
      player({ user_id: 'd', progress: 90 }),
    ]);
    expect(r.map((p) => p.user_id)).toEqual(['c', 'b', 'd', 'a']);
  });
  it('eliminati e arresi in fondo (chi è uscito dopo sta più in alto)', () => {
    const r = raceRanking([
      player({ user_id: 'x', progress: 90, out_at: '2026-11-17T10:01:00Z', out_reason: 'lives' }),
      player({ user_id: 'y', progress: 10 }),
      player({ user_id: 'z', progress: 50, out_at: '2026-11-17T10:04:00Z', out_reason: 'surrender' }),
    ]);
    expect(r.map((p) => p.user_id)).toEqual(['y', 'z', 'x']);
  });
});

describe('cooperativa', () => {
  const puzzle = new Array(81).fill(0);
  puzzle[0] = 5;
  const players = [player({ user_id: 'a', color: '#f00' }), player({ user_id: 'b', color: '#0f0' })];
  const cells = [
    { idx: 1, value: 3, user_id: 'a' },
    { idx: 2, value: 4, user_id: 'b' },
    { idx: 3, value: 7, user_id: 'a' },
  ];

  it('unisce indizi e celle con il colore del giocatore', () => {
    const g = coopGrid(puzzle, cells, players);
    expect(g.values.slice(0, 4)).toEqual([5, 3, 4, 7]);
    expect(g.colors.slice(0, 4)).toEqual([null, '#f00', '#0f0', '#f00']);
  });
  it('conta i contributi', () => {
    expect(contributions(cells)).toEqual({ a: 2, b: 1 });
  });
  it('calcola la percentuale di riempimento', () => {
    const g = coopGrid(puzzle, cells, players);
    expect(fillPercent(puzzle, g.values)).toBe(Math.round((3 * 100) / 80));
  });
});
