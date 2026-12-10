/**
 * Computer della dama: ricerca alfa-beta con approfondimento iterativo e tempo massimo.
 * Le prese sono obbligatorie, quindi a profondità zero si continua finché ci sono prese (niente
 * "effetto orizzonte" a metà di uno scambio). La ricerca si ferma ogni pochi millisecondi (await)
 * così l'interfaccia resta reattiva.
 */
import type { AiLevel } from '@/features/cards/engine/deck';
import { applyToBoard, Board, CheckersState, isKing, legalMoves, legalMovesOf, Move, moveId, other, Side, sideOf } from './rules';

export type CheckersLevel = AiLevel;

interface LevelConfig {
  maxDepth: number;
  timeMs: number;
  /** Rumore sul punteggio delle mosse (in centesimi di pedina): più alto, più errori. */
  noise: number;
}

const LEVELS: Record<CheckersLevel, LevelConfig> = {
  easy: { maxDepth: 2, timeMs: 300, noise: 120 },
  medium: { maxDepth: 5, timeMs: 600, noise: 35 },
  hard: { maxDepth: 14, timeMs: 1300, noise: 0 },
};

export const CHECKERS_LEVEL_TEXT: Record<CheckersLevel, string> = {
  easy: 'Guarda solo la mossa successiva e si fa mangiare spesso',
  medium: 'Pensa qualche mossa avanti, ma ogni tanto si distrae',
  hard: 'Calcola a fondo gli scambi e difende bene la base',
};

const INF = 1_000_000;
const WIN = 100_000;
const MAN = 100;
const KING = 165;

/** Valutazione per il Bianco (positivo: meglio il Bianco). */
function evaluate(board: Board): number {
  let score = 0;
  let wCount = 0;
  let bCount = 0;
  for (let s = 0; s < 64; s++) {
    const p = board[s];
    if (!p) continue;
    const r = s >> 3;
    const f = s & 7;
    const sign = sideOf(p) === 'w' ? 1 : -1;
    if (sign > 0) wCount++;
    else bCount++;
    let v: number;
    if (isKing(p)) {
      // la dama vale di più al centro, dove controlla più case
      v = KING + (3.5 - Math.abs(3.5 - f)) * 3 + (3.5 - Math.abs(3.5 - r)) * 3;
    } else {
      const adv = sign > 0 ? r : 7 - r;
      v = MAN + adv * adv * 1.2;
      // pedine sulla riga di partenza: difendono dalle dame avversarie
      if (adv === 0) v += 8;
      // al centro sono più forti, sul bordo meno mobili
      if (f >= 2 && f <= 5 && r >= 2 && r <= 5) v += 6;
      if (f === 0 || f === 7) v -= 4;
    }
    score += sign * v;
  }
  // in vantaggio conviene semplificare (scambiare pezzi)
  if (wCount !== bCount) score += (wCount > bCount ? 1 : -1) * (24 - wCount - bCount) * 4;
  return score;
}

class Searcher {
  deadline = 0;
  aborted = false;
  nodes = 0;

  /** Punteggio per chi muove. */
  search(board: Board, turn: Side, depth: number, alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) this.aborted = true;
    if (this.aborted) return 0;
    const moves = legalMovesOf(board, turn);
    if (moves.length === 0) return -WIN + ply;
    const forced = moves[0].captured.length > 0;
    // a profondità zero si va avanti solo con le prese (fino a un limite)
    if (depth <= 0 && (!forced || depth < -8)) {
      const e = evaluate(board);
      return turn === 'w' ? e : -e;
    }
    // prima le prese più grosse
    if (moves.length > 1 && forced) moves.sort((a, b) => b.captured.length - a.captured.length);
    // una presa obbligata e senza alternative non consuma profondità (le prese sono finite: niente cicli)
    const nextDepth = moves.length === 1 && forced ? depth : depth - 1;
    let best = -INF;
    for (const m of moves) {
      const next = applyToBoard(board, m).board;
      const sc = -this.search(next, other(turn), nextDepth, -beta, -alpha, ply + 1);
      if (this.aborted) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return best;
  }
}

const defaultYield = () => new Promise<void>((r) => setTimeout(r, 0));

export interface ThinkResult {
  /** Id della mossa (vedi `moveId`). */
  id: string;
  score: number;
  depth: number;
}

/** Sceglie la mossa del computer per la posizione attuale della partita. */
export async function think(
  state: CheckersState,
  level: CheckersLevel,
  opts: { rng?: () => number; yieldFn?: () => Promise<void>; timeMs?: number } = {},
): Promise<ThinkResult> {
  const cfg = LEVELS[level];
  const rng = opts.rng ?? Math.random;
  const yieldFn = opts.yieldFn ?? defaultYield;
  const root = legalMoves(state);
  if (root.length === 0) throw new Error('game_over');
  if (root.length === 1) return { id: moveId(root[0]), score: 0, depth: 0 };

  const s = new Searcher();
  s.deadline = Date.now() + (opts.timeMs ?? cfg.timeMs);
  let order: Move[] = [...root];
  let scores: number[] = order.map(() => 0);
  let reached = 0;
  let lastYield = Date.now();

  for (let depth = 1; depth <= cfg.maxDepth; depth++) {
    const iter: number[] = [];
    let alpha = -INF;
    for (const m of order) {
      const next = applyToBoard(state.board, m).board;
      // con il rumore servono i punteggi veri di tutte le mosse: finestra piena
      const sc = -s.search(next, other(state.turn), depth - 1, -INF, cfg.noise ? INF : -alpha, 1);
      if (s.aborted) break;
      iter.push(sc);
      if (sc > alpha) alpha = sc;
      if (Date.now() - lastYield > 16) {
        await yieldFn();
        lastYield = Date.now();
        if (Date.now() > s.deadline) s.aborted = true;
      }
      if (s.aborted) break;
    }
    if (iter.length < order.length) break;
    reached = depth;
    const idx = order.map((_, i) => i).sort((a, b) => iter[b] - iter[a]);
    order = idx.map((i) => order[i]);
    scores = idx.map((i) => iter[i]);
    if (Math.abs(scores[0]) > WIN - 1000) break;
  }

  let pick = 0;
  if (cfg.noise > 0 && reached > 0) {
    let top = -INF;
    for (let i = 0; i < order.length; i++) {
      // le mosse che vincono o perdono la partita non si toccano
      const decisive = Math.abs(scores[i]) > WIN - 1000;
      const v = scores[i] + (decisive ? 0 : (rng() * 2 - 1) * cfg.noise);
      if (v > top) {
        top = v;
        pick = i;
      }
    }
  }
  return { id: moveId(order[pick]), score: scores[pick], depth: reached };
}
