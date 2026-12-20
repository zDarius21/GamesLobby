import type { GameStatus } from '@/lib/database.types';
import type { Board } from './engine/rules';
import type { Difficulty } from './engine/types';

export type { GameStatus };

/** Partita in corso (stato completo, salvato in locale). */
export interface GameSession {
  id: string;
  difficulty: Difficulty;
  seed: number;
  board: Board;
  elapsedMs: number;
  status: GameStatus;
  startedAt: string;
  finishedAt: string | null;
  /** Giorno locale (YYYY-MM-DD) in cui è stata conclusa: serve per le serie. */
  playedOn: string | null;
  /**
   * Messa in pausa col tasto pausa: uscendo resta da riprendere invece di contare come persa.
   * La pausa automatica (uscita dalla schermata, app in background) non la imposta.
   */
  suspended?: boolean;
}

/** Riassunto di una partita: storico locale e record sincronizzato su Supabase. */
export interface GameRecord {
  id: string;
  difficulty: Difficulty;
  puzzle: string;
  solution: string;
  board: string;
  status: GameStatus;
  elapsedMs: number;
  mistakes: number;
  hintsUsed: number;
  startedAt: string;
  finishedAt: string | null;
  playedOn: string | null;
}

export function toRecord(s: GameSession): GameRecord {
  return {
    id: s.id,
    difficulty: s.difficulty,
    puzzle: s.board.puzzle.join(''),
    solution: s.board.solution.join(''),
    board: s.board.values.join(''),
    status: s.status,
    elapsedMs: Math.round(s.elapsedMs),
    mistakes: s.board.mistakes,
    hintsUsed: s.board.hintsUsed,
    startedAt: s.startedAt,
    finishedAt: s.finishedAt,
    playedOn: s.playedOn,
  };
}
