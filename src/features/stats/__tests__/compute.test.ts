import type { GameRecord } from '@/features/game/types';
import { computeLocalStats, computeStreaks, fromServer } from '../compute';

const rec = (p: Partial<GameRecord>): GameRecord => ({
  id: Math.random().toString(),
  difficulty: 'easy',
  puzzle: '',
  solution: '',
  board: '',
  status: 'won',
  elapsedMs: 60_000,
  mistakes: 0,
  hintsUsed: 0,
  startedAt: '2026-11-17T10:00:00Z',
  finishedAt: '2026-11-17T10:01:00Z',
  playedOn: '2026-11-17',
  ...p,
});

describe('serie di giorni', () => {
  it('nessuna partita → 0', () => {
    expect(computeStreaks([], '2026-11-17')).toEqual({ current: 0, best: 0 });
  });
  it('conta i giorni consecutivi e ignora i duplicati', () => {
    const r = computeStreaks(['2026-11-15', '2026-11-16', '2026-11-16', '2026-11-17'], '2026-11-17');
    expect(r).toEqual({ current: 3, best: 3 });
  });
  it('la serie resta viva se l’ultima vittoria è di ieri', () => {
    expect(computeStreaks(['2026-11-15', '2026-11-16'], '2026-11-17').current).toBe(2);
  });
  it('la serie si interrompe dopo un giorno saltato', () => {
    const r = computeStreaks(['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-15'], '2026-11-17');
    expect(r).toEqual({ current: 0, best: 3 });
  });
  it('attraversa i cambi di mese', () => {
    expect(computeStreaks(['2026-10-31', '2026-11-01'], '2026-11-01').current).toBe(2);
  });
});

describe('statistiche locali', () => {
  it('calcola giocate, vinte, migliore e media per livello', () => {
    const s = computeLocalStats(
      [
        rec({ elapsedMs: 100_000 }),
        rec({ elapsedMs: 200_000 }),
        rec({ status: 'abandoned', elapsedMs: 5_000 }),
        rec({ status: 'in_progress' }),
        rec({ difficulty: 'expert', elapsedMs: 900_000 }),
      ],
      '2026-11-17',
    );
    expect(s.byDifficulty.easy).toEqual({ played: 3, won: 2, bestMs: 100_000, avgMs: 150_000 });
    expect(s.byDifficulty.expert.won).toBe(1);
    expect(s.byDifficulty.medium).toEqual({ played: 0, won: 0, bestMs: null, avgMs: null });
    expect(s.currentStreak).toBe(1);
  });
});

describe('statistiche dal server', () => {
  it('azzera la serie corrente se scaduta', () => {
    const s = fromServer(
      [
        {
          user_id: 'u',
          difficulty: 'hard',
          played: 4,
          won: 2,
          best_ms: 300_000,
          total_won_ms: 700_000,
          updated_at: '',
        },
      ],
      { user_id: 'u', current_streak: 5, best_streak: 9, last_played_on: '2026-11-10' },
      '2026-11-17',
    );
    expect(s.byDifficulty.hard.avgMs).toBe(350_000);
    expect(s.currentStreak).toBe(0);
    expect(s.bestStreak).toBe(9);
  });
});
