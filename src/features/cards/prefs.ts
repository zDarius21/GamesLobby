/** Preferenze dei giochi di carte (salvate sul telefono). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ItalianDeck = 'napoletane' | 'piacentine';
export const ITALIAN_DECK_LABELS: Record<ItalianDeck, string> = { napoletane: 'Napoletane', piacentine: 'Piacentine' };

interface Prefs {
  italianDeck: ItalianDeck;
  setItalianDeck: (d: ItalianDeck) => void;
}

export const useCardPrefs = create<Prefs>()(
  persist(
    (set) => ({
      italianDeck: 'napoletane',
      setItalianDeck: (italianDeck) => set({ italianDeck }),
    }),
    { name: 'cards.prefs.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
