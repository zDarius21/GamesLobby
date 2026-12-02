/** Statistiche del Reflex tester (salvate sul telefono). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ReflexTry } from './engine';
import { addReflexResult, emptyReflexStats, ReflexStats } from './stats';

export type { ReflexEntry, ReflexStats } from './stats';

interface ReflexStore {
  stats: ReflexStats;
  record: (tries: ReflexTry[]) => void;
}

export const useReflexStore = create<ReflexStore>()(
  persist(
    (set) => ({
      stats: emptyReflexStats(),
      record: (tries) => set((st) => ({ stats: addReflexResult(st.stats, tries) })),
    }),
    { name: 'reflex.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
