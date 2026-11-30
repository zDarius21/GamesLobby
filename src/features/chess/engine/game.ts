/**
 * Partita a scacchi come dato JSON: la salvano lo store (contro il computer) e il server (online).
 * Le mosse arrivano in notazione UCI ("e2e4", "e7e8q").
 */
import {
  BLACK,
  canMate,
  colorOf,
  F_CASTLE,
  INITIAL_FEN,
  inCheck,
  insufficientMaterial,
  KING,
  legalMoves,
  makeMove,
  moveFlags,
  moveFrom,
  movePromo,
  moveTo,
  parseFen,
  parseSquare,
  PAWN,
  pieceChar,
  Position,
  squareName,
  toFen,
  typeOf,
  uciOf,
  WHITE,
} from './board';

export { INITIAL_FEN } from './board';

export type Color = 'w' | 'b';
export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'fifty'
  | 'material'
  | 'resign'
  | 'timeout'
  | 'agreement';

export interface ChessResult {
  /** null = patta. */
  winner: Color | null;
  reason: EndReason;
}

export interface MoveRecord {
  uci: string;
  san: string;
}

export interface ChessState {
  /** Posizione iniziale (di solito quella standard). */
  start: string;
  fen: string;
  moves: MoveRecord[];
  /** Chiavi delle posizioni raggiunte (per la ripetizione), compresa quella attuale. */
  keys: string[];
  check: boolean;
  result: ChessResult | null;
}

/** Mossa legale per l'interfaccia. */
export interface UiMove {
  from: number;
  to: number;
  /** Pezzo di promozione ('q', 'r', 'b', 'n') o null. */
  promo: string | null;
  uci: string;
  capture: boolean;
}

export const END_REASON_LABELS: Record<EndReason, string> = {
  checkmate: 'Scacco matto',
  stalemate: 'Stallo',
  repetition: 'Triplice ripetizione',
  fifty: 'Regola delle 50 mosse',
  material: 'Materiale insufficiente',
  resign: 'Abbandono',
  timeout: 'Tempo scaduto',
  agreement: 'Patta d\'accordo',
};

const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const turnOf = (s: ChessState): Color => (s.fen.split(' ')[1] === 'b' ? 'b' : 'w');

export function createChessState(start: string = INITIAL_FEN): ChessState {
  const pos = parseFen(start);
  const fen = toFen(pos);
  return { start: fen, fen, moves: [], keys: [positionKey(fen)], check: inCheck(pos), result: null };
}

// ---------- Notazione ----------

const SAN_LETTER = ['', '', 'N', 'B', 'R', 'Q', 'K'];

/** Notazione algebrica (inglese, standard) di una mossa legale, senza + o #. */
function sanBase(pos: Position, m: number, legal: number[]): string {
  const from = moveFrom(m);
  const to = moveTo(m);
  const flags = moveFlags(m);
  const piece = pos.board[from];
  const t = typeOf(piece);
  if (flags & F_CASTLE) return to > from ? 'O-O' : 'O-O-O';
  const capture = (flags & 1) !== 0;
  const dest = squareName(to);
  if (t === PAWN) {
    const promo = movePromo(m);
    return (capture ? squareName(from)[0] + 'x' : '') + dest + (promo ? '=' + SAN_LETTER[promo] : '');
  }
  // Disambiguazione tra pezzi uguali che possono andare sulla stessa casa.
  const rivals = legal.filter((o) => o !== m && moveTo(o) === to && pos.board[moveFrom(o)] === piece).map(moveFrom);
  let dis = '';
  if (rivals.length) {
    const name = squareName(from);
    const sameFile = rivals.some((r) => (r & 7) === (from & 7));
    const sameRank = rivals.some((r) => r >> 3 === from >> 3);
    if (!sameFile) dis = name[0];
    else if (!sameRank) dis = name[1];
    else dis = name;
  }
  return SAN_LETTER[t] + dis + (capture ? 'x' : '') + dest;
}

/** Notazione italiana: C cavallo, A alfiere, T torre, D donna, R re. */
export function italianSan(san: string): string {
  const map: Record<string, string> = { N: 'C', B: 'A', R: 'T', Q: 'D', K: 'R' };
  return san.replace(/[NBRQK]/g, (c) => map[c]);
}

// ---------- Gioco ----------

export function uiMoves(state: ChessState): UiMove[] {
  if (state.result) return [];
  const pos = parseFen(state.fen);
  return legalMoves(pos).map((m) => {
    const promo = movePromo(m);
    return {
      from: moveFrom(m),
      to: moveTo(m),
      promo: promo ? ' pnbrq'[promo] : null,
      uci: uciOf(m),
      capture: (moveFlags(m) & 1) !== 0,
    };
  });
}

/** Esegue una mossa (UCI). Lancia un errore se la partita è finita o la mossa non è legale. */
export function playMove(state: ChessState, uci: string): ChessState {
  if (state.result) throw new Error('game_over');
  const pos = parseFen(state.fen);
  const legal = legalMoves(pos);
  const m = legal.find((x) => uciOf(x) === uci.toLowerCase());
  if (m === undefined) throw new Error('illegal_move');
  let san = sanBase(pos, m, legal);
  const mover: Color = pos.turn === WHITE ? 'w' : 'b';
  makeMove(pos, m);
  const fen = toFen(pos);
  const key = positionKey(fen);
  const keys = [...state.keys, key];
  const check = inCheck(pos);
  const replies = legalMoves(pos).length;
  let result: ChessResult | null = null;
  if (replies === 0) result = check ? { winner: mover, reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
  else if (insufficientMaterial(pos)) result = { winner: null, reason: 'material' };
  else if (keys.filter((k) => k === key).length >= 3) result = { winner: null, reason: 'repetition' };
  else if (pos.halfmove >= 100) result = { winner: null, reason: 'fifty' };
  if (check) san += replies === 0 ? '#' : '+';
  return { ...state, fen, keys, check, result, moves: [...state.moves, { uci: uciOf(m), san }] };
}

/** Ricostruisce la partita togliendo le ultime `n` mosse. */
export function undoMoves(state: ChessState, n: number): ChessState {
  let s = createChessState(state.start);
  for (const mv of state.moves.slice(0, Math.max(0, state.moves.length - n))) s = playMove(s, mv.uci);
  return s;
}

/** Fine partita decisa fuori dalla scacchiera (abbandono, tempo, accordo). */
export function endGame(state: ChessState, result: ChessResult): ChessState {
  if (state.result) return state;
  return { ...state, result };
}

/** Tempo scaduto per `loser`: perde, a meno che l'avversario non possa più dare matto (patta). */
export function timeoutResult(state: ChessState, loser: Color): ChessResult {
  const pos = parseFen(state.fen);
  const winner = other(loser);
  return canMate(pos, winner === 'w' ? WHITE : BLACK) ? { winner, reason: 'timeout' } : { winner: null, reason: 'timeout' };
}

// ---------- Per l'interfaccia ----------

/** Scacchiera come 64 codici: "wK", "bp"... (case da a1 a h8), null se vuota. */
export function boardOf(state: ChessState): (string | null)[] {
  const pos = parseFen(state.fen);
  return pos.board.map((p) => (p ? (colorOf(p) === WHITE ? 'w' : 'b') + pieceChar(p).toUpperCase() : null));
}

/** Case di partenza e arrivo dell'ultima mossa. */
export function lastMoveOf(state: ChessState): { from: number; to: number } | null {
  const m = state.moves.at(-1);
  return m ? { from: parseSquare(m.uci.slice(0, 2)), to: parseSquare(m.uci.slice(2, 4)) } : null;
}

/** Case di una mossa UCI. */
export const squaresOf = (uci: string) => ({ from: parseSquare(uci.slice(0, 2)), to: parseSquare(uci.slice(2, 4)) });

/** Casa del re sotto scacco, se c'è. */
export function checkedKing(state: ChessState): number | null {
  if (!state.check) return null;
  const pos = parseFen(state.fen);
  return pos.kings[pos.turn ? 1 : 0];
}

const VALUES: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const START_COUNT: Record<string, number> = { P: 8, N: 2, B: 2, R: 2, Q: 1 };

/** Pezzi catturati da ciascun colore e vantaggio di materiale (positivo = bianco avanti). */
export function materialOf(state: ChessState): { capturedBy: Record<Color, string[]>; diff: number } {
  const pos = parseFen(state.fen);
  const count = { w: { P: 0, N: 0, B: 0, R: 0, Q: 0 } as Record<string, number>, b: { P: 0, N: 0, B: 0, R: 0, Q: 0 } as Record<string, number> };
  let diff = 0;
  for (const p of pos.board) {
    if (!p || typeOf(p) === KING) continue;
    const c = colorOf(p) === WHITE ? 'w' : 'b';
    const letter = pieceChar(p).toUpperCase();
    count[c][letter]++;
    diff += (c === 'w' ? 1 : -1) * VALUES[letter];
  }
  const capturedBy: Record<Color, string[]> = { w: [], b: [] };
  for (const victim of ['b', 'w'] as const) {
    const taker: Color = victim === 'w' ? 'b' : 'w';
    for (const letter of ['Q', 'R', 'B', 'N', 'P']) {
      const missing = Math.max(0, START_COUNT[letter] - count[victim][letter]);
      for (let i = 0; i < missing; i++) capturedBy[taker].push(victim + letter);
    }
  }
  return { capturedBy, diff };
}

/** Frase di fine partita dal punto di vista di `me` (o neutra se me è null). */
export function resultText(result: ChessResult, me: Color | null): string {
  if (!result.winner) return 'Patta';
  if (!me) return result.winner === 'w' ? 'Vince il Bianco' : 'Vince il Nero';
  return result.winner === me ? 'Hai vinto!' : 'Hai perso';
}

export type ChessOutcome = 'won' | 'lost' | 'draw';
export const outcomeOf = (result: ChessResult, me: Color): ChessOutcome =>
  !result.winner ? 'draw' : result.winner === me ? 'won' : 'lost';
