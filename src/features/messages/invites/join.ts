/** Ingresso col codice in una stanza di un invito della chat: la funzione d'ingresso e il mapper degli errori del gioco. */
import { cardErrorMessage, joinCardRoom } from '@/features/cards/online/api';
import { chessErrorMessage, joinChessGame } from '@/features/chess/online';
import { joinRoom, mpErrorMessage } from '@/features/multiplayer/api';
import { joinPuzzleRoom, puzzleErrorMessage } from '@/features/puzzle/online';
import type { InviteKind } from './games';

export interface Joiner {
  /** Entra col codice; ritorna l'id della stanza. */
  join: (code: string) => Promise<string>;
  errorMessage: (e: unknown) => string;
}

export const JOINERS: Record<InviteKind, Joiner> = {
  card: { join: joinCardRoom, errorMessage: cardErrorMessage },
  chess: { join: joinChessGame, errorMessage: chessErrorMessage },
  puzzle: { join: joinPuzzleRoom, errorMessage: puzzleErrorMessage },
  sudoku: { join: joinRoom, errorMessage: mpErrorMessage },
};
