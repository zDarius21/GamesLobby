/** Indovina la bandiera: partite (del giorno e allenamento) e statistiche, salvate sul telefono. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { addPuzzleResult, emptyPuzzleStats, PuzzleStats } from '@/features/puzzle/stats';
import { FlagGame, FlagMode, giveUpFlag, guessFlag, MAX_GUESSES, newFlagGame, todayKey } from './engine';

export type FlagStats = PuzzleStats;
const emptyStats = (): FlagStats => emptyPuzzleStats(MAX_GUESSES);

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

const addResult = (s: FlagStats, g: FlagGame) => addPuzzleResult(s, g);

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
