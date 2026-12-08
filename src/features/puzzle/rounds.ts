/**
 * Sfide online a round di parola, bandiera, nazione, angolo, Pixel Lettere e riflessi: punteggio e classifica
 * (le stesse regole delle funzioni SQL in 20261206000001_puzzle_rounds.sql, 20261208000001_reflex_online.sql
 * e 20261214000001_pixel_online.sql).
 */

export type PuzzleGameId = 'flags' | 'country' | 'words' | 'angles' | 'pixel' | 'reflex';

/** Round di una sfida online. */
export const PUZZLE_ROUNDS = 5;

/** Esito di un round finito: s = indovinato o no, a = tentativi usati, p = punti presi. */
export interface RoundResult {
  s: 'won' | 'lost';
  a: number;
  p: number;
  /** Riflessi: tempo di reazione in millisecondi (null = partenza anticipata). */
  m?: number | null;
  /** Round perso per tempo scaduto. */
  t?: boolean;
}

/** Punti di un round: indovinando al primo tentativo il massimo (quanti sono i tentativi), all'ultimo 1. */
export function roundPoints(maxGuesses: number, attempts: number, won: boolean): number {
  return won ? Math.max(1, maxGuesses + 1 - attempts) : 0;
}

interface Rankable {
  score: number;
  done: boolean;
  done_at: string | null;
  left: boolean;
}

/**
 * Classifica: più punti prima; a parità chi ha già finito tutti i round, e tra questi chi ha finito prima.
 * Chi ha abbandonato va in fondo.
 */
export function puzzleRanking<T extends Rankable>(players: T[]): T[] {
  const time = (p: T) => (p.done && p.done_at ? Date.parse(p.done_at) : Infinity);
  return [...players].sort((a, b) => {
    if (a.left !== b.left) return a.left ? 1 : -1;
    if (a.score !== b.score) return b.score - a.score;
    const ta = time(a);
    const tb = time(b);
    return ta === tb ? 0 : ta < tb ? -1 : 1;
  });
}
