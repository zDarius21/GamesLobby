/**
 * Velocità delle animazioni (5 livelli, salvata sul telefono).
 * Ogni durata delle animazioni e delle pause tra le mosse del computer viene moltiplicata per un fattore:
 * più è basso, più tutto è veloce.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type AnimSpeed = 1 | 2 | 3 | 4 | 5;
export const ANIM_SPEEDS: AnimSpeed[] = [1, 2, 3, 4, 5];

export const ANIM_SPEED_LABELS: Record<AnimSpeed, string> = {
  1: 'Molto lenta',
  2: 'Lenta',
  3: 'Normale',
  4: 'Veloce',
  5: 'Molto veloce',
};

/** Moltiplicatore delle durate per ogni livello. */
const FACTORS: Record<AnimSpeed, number> = { 1: 1.7, 2: 1.3, 3: 1, 4: 0.7, 5: 0.45 };

interface AnimSpeedStore {
  speed: AnimSpeed;
  setSpeed: (s: AnimSpeed) => void;
}

export const useAnimSpeedStore = create<AnimSpeedStore>()(
  persist(
    (set) => ({
      speed: 3,
      setSpeed: (speed) => set({ speed }),
    }),
    { name: 'ui.animSpeed.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** Fattore attuale (fuori dai componenti). */
export const animFactor = (): number => FACTORS[useAnimSpeedStore.getState().speed] ?? 1;

/** Fattore attuale nei componenti (si aggiornano quando cambia l'impostazione). */
export const useAnimFactor = (): number => useAnimSpeedStore((s) => FACTORS[s.speed] ?? 1);
