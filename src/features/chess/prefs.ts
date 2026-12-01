/** Aspetto degli scacchi: stile dei pezzi e colori della scacchiera (salvati sul telefono). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type PieceSet = 'classici' | 'moderni' | 'antichi';
export type BoardTheme = 'legno' | 'verde' | 'ghiaccio';

export const PIECE_SETS: PieceSet[] = ['classici', 'moderni', 'antichi'];
export const BOARD_THEMES: BoardTheme[] = ['legno', 'verde', 'ghiaccio'];

export const PIECE_SET_LABELS: Record<PieceSet, string> = {
  classici: 'Classici',
  moderni: 'Moderni',
  antichi: 'Antichi',
};

export const BOARD_THEME_LABELS: Record<BoardTheme, string> = {
  legno: 'Legno',
  verde: 'Torneo',
  ghiaccio: 'Ghiaccio',
};

/** Colori delle case chiare e scure. */
export const BOARD_COLORS: Record<BoardTheme, { light: string; dark: string }> = {
  legno: { light: '#ecd9b9', dark: '#ae8a68' },
  verde: { light: '#ebecd0', dark: '#739552' },
  ghiaccio: { light: '#dee3e6', dark: '#8ca2ad' },
};

interface ChessPrefs {
  pieces: PieceSet;
  board: BoardTheme;
  setPieces: (p: PieceSet) => void;
  setBoard: (b: BoardTheme) => void;
}

export const useChessPrefs = create<ChessPrefs>()(
  persist(
    (set) => ({
      pieces: 'classici',
      board: 'legno',
      setPieces: (pieces) => set({ pieces }),
      setBoard: (board) => set({ board }),
    }),
    { name: 'chess.prefs.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
