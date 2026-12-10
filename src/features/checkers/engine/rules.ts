/**
 * Dama italiana: damiera 8×8, 12 pedine a testa sulle case scure, muove per primo il Bianco.
 *
 * - La pedina va avanti in diagonale di una casa e mangia solo in avanti, e solo pedine (mai una dama).
 * - La dama va di una casa in diagonale, avanti e indietro, e mangia pedine e dame.
 * - Mangiare è obbligatorio, anche più pezzi di fila. Se ci sono più prese possibili si sceglie, nell'ordine:
 *   quella che mangia più pezzi; a parità, quella fatta con la dama; poi quella che mangia più dame;
 *   poi quella che incontra prima una dama.
 * - La pedina che arriva in fondo diventa dama e la mossa finisce lì, anche se potrebbe mangiare ancora.
 * - Perde chi non ha più pezzi o non può muovere. Patta per triplice ripetizione, o dopo 40 mosse
 *   per parte senza prese né mosse di pedina (regola dell'app).
 *
 * Case: `s = riga * 8 + colonna`, riga 0 è quella del Bianco. Si gioca sulle case con riga + colonna
 * dispari: così ognuno ha la casa scura nell'angolo in basso a destra, come vuole il regolamento.
 */

export type Side = 'w' | 'b';
/** Minuscola: pedina; maiuscola: dama. */
export type Piece = 'w' | 'W' | 'b' | 'B';
export type Board = (Piece | null)[];

export interface Move {
  from: number;
  /** Case di arrivo, una per ogni salto (una sola per le mosse semplici). */
  path: number[];
  /** Case dei pezzi mangiati, in ordine. */
  captured: number[];
}

export interface MoveRecord extends Move {
  /** Notazione italiana: "22-19", "22x15x6". */
  notation: string;
  /** Pezzi mangiati (per sapere se erano dame). */
  capturedPieces: Piece[];
  promoted: boolean;
}

export type EndReason = 'no_moves' | 'repetition' | 'forty_moves' | 'resign';

export interface CheckersResult {
  winner: Side | null;
  reason: EndReason;
}

export interface CheckersState {
  board: Board;
  turn: Side;
  moves: MoveRecord[];
  /** Mosse di fila (di tutti e due) senza prese né mosse di pedina. */
  quiet: number;
  /** Posizioni già viste (per la ripetizione). */
  seen: Record<string, number>;
  result: CheckersResult | null;
}

export type CheckersOutcome = 'won' | 'lost' | 'draw';

export const END_REASON_LABELS: Record<EndReason, string> = {
  no_moves: 'Nessuna mossa possibile',
  repetition: 'Triplice ripetizione',
  forty_moves: '40 mosse senza prese',
  resign: 'Abbandono',
};

/** Mosse di fila senza prese né pedine mosse dopo cui la partita è patta (40 per parte). */
export const QUIET_LIMIT = 80;

export const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
export const sideOf = (p: Piece): Side => (p === 'w' || p === 'W' ? 'w' : 'b');
export const isKing = (p: Piece) => p === 'W' || p === 'B';
export const isDark = (s: number) => (((s >> 3) + (s & 7)) & 1) === 1;

/** Numero della casa nella notazione italiana: da 1 (in alto a sinistra, lato Nero) a 32 (in basso a destra). */
export function squareNumber(s: number): number {
  const r = s >> 3;
  const f = s & 7;
  return (7 - r) * 4 + Math.floor(f / 2) + 1;
}

export function initialBoard(): Board {
  const b: Board = Array(64).fill(null);
  for (let s = 0; s < 64; s++) {
    if (!isDark(s)) continue;
    const r = s >> 3;
    if (r <= 2) b[s] = 'w';
    else if (r >= 5) b[s] = 'b';
  }
  return b;
}

const keyOf = (board: Board, turn: Side) => turn + board.map((p) => p ?? '.').join('');

export function createCheckersState(): CheckersState {
  const board = initialBoard();
  return { board, turn: 'w', moves: [], quiet: 0, seen: { [keyOf(board, 'w')]: 1 }, result: null };
}

/** Casa raggiunta da `s` andando di `dr` righe e `df` colonne (null fuori dalla damiera). */
function step(s: number, dr: number, df: number): number | null {
  const r = (s >> 3) + dr;
  const f = (s & 7) + df;
  return r < 0 || r > 7 || f < 0 || f > 7 ? null : r * 8 + f;
}

const ALL_DIRS: [number, number][] = [
  [1, -1],
  [1, 1],
  [-1, -1],
  [-1, 1],
];
const dirsOf = (p: Piece): [number, number][] =>
  isKing(p) ? ALL_DIRS : p === 'w' ? ALL_DIRS.slice(0, 2) : ALL_DIRS.slice(2);
const lastRow = (side: Side) => (side === 'w' ? 7 : 0);

/** Prese complete che può fare il pezzo in `from` (tutte, prima delle regole di precedenza). */
function capturesFrom(board: Board, from: number): Move[] {
  const piece = board[from]!;
  const side = sideOf(piece);
  const out: Move[] = [];
  const walk = (at: number, path: number[], captured: number[]) => {
    let extended = false;
    for (const [dr, df] of dirsOf(piece)) {
      const over = step(at, dr, df);
      const land = over === null ? null : step(over, dr, df);
      if (over === null || land === null) continue;
      const target = board[over];
      if (!target || sideOf(target) === side || captured.includes(over)) continue;
      // la pedina non può mangiare la dama
      if (!isKing(piece) && isKing(target)) continue;
      // si atterra su una casa vuota (quella di partenza è libera: il pezzo l'ha lasciata)
      if (board[land] && land !== from) continue;
      extended = true;
      const nextPath = [...path, land];
      const nextCaptured = [...captured, over];
      // la pedina che arriva in fondo diventa dama e si ferma
      if (!isKing(piece) && land >> 3 === lastRow(side)) out.push({ from, path: nextPath, captured: nextCaptured });
      else walk(land, nextPath, nextCaptured);
    }
    if (!extended && captured.length) out.push({ from, path, captured });
  };
  walk(from, [], []);
  return out;
}

/** Applica le regole di precedenza della dama italiana alle prese possibili. */
function preferred(board: Board, caps: Move[]): Move[] {
  let best = caps;
  const keep = (score: (m: Move) => number) => {
    const top = Math.max(...best.map(score));
    best = best.filter((m) => score(m) === top);
  };
  keep((m) => m.captured.length);
  keep((m) => (isKing(board[m.from]!) ? 1 : 0));
  keep((m) => m.captured.filter((s) => isKing(board[s]!)).length);
  keep((m) => {
    const i = m.captured.findIndex((s) => isKing(board[s]!));
    return i < 0 ? 0 : -i;
  });
  return best;
}

/** Mosse legali di chi tocca, nella posizione data. */
export function legalMovesOf(board: Board, turn: Side): Move[] {
  const caps: Move[] = [];
  const quiet: Move[] = [];
  for (let s = 0; s < 64; s++) {
    const p = board[s];
    if (!p || sideOf(p) !== turn) continue;
    caps.push(...capturesFrom(board, s));
    if (caps.length) continue;
    for (const [dr, df] of dirsOf(p)) {
      const to = step(s, dr, df);
      if (to !== null && !board[to]) quiet.push({ from: s, path: [to], captured: [] });
    }
  }
  return caps.length ? preferred(board, caps) : quiet;
}

export const legalMoves = (state: CheckersState): Move[] => (state.result ? [] : legalMovesOf(state.board, state.turn));

export const destOf = (m: Move) => m.path[m.path.length - 1];
export const moveId = (m: Move) => [m.from, ...m.path].join('-');

export function notationOf(m: Move): string {
  const sep = m.captured.length ? 'x' : '-';
  return [m.from, ...m.path].map(squareNumber).join(sep);
}

/** Posizione dopo la mossa (senza controlli). */
export function applyToBoard(board: Board, m: Move): { board: Board; promoted: boolean } {
  const b = board.slice();
  const piece = b[m.from]!;
  const to = destOf(m);
  b[m.from] = null;
  for (const c of m.captured) b[c] = null;
  const promoted = !isKing(piece) && to >> 3 === lastRow(sideOf(piece));
  b[to] = promoted ? (piece.toUpperCase() as Piece) : piece;
  return { board: b, promoted };
}

/** Gioca una mossa (data come id "da-a-a…"). Lancia un errore se non è legale. */
export function playMove(state: CheckersState, id: string): CheckersState {
  if (state.result) throw new Error('La partita è finita');
  const m = legalMoves(state).find((x) => moveId(x) === id);
  if (!m) throw new Error('Mossa non valida');
  const piece = state.board[m.from]!;
  const { board, promoted } = applyToBoard(state.board, m);
  const record: MoveRecord = {
    ...m,
    notation: notationOf(m),
    capturedPieces: m.captured.map((c) => state.board[c]!),
    promoted,
  };
  const turn = other(state.turn);
  const quiet = m.captured.length || !isKing(piece) ? 0 : state.quiet + 1;
  const key = keyOf(board, turn);
  // dopo una presa o una mossa di pedina le posizioni di prima non possono più tornare
  const seen = quiet === 0 ? { [key]: 1 } : { ...state.seen, [key]: (state.seen[key] ?? 0) + 1 };
  let result: CheckersResult | null = null;
  if (legalMovesOf(board, turn).length === 0) result = { winner: state.turn, reason: 'no_moves' };
  else if (seen[key] >= 3) result = { winner: null, reason: 'repetition' };
  else if (quiet >= QUIET_LIMIT) result = { winner: null, reason: 'forty_moves' };
  return { board, turn, moves: [...state.moves, record], quiet, seen, result };
}

/** Ricostruisce la partita togliendo le ultime `n` mosse. */
export function undoMoves(state: CheckersState, n: number): CheckersState {
  let s = createCheckersState();
  for (const m of state.moves.slice(0, Math.max(0, state.moves.length - n))) s = playMove(s, moveId(m));
  return s;
}

export function endGame(state: CheckersState, result: CheckersResult): CheckersState {
  return { ...state, result };
}

export function outcomeOf(result: CheckersResult, me: Side): CheckersOutcome {
  return result.winner === null ? 'draw' : result.winner === me ? 'won' : 'lost';
}

export function resultText(result: CheckersResult, me: Side): string {
  if (!result.winner) return 'Patta';
  return result.winner === me ? 'Hai vinto!' : 'Hai perso';
}

/** Pezzi rimasti a ciascuno. */
export function countPieces(board: Board): Record<Side, { men: number; kings: number }> {
  const out = { w: { men: 0, kings: 0 }, b: { men: 0, kings: 0 } };
  for (const p of board) {
    if (!p) continue;
    const c = out[sideOf(p)];
    if (isKing(p)) c.kings++;
    else c.men++;
  }
  return out;
}

export const lastMoveOf = (state: CheckersState): MoveRecord | null => state.moves[state.moves.length - 1] ?? null;
