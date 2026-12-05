/** Preferenze dei giochi di carte (salvate sul telefono). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { HandOrder } from './engine/deck';

export type ItalianDeck = 'napoletane' | 'piacentine';
export const ITALIAN_DECK_LABELS: Record<ItalianDeck, string> = { napoletane: 'Napoletane', piacentine: 'Piacentine' };

/** Sfondo del tavolo dei giochi di carte (il poker ha la sua sala da casinò). */
export type TableBackground = 'verde' | 'blu' | 'bordeaux' | 'legno' | 'feltro' | 'noce' | 'pelle';
export const TABLE_BACKGROUNDS: Record<TableBackground, { label: string; base: string; glow: string; grain?: boolean }> = {
  verde: { label: 'Verde', base: '#065f46', glow: '#047857' },
  blu: { label: 'Blu', base: '#0c3b5e', glow: '#155e8c' },
  bordeaux: { label: 'Bordeaux', base: '#5a1426', glow: '#7f1d37' },
  legno: { label: 'Legno', base: '#4a2f1b', glow: '#6b4528', grain: true },
  // con texture (vedi tableTextures.ts): `base` è il colore medio, usato per i riquadri
  feltro: { label: 'Feltro', base: '#0b5e43', glow: '#0c6b4b' },
  noce: { label: 'Noce', base: '#5e3a20', glow: '#6e4426' },
  pelle: { label: 'Pelle', base: '#4f241a', glow: '#5e2c20' },
};

interface Prefs {
  italianDeck: ItalianDeck;
  setItalianDeck: (d: ItalianDeck) => void;
  tableBackground: TableBackground;
  setTableBackground: (b: TableBackground) => void;
  /** Blackjack: fiches iniziali e obiettivo (0 = senza obiettivo) della prossima partita. */
  bjStartChips: number;
  bjTarget: number;
  setBjStartChips: (n: number) => void;
  setBjTarget: (n: number) => void;
  /** Poker: bui iniziali (in % delle fiches), aumento a ogni livello (%) e ogni quante mani. */
  pokerBlindPct: number;
  pokerBlindIncrease: number;
  pokerBlindEvery: number;
  setPokerBlinds: (b: Partial<Pick<Prefs, 'pokerBlindPct' | 'pokerBlindIncrease' | 'pokerBlindEvery'>>) => void;
  /** Scopa, Scopa accusa e Scopone: carte in mano per seme o per numero. */
  scopaHandOrder: HandOrder;
  setScopaHandOrder: (o: HandOrder) => void;
}

export const useCardPrefs = create<Prefs>()(
  persist(
    (set) => ({
      italianDeck: 'napoletane',
      setItalianDeck: (italianDeck) => set({ italianDeck }),
      tableBackground: 'verde',
      setTableBackground: (tableBackground) => set({ tableBackground }),
      bjStartChips: 1000,
      bjTarget: 2500,
      setBjStartChips: (bjStartChips) => set({ bjStartChips }),
      setBjTarget: (bjTarget) => set({ bjTarget }),
      pokerBlindPct: 1,
      pokerBlindIncrease: 50,
      pokerBlindEvery: 6,
      setPokerBlinds: (b) => set(b),
      scopaHandOrder: 'suit',
      setScopaHandOrder: (scopaHandOrder) => set({ scopaHandOrder }),
    }),
    { name: 'cards.prefs.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
