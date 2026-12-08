/** Indovina la nazione: partite (del giorno e allenamento) e statistiche, salvate sul telefono. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { addPuzzleResult, emptyPuzzleStats, PuzzleStats } from '@/features/puzzle/stats';
import { CountryGame, CountryMode, giveUpCountry, guessCountry, MAX_GUESSES, newCountryGame, todayKey } from './engine';

const emptyStats = (): PuzzleStats => emptyPuzzleStats(MAX_GUESSES);

interface CountryStore {
  games: Partial<Record<CountryMode, CountryGame>>;
  stats: Record<CountryMode, PuzzleStats>;
  /** Sfida del giorno: riprende quella di oggi o ne prepara una nuova. */
  openDaily: () => void;
  /** Allenamento: un nuovo stato a caso (quello in corso conta come perso). */
  newFree: () => void;
  guess: (mode: CountryMode, code: string) => string | null;
  giveUp: (mode: CountryMode) => void;
}

const randomSeed = () => Math.floor(Math.random() * 0xffffffff) >>> 0;

export const useCountryStore = create<CountryStore>()(
  persist(
    (set, get) => {
      const finish = (mode: CountryMode, g: CountryGame) =>
        set((st) => ({
          games: { ...st.games, [mode]: g },
          stats: g.status === 'playing' ? st.stats : { ...st.stats, [mode]: addPuzzleResult(st.stats[mode], g) },
        }));
      return {
        games: {},
        stats: { daily: emptyStats(), free: emptyStats() },
        openDaily: () => {
          const today = todayKey();
          if (get().games.daily?.day === today) return;
          set((st) => ({ games: { ...st.games, daily: newCountryGame('daily', randomSeed(), { day: today }) } }));
        },
        newFree: () => {
          const cur = get().games.free;
          if (cur && cur.status === 'playing' && cur.guesses.length > 0) finish('free', giveUpCountry(cur));
          set((st) => ({ games: { ...st.games, free: newCountryGame('free', randomSeed(), { avoid: cur?.target }) } }));
        },
        guess: (mode, code) => {
          const g = get().games[mode];
          if (!g) return 'Nessuna partita in corso';
          const next = guessCountry(g, code);
          if (typeof next === 'string') return next;
          finish(mode, next);
          return null;
        },
        giveUp: (mode) => {
          const g = get().games[mode];
          if (g && g.status === 'playing') finish(mode, giveUpCountry(g));
        },
      };
    },
    { name: 'country.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** La sfida di oggi è già stata giocata fino alla fine? */
export function dailyDone(g: CountryGame | undefined): boolean {
  return !!g && g.day === todayKey() && g.status !== 'playing';
}
