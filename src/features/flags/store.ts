/** Indovina la bandiera: partite (del giorno e allenamento) e statistiche, salvate sul telefono. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { FlagGame, FlagMode, giveUpFlag, guessFlag, MAX_GUESSES, newFlagGame, todayKey } from './engine';

export interface FlagStats {
  played: number;
  won: number;
  currentStreak: number;
  bestStreak: number;
  /** Vittorie per numero di tentativi (indice 0 = al primo). */
  distribution: number[];
  /** Sfida del giorno: ultimo giorno giocato (per la serie di giorni consecutivi). */
  lastDay?: string;
}

const emptyStats = (): FlagStats => ({
  played: 0,
  won: 0,
  currentStreak: 0,
  bestStreak: 0,
  distribution: new Array(MAX_GUESSES).fill(0),
});

interface FlagStore {
  games: Partial<Record<FlagMode, FlagGame>>;
  stats: Record<FlagMode, FlagStats>;
  /** Sfida del giorno: riprende quella di oggi o ne prepara una nuova. */
  openDaily: () => void;
  /** Allenamento: una nuova bandiera a caso (quella in corso conta come persa). */
  newFree: () => void;
  guess: (mode: FlagMode, code: string) => string | null;
  giveUp: (mode: FlagMode) => void;
}

const randomSeed = () => Math.floor(Math.random() * 0xffffffff) >>> 0;

/** Il giorno prima di `day` ("AAAA-MM-GG"). */
function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return todayKey(new Date(y, m - 1, d - 1));
}

function addResult(s: FlagStats, g: FlagGame): FlagStats {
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

export const useFlagStore = create<FlagStore>()(
  persist(
    (set, get) => {
      const finish = (mode: FlagMode, g: FlagGame) =>
        set((st) => ({
          games: { ...st.games, [mode]: g },
          stats: g.status === 'playing' ? st.stats : { ...st.stats, [mode]: addResult(st.stats[mode], g) },
        }));
      return {
        games: {},
        stats: { daily: emptyStats(), free: emptyStats() },
        openDaily: () => {
          const today = todayKey();
          if (get().games.daily?.day === today) return;
          set((st) => ({ games: { ...st.games, daily: newFlagGame('daily', randomSeed(), { day: today }) } }));
        },
        newFree: () => {
          const cur = get().games.free;
          if (cur && cur.status === 'playing' && cur.guesses.length > 0) finish('free', giveUpFlag(cur));
          set((st) => ({ games: { ...st.games, free: newFlagGame('free', randomSeed(), { avoid: cur?.target }) } }));
        },
        guess: (mode, code) => {
          const g = get().games[mode];
          if (!g) return 'Nessuna partita in corso';
          const next = guessFlag(g, code);
          if (typeof next === 'string') return next;
          finish(mode, next);
          return null;
        },
        giveUp: (mode) => {
          const g = get().games[mode];
          if (g && g.status === 'playing') finish(mode, giveUpFlag(g));
        },
      };
    },
    { name: 'flags.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** La sfida di oggi è già stata giocata fino alla fine? */
export function dailyDone(g: FlagGame | undefined): boolean {
  return !!g && g.day === todayKey() && g.status !== 'playing';
}
