/**
 * Pixel Lettere: trova la parola italiana di 5 lettere in 5 tentativi. Ogni tentativo si vede scritto con
 * lettere a pixel (alfabeto in font.ts) e, lettera per lettera:
 * - se la lettera è quella giusta, si colora tutta di blu;
 * - altrimenti si colorano i suoi pixel nelle righe scoperte: verde se anche la lettera giusta ha quel pixel,
 *   rosso se non ce l'ha. Il primo tentativo scopre la prima riga in alto, il secondo le prime due, e così via.
 * Delle righe non ancora scoperte non si sa niente; nemmeno dei pixel spenti della lettera provata.
 */
import { hashString, mulberry32 } from '@/features/game/engine/rng';
import { dayNumber, PuzzleMode, todayKey } from '@/features/puzzle/stats';
import { isValidWord } from '@/features/words/engine';
import { ANSWERS } from '@/features/words/words';
import { glyph, PIXEL_SIZE } from './font';

export const PIXEL_TITLE = 'Pixel Lettere';
export const PIXEL_TAGLINE = 'Indovina la parola dai pixel delle lettere';
export const PIXEL_WORD_LENGTH = 5;
export const MAX_PIXEL_GUESSES = 5;

/** Pixel di una lettera provata: g = c'è anche nella lettera giusta, r = non c'è, . = spento nella lettera provata. */
export type PixelCell = 'g' | 'r' | '.';

/** Esito di una lettera: giusta, oppure i pixel delle righe scoperte (5 per riga). */
export type PixelMark = { right: true } | { right: false; cells: PixelCell[] };

export interface PixelGame {
  mode: PuzzleMode;
  /** Sfida del giorno: data "AAAA-MM-GG". */
  day?: string;
  answer: string;
  guesses: string[];
  status: 'playing' | 'won' | 'lost';
  seed: number;
}

/** Righe scoperte dal tentativo numero `attempt` (da 1). */
export const revealedRows = (attempt: number) => Math.max(1, Math.min(PIXEL_SIZE, attempt));

/**
 * Esito di un tentativo nel formato del server: una parte per lettera separata da virgole, "c" se la lettera è
 * giusta, altrimenti un carattere (g, r, .) per ogni pixel delle righe scoperte.
 * Deve dare lo stesso risultato di private.pixel_marks nel database.
 */
export function pixelMarks(guess: string, answer: string, attempt: number): string {
  const g = guess.toLowerCase();
  const a = answer.toLowerCase();
  const n = revealedRows(attempt) * PIXEL_SIZE;
  const parts: string[] = [];
  for (let i = 0; i < PIXEL_WORD_LENGTH; i++) {
    if (g[i] === a[i]) {
      parts.push('c');
      continue;
    }
    const gp = glyph(g[i]);
    const ap = glyph(a[i]);
    let s = '';
    for (let k = 0; k < n; k++) s += gp[k] ? (ap[k] ? 'g' : 'r') : '.';
    parts.push(s);
  }
  return parts.join(',');
}

/** Esiti del server ("c,g.r..,…") → esiti delle lettere. */
export function parsePixelMarks(s: string): PixelMark[] {
  return s.split(',').map((part) => (part === 'c' ? { right: true as const } : { right: false as const, cells: part.split('') as PixelCell[] }));
}

/** Esiti di tutti i tentativi di una partita. */
export const gameMarks = (g: Pick<PixelGame, 'guesses' | 'answer'>): PixelMark[][] =>
  g.guesses.map((w, i) => parsePixelMarks(pixelMarks(w, g.answer, i + 1)));

/** Progressi da mostrare agli altri online: per ogni lettera r = giusta, a = no (come in Indovina la parola). */
export const pixelProgress = (guess: string, answer: string) =>
  guess
    .toLowerCase()
    .split('')
    .map((ch, i) => (ch === answer[i] ? 'r' : 'a'))
    .join('');

/** Ordine fisso (mescolato una volta, diverso da Indovina la parola) delle parole del giorno. */
const DAILY_ORDER = (() => {
  const words = ANSWERS.slice().sort();
  const rng = mulberry32(0x91c5_e1a7);
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  return words;
})();

/** Parola del giorno di Pixel Lettere (uguale per tutti nello stesso giorno). */
export function dailyPixelWord(day: string): string {
  const n = DAILY_ORDER.length;
  return DAILY_ORDER[((dayNumber(day) % n) + n) % n];
}

export function newPixelGame(mode: PuzzleMode, seed: number, opts: { day?: string; avoid?: string } = {}): PixelGame {
  const day = mode === 'daily' ? (opts.day ?? todayKey()) : undefined;
  let answer: string;
  if (day) answer = dailyPixelWord(day);
  else {
    const rng = mulberry32(seed ^ hashString('pixel'));
    do answer = ANSWERS[Math.floor(rng() * ANSWERS.length)];
    while (answer === opts.avoid && ANSWERS.length > 1);
  }
  return { mode, day, answer, guesses: [], status: 'playing', seed };
}

/** Prova una parola. Restituisce la partita aggiornata oppure un messaggio d'errore. */
export function guessPixel(g: PixelGame, input: string): PixelGame | string {
  if (g.status !== 'playing') return 'La partita è finita';
  const w = input.toLowerCase();
  if (w.length !== PIXEL_WORD_LENGTH) return `Servono ${PIXEL_WORD_LENGTH} lettere`;
  if (!isValidWord(w)) return 'Parola non presente nel dizionario';
  if (g.guesses.includes(w)) return "L'hai già provata";
  const guesses = [...g.guesses, w];
  const status = w === g.answer ? 'won' : guesses.length >= MAX_PIXEL_GUESSES ? 'lost' : 'playing';
  return { ...g, guesses, status };
}

/** Arrendersi: si vede la parola e la partita conta come persa. */
export function giveUpPixel(g: PixelGame): PixelGame {
  return g.status === 'playing' ? { ...g, status: 'lost' } : g;
}

/** Risultato da condividere: blu = lettera giusta, verde = qualche pixel in comune, rosso = nessuno. */
export function pixelShareText(g: PixelGame): string {
  const rows = gameMarks(g).map((marks) =>
    marks.map((m) => (m.right ? '🟦' : m.cells.includes('g') ? '🟩' : m.cells.includes('r') ? '🟥' : '⬜')).join(''),
  );
  const head = g.mode === 'daily' ? `${PIXEL_TITLE} del ${g.day}` : PIXEL_TITLE;
  return `${head} · ${g.status === 'won' ? g.guesses.length : 'X'}/${MAX_PIXEL_GUESSES}\n${rows.join('\n')}`;
}
