/** Pixel Lettere: partite (del giorno e allenamento) e statistiche, salvate sul telefono. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { addPuzzleResult, emptyPuzzleStats, PuzzleMode, PuzzleStats, todayKey } from '@/features/puzzle/stats';
import { giveUpPixel, guessPixel, MAX_PIXEL_GUESSES, newPixelGame, PixelGame } from './engine';

interface PixelStore {
  games: Partial<Record<PuzzleMode, PixelGame>>;
  stats: Record<PuzzleMode, PuzzleStats>;
  /** Sfida del giorno: riprende quella di oggi o ne prepara una nuova. */
  openDaily: () => void;
  /** Allenamento: una nuova parola a caso (quella in corso, se iniziata, conta come persa). */
  newFree: () => void;
  guess: (mode: PuzzleMode, word: string) => string | null;
  giveUp: (mode: PuzzleMode) => void;
}

const randomSeed = () => Math.floor(Math.random() * 0xffffffff) >>> 0;

export const usePixelStore = create<PixelStore>()(
  persist(
    (set, get) => {
      const save = (mode: PuzzleMode, g: PixelGame) =>
        set((st) => ({
          games: { ...st.games, [mode]: g },
          stats: g.status === 'playing' ? st.stats : { ...st.stats, [mode]: addPuzzleResult(st.stats[mode], g) },
        }));
      return {
        games: {},
        stats: { daily: emptyPuzzleStats(MAX_PIXEL_GUESSES), free: emptyPuzzleStats(MAX_PIXEL_GUESSES) },
        openDaily: () => {
          const today = todayKey();
          if (get().games.daily?.day === today) return;
          set((st) => ({ games: { ...st.games, daily: newPixelGame('daily', randomSeed(), { day: today }) } }));
        },
        newFree: () => {
          const cur = get().games.free;
          if (cur && cur.status === 'playing' && cur.guesses.length > 0) save('free', giveUpPixel(cur));
          set((st) => ({ games: { ...st.games, free: newPixelGame('free', randomSeed(), { avoid: cur?.answer }) } }));
        },
        guess: (mode, word) => {
          const g = get().games[mode];
          if (!g) return 'Nessuna partita in corso';
          const next = guessPixel(g, word);
          if (typeof next === 'string') return next;
          save(mode, next);
          return null;
        },
        giveUp: (mode) => {
          const g = get().games[mode];
          if (g && g.status === 'playing') save(mode, giveUpPixel(g));
        },
      };
    },
    { name: 'pixel.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** La sfida di oggi è già stata giocata fino alla fine? */
export function pixelDailyDone(g: PixelGame | undefined): boolean {
  return !!g && g.day === todayKey() && g.status !== 'playing';
}
