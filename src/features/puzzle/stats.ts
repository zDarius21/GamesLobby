/**
 * Parti comuni dei giochi "a tentativi" con sfida del giorno (Indovina la bandiera, Indovina la parola):
 * data del giorno e statistiche (partite, serie, tentativi usati).
 */

export type PuzzleMode = 'daily' | 'free';

/** Data locale "AAAA-MM-GG". */
export function todayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Il giorno prima di `day` ("AAAA-MM-GG"). */
export function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return todayKey(new Date(y, m - 1, d - 1));
}

/** Giorni dal 1° gennaio 1970 (per scegliere la sfida del giorno). */
export function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export interface PuzzleStats {
  played: number;
  won: number;
  currentStreak: number;
  bestStreak: number;
  /** Vittorie per numero di tentativi (indice 0 = al primo). */
  distribution: number[];
  /** Sfida del giorno: ultimo giorno giocato (per la serie di giorni consecutivi). */
  lastDay?: string;
}

export const emptyPuzzleStats = (maxGuesses: number): PuzzleStats => ({
  played: 0,
  won: 0,
  currentStreak: 0,
  bestStreak: 0,
  distribution: new Array(maxGuesses).fill(0),
});

/** Aggiunge una partita finita alle statistiche. */
export function addPuzzleResult(
  s: PuzzleStats,
  g: { mode: PuzzleMode; day?: string; status: 'playing' | 'won' | 'lost'; guesses: unknown[] },
): PuzzleStats {
  const next = { ...s, distribution: s.distribution.slice() };
  next.played++;
  // nella sfida del giorno la serie si interrompe se si salta un giorno
  const consecutive = g.mode !== 'daily' || !s.lastDay || s.lastDay === previousDay(g.day!);
  if (g.status === 'won') {
    next.won++;
    next.currentStreak = consecutive ? s.currentStreak + 1 : 1;
    next.bestStreak = Math.max(next.bestStreak, next.currentStreak);
    next.distribution[g.guesses.length - 1]++;
  } else {
    next.currentStreak = 0;
  }
  if (g.mode === 'daily') next.lastDay = g.day;
  return next;
}
