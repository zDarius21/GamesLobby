/**
 * Indovina la parola: trova la parola italiana di 5 lettere in 6 tentativi.
 * Dopo ogni tentativo ogni lettera dice se è al posto giusto, se c'è ma in un altro posto o se non c'è.
 */
import { hashString, mulberry32 } from '@/features/game/engine/rng';
import { dayNumber, PuzzleMode, todayKey } from '@/features/puzzle/stats';
import { ANSWERS, VALID_WORDS } from './words';

export const WORDS_TITLE = 'Indovina la parola';
export const WORD_LENGTH = 5;
export const MAX_WORD_GUESSES = 6;

/** Esito di una lettera: al posto giusto, presente altrove, assente. */
export type LetterMark = 'right' | 'present' | 'absent';

export interface WordGame {
  mode: PuzzleMode;
  /** Sfida del giorno: data "AAAA-MM-GG". */
  day?: string;
  answer: string;
  guesses: string[];
  status: 'playing' | 'won' | 'lost';
  seed: number;
}

const VALID = new Set(VALID_WORDS.split(' '));

/** Parola accettata come tentativo? */
export const isValidWord = (w: string) => VALID.has(w.toLowerCase());

/**
 * Esito di ogni lettera. Le lettere doppie contano giuste: se la soluzione ha una sola "a"
 * e ne provi due, una sola risulta presente (prima quelle al posto giusto).
 */
export function markGuess(guess: string, answer: string): LetterMark[] {
  const g = guess.toLowerCase();
  const a = answer.toLowerCase();
  const marks: LetterMark[] = new Array(g.length).fill('absent');
  const left = new Map<string, number>();
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) marks[i] = 'right';
    else left.set(a[i], (left.get(a[i]) ?? 0) + 1);
  }
  for (let i = 0; i < g.length; i++) {
    if (marks[i] === 'right') continue;
    const n = left.get(g[i]) ?? 0;
    if (n > 0) {
      marks[i] = 'present';
      left.set(g[i], n - 1);
    }
  }
  return marks;
}

/** Stato migliore di ogni lettera già provata (per colorare la tastiera). */
export function keyboardMarks(guesses: string[], answer: string): Record<string, LetterMark> {
  return keyboardMarksFrom(guesses, guesses.map((g) => markGuess(g, answer)));
}

/** Come `keyboardMarks`, partendo dagli esiti già calcolati (online: li calcola il server). */
export function keyboardMarksFrom(guesses: string[], marks: LetterMark[][]): Record<string, LetterMark> {
  const rank: Record<LetterMark, number> = { absent: 0, present: 1, right: 2 };
  const out: Record<string, LetterMark> = {};
  guesses.forEach((g, r) =>
    (marks[r] ?? []).forEach((m, i) => {
      const k = g[i];
      if (!out[k] || rank[m] > rank[out[k]]) out[k] = m;
    }),
  );
  return out;
}

/** Esiti del server ("rpa..") → esiti delle lettere. */
export function parseMarks(s: string): LetterMark[] {
  return s.split('').map((ch) => (ch === 'r' ? 'right' : ch === 'p' ? 'present' : 'absent'));
}

/** Ordine fisso (mescolato una volta) delle soluzioni per le sfide del giorno: non si ripetono per anni. */
const DAILY_ORDER = (() => {
  const words = ANSWERS.slice().sort();
  const rng = mulberry32(0x0a7d_5eed);
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  return words;
})();

/** Parola della sfida del giorno (uguale per tutti nello stesso giorno). */
export function dailyWord(day: string): string {
  const n = DAILY_ORDER.length;
  return DAILY_ORDER[((dayNumber(day) % n) + n) % n];
}

export function newWordGame(mode: PuzzleMode, seed: number, opts: { day?: string; avoid?: string } = {}): WordGame {
  const day = mode === 'daily' ? (opts.day ?? todayKey()) : undefined;
  let answer: string;
  if (day) answer = dailyWord(day);
  else {
    const rng = mulberry32(seed ^ hashString('parola'));
    do answer = ANSWERS[Math.floor(rng() * ANSWERS.length)];
    while (answer === opts.avoid && ANSWERS.length > 1);
  }
  return { mode, day, answer, guesses: [], status: 'playing', seed };
}

/** Prova una parola. Restituisce la partita aggiornata oppure un messaggio d'errore. */
export function guessWord(g: WordGame, input: string): WordGame | string {
  if (g.status !== 'playing') return 'La partita è finita';
  const w = input.toLowerCase();
  if (w.length !== WORD_LENGTH) return `Servono ${WORD_LENGTH} lettere`;
  if (!isValidWord(w)) return 'Parola non presente nel dizionario';
  if (g.guesses.includes(w)) return "L'hai già provata";
  const guesses = [...g.guesses, w];
  const status = w === g.answer ? 'won' : guesses.length >= MAX_WORD_GUESSES ? 'lost' : 'playing';
  return { ...g, guesses, status };
}

/** Arrendersi: si vede la parola e la partita conta come persa. */
export function giveUpWord(g: WordGame): WordGame {
  return g.status === 'playing' ? { ...g, status: 'lost' } : g;
}

/** Risultato da condividere (solo i colori, senza svelare le lettere). */
export function wordShareText(g: WordGame): string {
  const square: Record<LetterMark, string> = { right: '🟩', present: '🟨', absent: '⬛' };
  const rows = g.guesses.map((w) => markGuess(w, g.answer).map((m) => square[m]).join(''));
  const head = g.mode === 'daily' ? `${WORDS_TITLE} del ${g.day}` : WORDS_TITLE;
  return `${head} · ${g.status === 'won' ? g.guesses.length : 'X'}/${MAX_WORD_GUESSES}\n${rows.join('\n')}`;
}
