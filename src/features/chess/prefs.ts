/** Aspetto degli scacchi: stile dei pezzi e colori della scacchiera (salvati sul telefono). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Classici, moderni e antichi sono disegnati con le icone; gli altri sono immagini (vedi pieceImages.ts). */
export type PieceSet = 'classici' | 'moderni' | 'antichi' | 'eleganti' | 'fantasia' | 'intagliati';
/** Legno, torneo e ghiaccio sono a tinta unita; noce, marmo e pietra hanno una texture (vedi boardTextures.ts). */
export type BoardTheme = 'legno' | 'verde' | 'ghiaccio' | 'noce' | 'marmo' | 'pietra';

export const PIECE_SETS: PieceSet[] = ['classici', 'moderni', 'antichi', 'eleganti', 'fantasia', 'intagliati'];
export const BOARD_THEMES: BoardTheme[] = ['legno', 'verde', 'ghiaccio', 'noce', 'marmo', 'pietra'];

export const PIECE_SET_LABELS: Record<PieceSet, string> = {
  classici: 'Classici',
  moderni: 'Moderni',
  antichi: 'Antichi',
  eleganti: 'Eleganti',
  fantasia: 'Fantasia',
  intagliati: 'Intagliati',
};

export const BOARD_THEME_LABELS: Record<BoardTheme, string> = {
  legno: 'Legno',
  verde: 'Torneo',
  ghiaccio: 'Ghiaccio',
  noce: 'Noce',
  marmo: 'Marmo',
  pietra: 'Pietra',
};

/** Colori delle case chiare e scure (per le texture: i toni medi, usati per le coordinate). */
export const BOARD_COLORS: Record<BoardTheme, { light: string; dark: string }> = {
  legno: { light: '#ecd9b9', dark: '#ae8a68' },
  verde: { light: '#ebecd0', dark: '#739552' },
  ghiaccio: { light: '#dee3e6', dark: '#8ca2ad' },
  noce: { light: '#ecd3a6', dark: '#7a4a2a' },
  marmo: { light: '#ecebe7', dark: '#1f5545' },
  pietra: { light: '#dccdac', dark: '#47525c' },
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
