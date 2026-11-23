import { DIFFICULTIES, Difficulty } from '@/features/game/engine/types';
import type { GameRecord } from '@/features/game/types';
import type { StatsRow, StreakRow } from '@/lib/database.types';

export interface DifficultyStats {
  played: number;
  won: number;
  bestMs: number | null;
  avgMs: number | null;
}

export interface StatsSummary {
  byDifficulty: Record<Difficulty, DifficultyStats>;
  currentStreak: number;
  bestStreak: number;
}

const empty = (): DifficultyStats => ({ played: 0, won: 0, bestMs: null, avgMs: null });

/** "2026-11-17" → numero di giorni dal 1970 (indipendente dal fuso orario). */
export function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Serie di giorni consecutivi con almeno una partita vinta. */
export function computeStreaks(dates: string[], today: string): { current: number; best: number } {
  const days = [...new Set(dates.map(dayNumber))].sort((a, b) => a - b);
  if (days.length === 0) return { current: 0, best: 0 };
  let best = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = days[i] === days[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  // La serie corrente resta valida se l'ultima vittoria è di oggi o di ieri.
  const last = days[days.length - 1];
  const current = dayNumber(today) - last <= 1 ? run : 0;
  return { current, best };
}

/** Statistiche dallo storico locale (modalità ospite o offline). */
export function computeLocalStats(records: GameRecord[], today: string): StatsSummary {
  const byDifficulty = Object.fromEntries(DIFFICULTIES.map((d) => [d, empty()])) as Record<
    Difficulty,
    DifficultyStats
  >;
  const totals: Record<string, number> = {};
  const wonDates: string[] = [];

  for (const r of records) {
    if (r.status === 'in_progress') continue;
    const s = byDifficulty[r.difficulty];
    if (!s) continue;
    s.played++;
    if (r.status === 'won') {
      s.won++;
      s.bestMs = s.bestMs === null ? r.elapsedMs : Math.min(s.bestMs, r.elapsedMs);
      totals[r.difficulty] = (totals[r.difficulty] ?? 0) + r.elapsedMs;
      if (r.playedOn) wonDates.push(r.playedOn);
    }
  }
  for (const d of DIFFICULTIES) {
    const s = byDifficulty[d];
    s.avgMs = s.won ? Math.round(totals[d] / s.won) : null;
  }
  const { current, best } = computeStreaks(wonDates, today);
  return { byDifficulty, currentStreak: current, bestStreak: best };
}

/** Statistiche dalle tabelle del server. */
export function fromServer(rows: StatsRow[], streak: StreakRow | null, today: string): StatsSummary {
  const byDifficulty = Object.fromEntries(DIFFICULTIES.map((d) => [d, empty()])) as Record<
    Difficulty,
    DifficultyStats
  >;
  for (const r of rows) {
    byDifficulty[r.difficulty] = {
      played: r.played,
      won: r.won,
      bestMs: r.best_ms,
      avgMs: r.won ? Math.round(Number(r.total_won_ms) / r.won) : null,
    };
  }
  const alive =
    streak?.last_played_on != null && dayNumber(today) - dayNumber(streak.last_played_on) <= 1;
  return {
    byDifficulty,
    currentStreak: alive ? streak!.current_streak : 0,
    bestStreak: streak?.best_streak ?? 0,
  };
}
