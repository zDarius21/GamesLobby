/** Statistiche del Reflex tester: funzioni pure (salvate da store.ts). */
import { ReflexTry, summarize } from './engine';

export interface ReflexEntry {
  at: number;
  average: number | null;
  best: number | null;
  early: number;
}

export interface ReflexStats {
  played: number;
  /** Miglior media di una prova. */
  bestAverage: number | null;
  /** Miglior tempo di un singolo round. */
  bestSingle: number | null;
  rounds: number;
  early: number;
  /** Ultime prove, dalla più recente. */
  history: ReflexEntry[];
}

export const emptyReflexStats = (): ReflexStats => ({ played: 0, bestAverage: null, bestSingle: null, rounds: 0, early: 0, history: [] });

const better = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));

export function addReflexResult(stats: ReflexStats, tries: ReflexTry[], at = Date.now()): ReflexStats {
  const s = summarize(tries);
  return {
    played: stats.played + 1,
    bestAverage: better(stats.bestAverage, s.average),
    bestSingle: better(stats.bestSingle, s.best),
    rounds: stats.rounds + tries.length,
    early: stats.early + s.early,
    history: [{ at, average: s.average, best: s.best, early: s.early }, ...stats.history].slice(0, 30),
  };
}

