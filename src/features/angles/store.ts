/** Indovina l'angolo: partite (del giorno e allenamento) e statistiche, salvate sul telefono. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { addPuzzleResult, emptyPuzzleStats, PuzzleMode, PuzzleStats, todayKey } from '@/features/puzzle/stats';
import { AngleGame, giveUpAngle, guessAngle, MAX_ANGLE_GUESSES, newAngleGame } from './engine';

interface AngleStore {
  games: Partial<Record<PuzzleMode, AngleGame>>;
  stats: Record<PuzzleMode, PuzzleStats>;
  openDaily: () => void;
  /** Allenamento: un nuovo angolo (quello in corso, se iniziato, conta come perso). */
  newFree: () => void;
  guess: (mode: PuzzleMode, value: number) => string | null;
  giveUp: (mode: PuzzleMode) => void;
}

const randomSeed = () => Math.floor(Math.random() * 0xffffffff) >>> 0;

export const useAngleStore = create<AngleStore>()(
  persist(
    (set, get) => {
      const save = (mode: PuzzleMode, g: AngleGame) =>
        set((st) => ({
          games: { ...st.games, [mode]: g },
          stats: g.status === 'playing' ? st.stats : { ...st.stats, [mode]: addPuzzleResult(st.stats[mode], g) },
        }));
      return {
        games: {},
        stats: { daily: emptyPuzzleStats(MAX_ANGLE_GUESSES), free: emptyPuzzleStats(MAX_ANGLE_GUESSES) },
        openDaily: () => {
          const today = todayKey();
          if (get().games.daily?.day === today) return;
          set((st) => ({ games: { ...st.games, daily: newAngleGame('daily', randomSeed(), { day: today }) } }));
        },
        newFree: () => {
          const cur = get().games.free;
          if (cur && cur.status === 'playing' && cur.guesses.length > 0) save('free', giveUpAngle(cur));
          set((st) => ({ games: { ...st.games, free: newAngleGame('free', randomSeed()) } }));
        },
        guess: (mode, value) => {
          const g = get().games[mode];
          if (!g) return 'Nessuna partita in corso';
          const next = guessAngle(g, value);
          if (typeof next === 'string') return next;
          save(mode, next);
          return null;
        },
        giveUp: (mode) => {
          const g = get().games[mode];
          if (g && g.status === 'playing') save(mode, giveUpAngle(g));
        },
      };
    },
    { name: 'angles.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export function angleDailyDone(g: AngleGame | undefined): boolean {
  return !!g && g.day === todayKey() && g.status !== 'playing';
}
