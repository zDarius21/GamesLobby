/**
 * Aspetto della dama: stile delle pedine e damiera (salvati sul telefono).
 * Le damiere sono le stesse degli scacchi (colori e texture), ma la scelta è separata.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { BoardTheme } from '@/features/chess/prefs';

export { BOARD_COLORS, BOARD_THEME_LABELS, BOARD_THEMES } from '@/features/chess/prefs';
export type { BoardTheme };

/** Immagini disegnate da scripts/build-checkers-pieces.js (vedi pieceImages.ts). */
export type CheckersPieceSet = 'classiche' | 'legno' | 'marmo' | 'avorio' | 'pietra' | 'metallo';

export const CHECKERS_PIECE_SETS: CheckersPieceSet[] = ['classiche', 'legno', 'marmo', 'avorio', 'pietra', 'metallo'];

export const CHECKERS_PIECE_SET_LABELS: Record<CheckersPieceSet, string> = {
  classiche: 'Classiche',
  legno: 'Legno',
  marmo: 'Marmo',
  avorio: 'Avorio',
  pietra: 'Pietra',
  metallo: 'Metallo',
};

interface CheckersPrefs {
  pieces: CheckersPieceSet;
  board: BoardTheme;
  setPieces: (p: CheckersPieceSet) => void;
  setBoard: (b: BoardTheme) => void;
}

export const useCheckersPrefs = create<CheckersPrefs>()(
  persist(
    (set) => ({
      pieces: 'classiche',
      board: 'legno',
      setPieces: (pieces) => set({ pieces }),
      setBoard: (board) => set({ board }),
    }),
    { name: 'checkers.prefs.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
