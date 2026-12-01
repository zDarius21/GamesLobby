/**
 * Indovina l'angolo: si vede un angolo disegnato (ruotato a caso) e bisogna dire quanti gradi è ampio.
 * A ogni tentativo si sa se serve un numero più alto o più basso; si vince solo con il valore esatto.
 */
import { hashString, mulberry32 } from '@/features/game/engine/rng';
import { PuzzleMode, todayKey } from '@/features/puzzle/stats';

export const ANGLE_TITLE = "Indovina l'angolo";
export const MAX_ANGLE_GUESSES = 4;
/** Si vince sbagliando al massimo di tanti gradi (0 = bisogna dire il valore esatto). */
export const TOLERANCE = 0;
export const MIN_ANGLE = 5;
export const MAX_ANGLE = 355;

export interface AngleGame {
  mode: PuzzleMode;
  /** Sfida del giorno: data "AAAA-MM-GG". */
  day?: string;
  /** Ampiezza da indovinare, in gradi. */
  angle: number;
  /** Rotazione del disegno (gradi): il primo lato non è sempre orizzontale. */
  rotation: number;
  guesses: number[];
  status: 'playing' | 'won' | 'lost';
  seed: number;
}

/** Indizio per un tentativo: più alto, più basso, giusto. */
export type AngleHint = 'up' | 'down' | 'ok';

export function hintFor(guess: number, angle: number): AngleHint {
  if (Math.abs(guess - angle) <= TOLERANCE) return 'ok';
  return guess < angle ? 'up' : 'down';
}

/** Vicinanza in percentuale (100 = giusto). */
export function closeness(guess: number, angle: number): number {
  return Math.max(0, Math.round(100 - (Math.abs(guess - angle) / 180) * 100));
}

export function newAngleGame(mode: PuzzleMode, seed: number, opts: { day?: string } = {}): AngleGame {
  const day = mode === 'daily' ? (opts.day ?? todayKey()) : undefined;
  // la sfida del giorno è uguale per tutti
  const s = day ? hashString(`angolo:${day}`) : seed;
  const rng = mulberry32(s);
  const angle = MIN_ANGLE + Math.floor(rng() * (MAX_ANGLE - MIN_ANGLE + 1));
  const rotation = Math.floor(rng() * 360);
  return { mode, day, angle, rotation, guesses: [], status: 'playing', seed: s };
}

/** Prova un'ampiezza. Restituisce la partita aggiornata oppure un messaggio d'errore. */
export function guessAngle(g: AngleGame, value: number): AngleGame | string {
  if (g.status !== 'playing') return 'La partita è finita';
  if (!Number.isInteger(value) || value < 0 || value > 360) return 'Scrivi un numero da 0 a 360';
  if (g.guesses.includes(value)) return "L'hai già provato";
  const guesses = [...g.guesses, value];
  const status = hintFor(value, g.angle) === 'ok' ? 'won' : guesses.length >= MAX_ANGLE_GUESSES ? 'lost' : 'playing';
  return { ...g, guesses, status };
}

export function giveUpAngle(g: AngleGame): AngleGame {
  return g.status === 'playing' ? { ...g, status: 'lost' } : g;
}

/** Risultato da condividere (senza svelare l'angolo). */
export function angleShareText(g: AngleGame): string {
  const rows = g.guesses.map((v) => {
    const h = hintFor(v, g.angle);
    return h === 'ok' ? '✅' : h === 'up' ? '⬆️' : '⬇️';
  });
  const head = g.mode === 'daily' ? `${ANGLE_TITLE} del ${g.day}` : ANGLE_TITLE;
  return `${head} · ${g.status === 'won' ? g.guesses.length : 'X'}/${MAX_ANGLE_GUESSES}\n${rows.join(' ')}`;
}
