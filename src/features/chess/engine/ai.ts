/**
 * Computer degli scacchi: alpha-beta con approfondimento progressivo, tabella delle trasposizioni,
 * ricerca quiescente, mossa nulla e riduzioni per le mosse tardive.
 * La ricerca si ferma ogni pochi millisecondi (await) così l'interfaccia resta reattiva.
 */
import {
  BISHOP,
  colorOf,
  F_CAPTURE,
  genMoves,
  INITIAL_FEN,
  inCheck,
  KING,
  leftKingInCheck,
  legalMoves,
  makeMove,
  makeNull,
  moveFlags,
  moveFrom,
  movePromo,
  moveTo,
  parseFen,
  PAWN,
  Position,
  QUEEN,
  typeOf,
  uciOf,
  unmakeMove,
  unmakeNull,
  WHITE,
} from './board';
import type { ChessState } from './game';

export type ChessLevel = 'easy' | 'medium' | 'hard';

interface LevelConfig {
  maxDepth: number;
  timeMs: number;
  /** Rumore casuale (centipedoni) sul punteggio delle mosse alla radice. */
  noise: number;
  /** Cerca ogni mossa alla radice con finestra piena (serve per il rumore). */
  fullWidth: boolean;
  book: boolean;
  /**
   * In fondo alla ricerca completa gli scambi di pezzi in sospeso. Senza (livello facile) non vede
   * le riprese: lascia pezzi in presa come un principiante.
   */
  quiesce: boolean;
}

// Livelli volutamente alla portata di un giocatore normale: anche il difficile calcola poche mosse
// e ogni tanto sceglie una mossa un po' peggiore.
export const LEVELS: Record<ChessLevel, LevelConfig> = {
  easy: { maxDepth: 1, timeMs: 300, noise: 220, fullWidth: true, book: false, quiesce: false },
  medium: { maxDepth: 2, timeMs: 500, noise: 80, fullWidth: true, book: true, quiesce: true },
  hard: { maxDepth: 4, timeMs: 1000, noise: 25, fullWidth: true, book: true, quiesce: true },
};

// ---------- Valutazione ----------

const VALUE = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];

// Tabelle posizionali dal punto di vista del bianco, dalla traversa 8 alla 1 (come si legge una scacchiera).
// prettier-ignore
const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 25, 25, 10,  5,  5,
   0,  0,  0, 20, 20,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0];
// prettier-ignore
const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50];
// prettier-ignore
const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20];
// prettier-ignore
const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  5,  5,  0,  0,  0];
// prettier-ignore
const PST_QUEEN = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
   -5,  0,  5,  5,  5,  5,  0, -5,
    0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20];
// prettier-ignore
const PST_KING_MID = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20];
// prettier-ignore
const PST_KING_END = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50];
const PST = [[], PST_PAWN, PST_KNIGHT, PST_BISHOP, PST_ROOK, PST_QUEEN];
const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];

const center = (sq: number) => Math.max(3 - (sq & 7), (sq & 7) - 4) + Math.max(3 - (sq >> 3), (sq >> 3) - 4);
const distance = (a: number, b: number) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)));

/** Valutazione statica in centipedoni dal punto di vista di chi muove. */
export function evaluate(pos: Position): number {
  const b = pos.board;
  let mid = 0;
  let phase = 0;
  const bishops = [0, 0];
  const material = [0, 0];
  // Traversa più avanzata / più arretrata dei pedoni per colonna (per i pedoni passati).
  const wPawnMin = [8, 8, 8, 8, 8, 8, 8, 8];
  const bPawnMax = [-1, -1, -1, -1, -1, -1, -1, -1];
  const wPawns: number[] = [];
  const bPawns: number[] = [];

  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p) continue;
    const t = typeOf(p);
    const white = colorOf(p) === WHITE;
    const idx = white ? sq ^ 56 : sq; // indice nella tabella (letta dalla traversa 8)
    if (t === KING) continue;
    const v = VALUE[t] + PST[t][idx];
    mid += white ? v : -v;
    phase += PHASE[t];
    if (t !== PAWN) material[white ? 0 : 1] += VALUE[t];
    if (t === BISHOP) bishops[white ? 0 : 1]++;
    if (t === PAWN) {
      const f = sq & 7;
      const r = sq >> 3;
      if (white) {
        wPawns.push(sq);
        if (r < wPawnMin[f]) wPawnMin[f] = r;
      } else {
        bPawns.push(sq);
        if (r > bPawnMax[f]) bPawnMax[f] = r;
      }
    }
  }
  if (phase > 24) phase = 24;
  const endW = 24 - phase;

  // Re: sicurezza in apertura, centralità nel finale.
  const wk = pos.kings[0];
  const bk = pos.kings[1];
  const kingScore =
    (PST_KING_MID[wk ^ 56] * phase + PST_KING_END[wk ^ 56] * endW - (PST_KING_MID[bk] * phase + PST_KING_END[bk] * endW)) / 24;
  let score = mid + kingScore;

  if (bishops[0] >= 2) score += 30;
  if (bishops[1] >= 2) score -= 30;

  // Pedoni passati: contano di più nel finale.
  let passed = 0;
  for (const sq of wPawns) {
    const f = sq & 7;
    const r = sq >> 3;
    let free = true;
    for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1) && free; ff++) if (bPawnMax[ff] > r) free = false;
    if (free) passed += PASSED[r];
  }
  for (const sq of bPawns) {
    const f = sq & 7;
    const r = sq >> 3;
    let free = true;
    for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1) && free; ff++) if (wPawnMin[ff] < r) free = false;
    if (free) passed -= PASSED[7 - r];
  }
  score += (passed * (8 + endW)) / 16;

  // Finali vinti: spinge il re avversario sul bordo e avvicina il proprio (per arrivare al matto).
  const lead = material[0] - material[1];
  if (phase <= 8 && Math.abs(lead) >= 300) {
    const loserKing = lead > 0 ? bk : wk;
    const mop = center(loserKing) * 10 + (14 - distance(wk, bk)) * 4;
    score += lead > 0 ? mop : -mop;
  }

  return (pos.turn === WHITE ? score : -score) | 0;
}

// ---------- Ricerca ----------

const INF = 1_000_000;
const MATE = 100_000;
const TT_BITS = 17;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;
const MAX_PLY = 64;

class Searcher {
  private ttLo = new Int32Array(TT_SIZE);
  private ttHi = new Int32Array(TT_SIZE);
  private ttMove = new Int32Array(TT_SIZE);
  private ttScore = new Int32Array(TT_SIZE);
  private ttDepth = new Int8Array(TT_SIZE);
  private ttFlag = new Int8Array(TT_SIZE);
  private killers = new Int32Array(MAX_PLY * 2);
  private history = new Int32Array(64 * 64);
  /** Hash delle posizioni precedenti (partita + ricerca), coppie lo/hi. */
  private stackLo: number[] = [];
  private stackHi: number[] = [];
  nodes = 0;
  deadline = 0;
  aborted = false;
  /** Completa gli scambi in fondo alla ricerca (vedi LevelConfig.quiesce). */
  quiesceOn = true;

  constructor(public pos: Position) {}

  setHistory(lo: number[], hi: number[]) {
    this.stackLo = lo;
    this.stackHi = hi;
  }

  private isRepetition(): boolean {
    const { hashLo, hashHi, halfmove } = this.pos;
    const n = this.stackLo.length;
    for (let i = n - 3, k = 2; i >= 0 && k <= halfmove; i -= 2, k += 2) {
      if (this.stackLo[i] === hashLo && this.stackHi[i] === hashHi) return true;
    }
    return false;
  }

  push() {
    this.stackLo.push(this.pos.hashLo);
    this.stackHi.push(this.pos.hashHi);
  }
  pop() {
    this.stackLo.pop();
    this.stackHi.pop();
  }

  private orderScore(m: number, ttMove: number, ply: number): number {
    if (m === ttMove) return 10_000_000;
    const flags = moveFlags(m);
    if (flags & F_CAPTURE) {
      const victim = flags & 2 ? PAWN : typeOf(this.pos.board[moveTo(m)]);
      const attacker = typeOf(this.pos.board[moveFrom(m)]);
      return 1_000_000 + victim * 10 - attacker + (movePromo(m) === QUEEN ? 500 : 0);
    }
    if (movePromo(m) === QUEEN) return 950_000;
    if (this.killers[ply * 2] === m) return 900_000;
    if (this.killers[ply * 2 + 1] === m) return 800_000;
    return this.history[m & 4095];
  }

  /** Ordina le mosse (in loco) per punteggio decrescente. */
  private sort(moves: number[], ttMove: number, ply: number) {
    const scores = moves.map((m) => this.orderScore(m, ttMove, ply));
    const idx = moves.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
    const copy = idx.map((i) => moves[i]);
    for (let i = 0; i < copy.length; i++) moves[i] = copy[i];
  }

  private tick() {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) this.aborted = true;
  }

  private hasPieces(color: number): boolean {
    for (const p of this.pos.board) {
      if (p && colorOf(p) === color) {
        const t = typeOf(p);
        if (t !== PAWN && t !== KING) return true;
      }
    }
    return false;
  }

  quiesce(alpha: number, beta: number, ply: number): number {
    this.tick();
    if (this.aborted) return 0;
    const stand = evaluate(this.pos);
    if (ply >= MAX_PLY) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const moves = genMoves(this.pos, [], true);
    this.sort(moves, 0, Math.min(ply, MAX_PLY - 1));
    for (const m of moves) {
      const u = makeMove(this.pos, m);
      if (leftKingInCheck(this.pos)) {
        unmakeMove(this.pos, u);
        continue;
      }
      const score = -this.quiesce(-beta, -alpha, ply + 1);
      unmakeMove(this.pos, u);
      if (this.aborted) return 0;
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  search(depth: number, alpha: number, beta: number, ply: number, allowNull: boolean): number {
    this.tick();
    if (this.aborted) return 0;
    const pos = this.pos;
    if (ply > 0 && (pos.halfmove >= 100 || this.isRepetition())) return 0;
    if (ply >= MAX_PLY) return evaluate(pos);

    const checked = inCheck(pos);
    if (checked) depth++;
    if (depth <= 0) return this.quiesceOn ? this.quiesce(alpha, beta, ply) : evaluate(pos);

    // Tabella delle trasposizioni.
    const slot = pos.hashLo & TT_MASK;
    let ttMove = 0;
    if (this.ttLo[slot] === pos.hashLo && this.ttHi[slot] === pos.hashHi) {
      ttMove = this.ttMove[slot];
      if (ply > 0 && this.ttDepth[slot] >= depth) {
        let s = this.ttScore[slot];
        if (s > MATE - 1000) s -= ply;
        else if (s < -MATE + 1000) s += ply;
        const flag = this.ttFlag[slot];
        if (flag === EXACT || (flag === LOWER && s >= beta) || (flag === UPPER && s <= alpha)) return s;
      }
    }

    // Mossa nulla: se anche passando il turno si resta sopra beta, la posizione è già buona abbastanza.
    if (allowNull && !checked && depth >= 3 && ply > 0 && beta < MATE - 1000 && this.hasPieces(pos.turn) && evaluate(pos) >= beta) {
      const u = makeNull(pos);
      this.push();
      const s = -this.search(depth - 3, -beta, -beta + 1, ply + 1, false);
      this.pop();
      unmakeNull(pos, u);
      if (this.aborted) return 0;
      if (s >= beta) return beta;
    }

    const moves = genMoves(pos, []);
    this.sort(moves, ttMove, ply);
    const origAlpha = alpha;
    let best = -INF;
    let bestMove = 0;
    let legal = 0;
    for (const m of moves) {
      const u = makeMove(pos, m);
      if (leftKingInCheck(pos)) {
        unmakeMove(pos, u);
        continue;
      }
      legal++;
      this.push();
      const quiet = !(moveFlags(m) & F_CAPTURE) && !movePromo(m);
      let score: number;
      if (legal === 1) {
        score = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        const givesCheck = inCheck(pos);
        const r = depth >= 3 && legal > 4 && quiet && !checked && !givesCheck ? (legal > 12 && depth >= 5 ? 2 : 1) : 0;
        score = -this.search(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (score > alpha && (r > 0 || score < beta)) score = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      this.pop();
      unmakeMove(pos, u);
      if (this.aborted) return 0;
      if (score > best) {
        best = score;
        bestMove = m;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            if (quiet) {
              if (this.killers[ply * 2] !== m) {
                this.killers[ply * 2 + 1] = this.killers[ply * 2];
                this.killers[ply * 2] = m;
              }
              this.history[m & 4095] += depth * depth;
            }
            break;
          }
        }
      }
    }
    if (legal === 0) return checked ? -MATE + ply : 0;

    let stored = best;
    if (stored > MATE - 1000) stored += ply;
    else if (stored < -MATE + 1000) stored -= ply;
    this.ttLo[slot] = pos.hashLo;
    this.ttHi[slot] = pos.hashHi;
    this.ttMove[slot] = bestMove;
    this.ttScore[slot] = stored;
    this.ttDepth[slot] = depth;
    this.ttFlag[slot] = best <= origAlpha ? UPPER : best >= beta ? LOWER : EXACT;
    return best;
  }
}

// ---------- Apertura ----------

/** Piccolo repertorio per variare le prime mosse (mossa UCI dopo la sequenza indicata). */
const BOOK: Record<string, string[]> = {
  '': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  e2e4: ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
  d2d4: ['d7d5', 'g8f6'],
  c2c4: ['e7e5', 'g8f6', 'c7c5'],
  g1f3: ['d7d5', 'g8f6'],
  'e2e4 e7e5': ['g1f3'],
  'e2e4 e7e5 g1f3': ['b8c6'],
  'e2e4 e7e5 g1f3 b8c6': ['f1b5', 'f1c4', 'd2d4'],
  'e2e4 c7c5': ['g1f3', 'b1c3'],
  'e2e4 c7c5 g1f3': ['d7d6', 'b8c6', 'e7e6'],
  'e2e4 e7e6': ['d2d4'],
  'e2e4 e7e6 d2d4': ['d7d5'],
  'e2e4 c7c6': ['d2d4'],
  'e2e4 c7c6 d2d4': ['d7d5'],
  'd2d4 d7d5': ['c2c4', 'g1f3'],
  'd2d4 d7d5 c2c4': ['e7e6', 'c7c6'],
  'd2d4 g8f6': ['c2c4', 'g1f3'],
  'd2d4 g8f6 c2c4': ['e7e6', 'g7g6'],
  'c2c4 e7e5': ['b1c3'],
  'g1f3 d7d5': ['d2d4', 'g2g3'],
};

// ---------- Interfaccia ----------

export interface ThinkResult {
  uci: string;
  /** Punteggio in centipedoni per chi muove. */
  score: number;
  depth: number;
}

const defaultYield = () => new Promise<void>((r) => setTimeout(r, 0));

/** Sceglie la mossa del computer per la posizione attuale della partita. */
export async function think(
  state: ChessState,
  level: ChessLevel,
  opts: { rng?: () => number; yieldFn?: () => Promise<void>; timeMs?: number } = {},
): Promise<ThinkResult> {
  const cfg = LEVELS[level];
  const rng = opts.rng ?? Math.random;
  const yieldFn = opts.yieldFn ?? defaultYield;

  // Ricostruisce la partita per conoscere le posizioni già viste (ripetizioni).
  const pos = parseFen(state.start);
  const lo: number[] = [];
  const hi: number[] = [];
  for (const mv of state.moves) {
    lo.push(pos.hashLo);
    hi.push(pos.hashHi);
    const m = legalMoves(pos).find((x) => uciOf(x) === mv.uci);
    if (m === undefined) throw new Error('illegal_move');
    makeMove(pos, m);
  }
  lo.push(pos.hashLo);
  hi.push(pos.hashHi);
  const root = legalMoves(pos);
  if (root.length === 0) throw new Error('game_over');
  if (root.length === 1) return { uci: uciOf(root[0]), score: 0, depth: 0 };

  if (cfg.book && state.start === INITIAL_FEN && state.moves.length < 6) {
    const line = BOOK[state.moves.map((m) => m.uci).join(' ')];
    const options = line?.filter((u) => root.some((m) => uciOf(m) === u));
    if (options?.length) return { uci: options[Math.floor(rng() * options.length)], score: 0, depth: 0 };
  }

  const s = new Searcher(pos);
  s.setHistory(lo, hi);
  s.deadline = Date.now() + (opts.timeMs ?? cfg.timeMs);
  s.quiesceOn = cfg.quiesce;

  let order = [...root];
  let scores: number[] = order.map(() => 0);
  let best = order[0];
  let bestScore = -INF;
  let reached = 0;
  let lastYield = Date.now();

  for (let depth = 1; depth <= cfg.maxDepth; depth++) {
    let alpha = -INF;
    let iterBest = 0;
    let iterScore = -INF;
    let iterBestIdx = -1;
    const iterScores: number[] = [];
    for (let i = 0; i < order.length; i++) {
      const m = order[i];
      const u = makeMove(pos, m);
      s.push();
      let sc: number;
      if (cfg.fullWidth || i === 0) {
        sc = -s.search(depth - 1, -INF, cfg.fullWidth ? INF : -alpha, 1, true);
      } else {
        sc = -s.search(depth - 1, -alpha - 1, -alpha, 1, true);
        if (sc > alpha && !s.aborted) sc = -s.search(depth - 1, -INF, -alpha, 1, true);
      }
      s.pop();
      unmakeMove(pos, u);
      if (s.aborted) break;
      iterScores.push(sc);
      if (sc > iterScore) {
        iterScore = sc;
        iterBest = m;
        iterBestIdx = i;
        if (sc > alpha) alpha = sc;
      }
      if (Date.now() - lastYield > 16) {
        await yieldFn();
        lastYield = Date.now();
        if (Date.now() > s.deadline) s.aborted = true;
      }
      if (s.aborted) break;
    }
    if (iterScores.length === order.length) {
      best = iterBest;
      bestScore = iterScore;
      reached = depth;
      // La prossima iterazione parte dalle mosse migliori.
      const idx = order.map((_, i) => i).sort((a, b) => iterScores[b] - iterScores[a]);
      order = idx.map((i) => order[i]);
      scores = idx.map((i) => iterScores[i]);
    } else if (iterBestIdx > 0) {
      // Iterazione interrotta, ma ha già trovato una mossa migliore della precedente.
      best = iterBest;
      bestScore = iterScore;
    }
    if (s.aborted || Math.abs(bestScore) > MATE - 1000) break;
  }

  // Livelli più bassi: un po' di rumore sul punteggio, così a volte sbagliano.
  if (cfg.noise > 0 && reached > 0) {
    let pick = 0;
    let top = -INF;
    for (let i = 0; i < order.length; i++) {
      // Le mosse che danno o evitano il matto non si toccano.
      const mateish = Math.abs(scores[i]) > MATE - 1000;
      const v = scores[i] + (mateish ? 0 : (rng() * 2 - 1) * cfg.noise);
      if (v > top) {
        top = v;
        pick = i;
      }
    }
    best = order[pick];
    bestScore = scores[pick];
  }

  return { uci: uciOf(best), score: bestScore, depth: reached };
}

export const CHESS_LEVEL_TEXT: Record<ChessLevel, string> = {
  easy: 'Guarda solo la mossa successiva: lascia pezzi in presa e sbaglia spesso',
  medium: 'Pensa due mosse avanti e ogni tanto si distrae',
  hard: 'Calcola qualche mossa in più, ma può ancora sbagliare',
};
