/**
 * Reflex tester: lo schermo diventa verde dopo un'attesa a caso e bisogna toccarlo il più in fretta possibile.
 * Una prova è di 5 round; toccare prima del verde (o entro 100 ms, troppo presto per essere un riflesso) è una
 * partenza anticipata. Le stesse regole valgono online (vedi 20261208000001_reflex_online.sql).
 */

export const REFLEX_TITLE = 'Reflex tester';
export const REFLEX_TAGLINE = 'Controlla ora se i riflessi li hai oltre allo specchio!';

/** Round di una prova. */
export const REFLEX_ROUNDS = 5;
/** Attesa prima del verde, in millisecondi. */
export const MIN_WAIT_MS = 1500;
export const MAX_WAIT_MS = 4500;
/** Sotto questo tempo non è un riflesso ma un tocco d'anticipo. */
export const ANTICIPATION_MS = 100;

/** Un round: il tempo di reazione in millisecondi, o null se si è partiti prima. */
export type ReflexTry = number | null;

export const randomWait = (rng: () => number = Math.random) => MIN_WAIT_MS + Math.floor(rng() * (MAX_WAIT_MS - MIN_WAIT_MS + 1));

/** Il tempo misurato vale come riflesso? (altrimenti è una partenza anticipata) */
export const toTry = (ms: number | null): ReflexTry => (ms === null || ms < ANTICIPATION_MS ? null : Math.round(ms));

/** Punti di un round (come online): 1000 meno i millisecondi, 0 da un secondo in su o partendo prima. */
export const reflexPoints = (t: ReflexTry) => (t === null ? 0 : Math.max(0, 1000 - t));

export interface ReflexSummary {
  /** Media dei round validi (null se tutti anticipati). */
  average: number | null;
  best: number | null;
  early: number;
  points: number;
}

export function summarize(tries: ReflexTry[]): ReflexSummary {
  const valid = tries.filter((t): t is number => t !== null);
  return {
    average: valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null,
    best: valid.length ? Math.min(...valid) : null,
    early: tries.length - valid.length,
    points: tries.reduce<number>((a, t) => a + reflexPoints(t), 0),
  };
}

/** Giudizio sulla media (al telefono si aggiunge un po' di ritardo del touch: 250-300 ms è già buono). */
export function rating(average: number | null): { title: string; emoji: string } {
  if (average === null) return { title: 'Troppa fretta!', emoji: '🙈' };
  if (average < 200) return { title: 'Fulmine', emoji: '⚡' };
  if (average < 250) return { title: 'Riflessi da pilota', emoji: '🏎️' };
  if (average < 300) return { title: 'Ottimi riflessi', emoji: '😎' };
  if (average < 350) return { title: 'Nella media', emoji: '🙂' };
  if (average < 420) return { title: 'Un po’ assonnato', emoji: '🥱' };
  return { title: 'Svegliati!', emoji: '😴' };
}

/** "245 ms" o "presto" per una partenza anticipata. */
export const formatTry = (t: ReflexTry) => (t === null ? 'presto' : `${t} ms`);

/** Testo da condividere. */
export function reflexShareText(tries: ReflexTry[]): string {
  const s = summarize(tries);
  const r = rating(s.average);
  const lines = tries.map((t, i) => `${i + 1}. ${t === null ? '🟥 partenza anticipata' : `🟩 ${t} ms`}`);
  return [
    `${REFLEX_TITLE} ${r.emoji} ${r.title}`,
    s.average !== null ? `Media ${s.average} ms · migliore ${s.best} ms` : 'Tutte partenze anticipate',
    ...lines,
  ].join('\n');
}
