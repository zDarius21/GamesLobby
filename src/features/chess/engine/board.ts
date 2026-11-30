/**
 * Scacchi: rappresentazione della posizione, generazione delle mosse, FEN e hash Zobrist.
 * TypeScript puro e senza dipendenze: lo usano l'app (contro il computer) e la Edge Function "chess-game".
 *
 * Case: 0 = a1, 7 = h1, 56 = a8, 63 = h8 (traversa = sq >> 3, colonna = sq & 7).
 * Pezzi: 0 vuota; tipo 1..6 (pedone, cavallo, alfiere, torre, donna, re) + 8 se nero.
 * Mosse (interi): da | a << 6 | promozione << 12 | flag << 15.
 */

export const WHITE = 0;
export const BLACK = 8;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const F_CAPTURE = 1;
export const F_EP = 2;
export const F_CASTLE = 4;
export const F_DOUBLE = 8;

export const typeOf = (p: number) => p & 7;
export const colorOf = (p: number) => p & 8;

export const moveFrom = (m: number) => m & 63;
export const moveTo = (m: number) => (m >> 6) & 63;
export const movePromo = (m: number) => (m >> 12) & 7;
export const moveFlags = (m: number) => m >> 15;
const encode = (from: number, to: number, promo: number, flags: number) => from | (to << 6) | (promo << 12) | (flags << 15);

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface Position {
  board: number[];
  /** WHITE (0) o BLACK (8). */
  turn: number;
  /** 1 = O-O bianco, 2 = O-O-O bianco, 4 = O-O nero, 8 = O-O-O nero. */
  castling: number;
  /** Casa di presa en passant, -1 se assente. */
  ep: number;
  halfmove: number;
  fullmove: number;
  /** Case dei re: [bianco, nero]. */
  kings: [number, number];
  hashLo: number;
  hashHi: number;
}

export interface Undo {
  move: number;
  captured: number;
  castling: number;
  ep: number;
  halfmove: number;
  hashLo: number;
  hashHi: number;
}

// ---------- Tabelle precalcolate ----------

const fileOf = (sq: number) => sq & 7;
const rankOf = (sq: number) => sq >> 3;

/** Direzioni: 0-3 torre (N, S, E, O), 4-7 alfiere (NE, NO, SE, SO). */
const DIRS: [number, number][] = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

function targets(offsets: [number, number][]): number[][] {
  const out: number[][] = [];
  for (let sq = 0; sq < 64; sq++) {
    const list: number[] = [];
    for (const [df, dr] of offsets) {
      const f = fileOf(sq) + df;
      const r = rankOf(sq) + dr;
      if (f >= 0 && f < 8 && r >= 0 && r < 8) list.push(r * 8 + f);
    }
    out.push(list);
  }
  return out;
}

export const KNIGHT_MOVES = targets([
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
]);
export const KING_MOVES = targets(DIRS);

/** RAYS[direzione][casa] = case raggiunte in quella direzione, dalla più vicina. */
export const RAYS: number[][][] = DIRS.map(([df, dr]) => {
  const out: number[][] = [];
  for (let sq = 0; sq < 64; sq++) {
    const ray: number[] = [];
    let f = fileOf(sq) + df;
    let r = rankOf(sq) + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      ray.push(r * 8 + f);
      f += df;
      r += dr;
    }
    out.push(ray);
  }
  return out;
});

/** Diritti di arrocco che restano dopo che un pezzo parte da (o arriva su) una casa. */
const CASTLE_MASK = new Array<number>(64).fill(15);
CASTLE_MASK[0] = 13;
CASTLE_MASK[7] = 14;
CASTLE_MASK[4] = 12;
CASTLE_MASK[56] = 7;
CASTLE_MASK[63] = 11;
CASTLE_MASK[60] = 3;

// ---------- Zobrist ----------

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0;
  };
}
const zr = mulberry32(0x5eed1234);
const fill = (n: number) => Int32Array.from({ length: n }, () => zr());
const Z_PIECE_LO = fill(16 * 64);
const Z_PIECE_HI = fill(16 * 64);
const Z_CASTLE_LO = fill(16);
const Z_CASTLE_HI = fill(16);
const Z_EP_LO = fill(8);
const Z_EP_HI = fill(8);
const Z_SIDE_LO = zr();
const Z_SIDE_HI = zr();

function xorPiece(pos: Position, piece: number, sq: number) {
  const i = piece * 64 + sq;
  pos.hashLo ^= Z_PIECE_LO[i];
  pos.hashHi ^= Z_PIECE_HI[i];
}

function computeHash(pos: Position) {
  pos.hashLo = 0;
  pos.hashHi = 0;
  for (let sq = 0; sq < 64; sq++) if (pos.board[sq]) xorPiece(pos, pos.board[sq], sq);
  pos.hashLo ^= Z_CASTLE_LO[pos.castling];
  pos.hashHi ^= Z_CASTLE_HI[pos.castling];
  if (pos.ep >= 0) {
    pos.hashLo ^= Z_EP_LO[fileOf(pos.ep)];
    pos.hashHi ^= Z_EP_HI[fileOf(pos.ep)];
  }
  if (pos.turn === BLACK) {
    pos.hashLo ^= Z_SIDE_LO;
    pos.hashHi ^= Z_SIDE_HI;
  }
}

// ---------- FEN ----------

const PIECE_CHARS = ' pnbrqk';

export const squareName = (sq: number) => 'abcdefgh'[fileOf(sq)] + (rankOf(sq) + 1);

export function parseSquare(name: string): number {
  if (!/^[a-h][1-8]$/.test(name)) return -1;
  return (name.charCodeAt(1) - 49) * 8 + (name.charCodeAt(0) - 97);
}

export function pieceChar(p: number): string {
  const c = PIECE_CHARS[typeOf(p)];
  return colorOf(p) === WHITE ? c.toUpperCase() : c;
}

export function parseFen(fen: string): Position {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) throw new Error('invalid_fen');
  const board = new Array<number>(64).fill(0);
  const rows = parts[0].split('/');
  if (rows.length !== 8) throw new Error('invalid_fen');
  const kings: [number, number] = [-1, -1];
  for (let i = 0; i < 8; i++) {
    const rank = 7 - i;
    let file = 0;
    for (const ch of rows[i]) {
      if (/[1-8]/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const t = PIECE_CHARS.indexOf(ch.toLowerCase());
      if (t < 1 || file > 7) throw new Error('invalid_fen');
      const piece = t | (ch === ch.toLowerCase() ? BLACK : WHITE);
      const sq = rank * 8 + file;
      board[sq] = piece;
      if (t === KING) kings[colorOf(piece) ? 1 : 0] = sq;
      file++;
    }
    if (file !== 8) throw new Error('invalid_fen');
  }
  if (kings[0] < 0 || kings[1] < 0) throw new Error('invalid_fen');
  let castling = 0;
  if (parts[2].includes('K')) castling |= 1;
  if (parts[2].includes('Q')) castling |= 2;
  if (parts[2].includes('k')) castling |= 4;
  if (parts[2].includes('q')) castling |= 8;
  const pos: Position = {
    board,
    turn: parts[1] === 'b' ? BLACK : WHITE,
    castling,
    ep: parts[3] === '-' ? -1 : parseSquare(parts[3]),
    halfmove: Number(parts[4] ?? 0) || 0,
    fullmove: Number(parts[5] ?? 1) || 1,
    kings,
    hashLo: 0,
    hashHi: 0,
  };
  computeHash(pos);
  return pos;
}

/** La presa en passant è possibile (c'è un pedone avversario accanto)? Solo allora la si scrive nel FEN. */
function epRelevant(pos: Position): boolean {
  if (pos.ep < 0) return false;
  const pawn = PAWN | pos.turn;
  const from = pos.turn === WHITE ? pos.ep - 8 : pos.ep + 8;
  const f = fileOf(pos.ep);
  return (f > 0 && pos.board[from - 1] === pawn) || (f < 7 && pos.board[from + 1] === pawn);
}

export function toFen(pos: Position): string {
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const p = pos.board[rank * 8 + file];
      if (!p) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      row += pieceChar(p);
    }
    if (empty) row += empty;
    rows.push(row);
  }
  let castle = '';
  if (pos.castling & 1) castle += 'K';
  if (pos.castling & 2) castle += 'Q';
  if (pos.castling & 4) castle += 'k';
  if (pos.castling & 8) castle += 'q';
  const ep = epRelevant(pos) ? squareName(pos.ep) : '-';
  return `${rows.join('/')} ${pos.turn === WHITE ? 'w' : 'b'} ${castle || '-'} ${ep} ${pos.halfmove} ${pos.fullmove}`;
}

// ---------- Attacchi ----------

/** La casa `sq` è attaccata da un pezzo del colore `by`? */
export function isAttacked(pos: Position, sq: number, by: number): boolean {
  const b = pos.board;
  const f = fileOf(sq);
  const r = rankOf(sq);
  const pawn = PAWN | by;
  if (by === WHITE) {
    if (r > 0) {
      if (f > 0 && b[sq - 9] === pawn) return true;
      if (f < 7 && b[sq - 7] === pawn) return true;
    }
  } else if (r < 7) {
    if (f > 0 && b[sq + 7] === pawn) return true;
    if (f < 7 && b[sq + 9] === pawn) return true;
  }
  const knight = KNIGHT | by;
  for (const t of KNIGHT_MOVES[sq]) if (b[t] === knight) return true;
  const king = KING | by;
  for (const t of KING_MOVES[sq]) if (b[t] === king) return true;
  const rook = ROOK | by;
  const bishop = BISHOP | by;
  const queen = QUEEN | by;
  for (let d = 0; d < 8; d++) {
    const ray = RAYS[d][sq];
    const slider = d < 4 ? rook : bishop;
    for (let i = 0; i < ray.length; i++) {
      const p = b[ray[i]];
      if (!p) continue;
      if (p === slider || p === queen) return true;
      break;
    }
  }
  return false;
}

export const inCheck = (pos: Position) => isAttacked(pos, pos.kings[pos.turn ? 1 : 0], pos.turn ^ 8);

// ---------- Generazione delle mosse ----------

function addPawnMove(out: number[], from: number, to: number, flags: number, promoRank: boolean) {
  if (promoRank) {
    for (let p = QUEEN; p >= KNIGHT; p--) out.push(encode(from, to, p, flags));
  } else {
    out.push(encode(from, to, 0, flags));
  }
}

/** Mosse pseudo-legali (il re potrebbe restare sotto scacco). Con `tactical` solo prese e promozioni. */
export function genMoves(pos: Position, out: number[], tactical = false): number[] {
  const b = pos.board;
  const us = pos.turn;
  const them = us ^ 8;
  const up = us === WHITE ? 8 : -8;
  const startRank = us === WHITE ? 1 : 6;
  const lastRank = us === WHITE ? 7 : 0;

  for (let from = 0; from < 64; from++) {
    const p = b[from];
    if (!p || colorOf(p) !== us) continue;
    const t = typeOf(p);

    if (t === PAWN) {
      const f = fileOf(from);
      const one = from + up;
      const promo = rankOf(one) === lastRank;
      if (!b[one] && (!tactical || promo)) {
        addPawnMove(out, from, one, 0, promo);
        if (!tactical && rankOf(from) === startRank && !b[one + up]) out.push(encode(from, one + up, 0, F_DOUBLE));
      }
      for (const df of [-1, 1]) {
        if ((df < 0 && f === 0) || (df > 0 && f === 7)) continue;
        const to = one + df;
        const target = b[to];
        if (target && colorOf(target) === them) addPawnMove(out, from, to, F_CAPTURE, promo);
        else if (to === pos.ep) out.push(encode(from, to, 0, F_CAPTURE | F_EP));
      }
      continue;
    }

    if (t === KNIGHT || t === KING) {
      const list = t === KNIGHT ? KNIGHT_MOVES[from] : KING_MOVES[from];
      for (const to of list) {
        const target = b[to];
        if (!target) {
          if (!tactical) out.push(encode(from, to, 0, 0));
        } else if (colorOf(target) === them) out.push(encode(from, to, 0, F_CAPTURE));
      }
      if (t === KING && !tactical) genCastles(pos, out);
      continue;
    }

    const d0 = t === BISHOP ? 4 : 0;
    const d1 = t === ROOK ? 4 : 8;
    for (let d = d0; d < d1; d++) {
      const ray = RAYS[d][from];
      for (let i = 0; i < ray.length; i++) {
        const to = ray[i];
        const target = b[to];
        if (!target) {
          if (!tactical) out.push(encode(from, to, 0, 0));
          continue;
        }
        if (colorOf(target) === them) out.push(encode(from, to, 0, F_CAPTURE));
        break;
      }
    }
  }
  return out;
}

function genCastles(pos: Position, out: number[]) {
  const b = pos.board;
  const them = pos.turn ^ 8;
  if (pos.turn === WHITE) {
    if (pos.kings[0] !== 4) return;
    if (pos.castling & 1 && !b[5] && !b[6] && b[7] === ROOK && !isAttacked(pos, 4, them) && !isAttacked(pos, 5, them) && !isAttacked(pos, 6, them))
      out.push(encode(4, 6, 0, F_CASTLE));
    if (pos.castling & 2 && !b[3] && !b[2] && !b[1] && b[0] === ROOK && !isAttacked(pos, 4, them) && !isAttacked(pos, 3, them) && !isAttacked(pos, 2, them))
      out.push(encode(4, 2, 0, F_CASTLE));
  } else {
    if (pos.kings[1] !== 60) return;
    const rook = ROOK | BLACK;
    if (pos.castling & 4 && !b[61] && !b[62] && b[63] === rook && !isAttacked(pos, 60, them) && !isAttacked(pos, 61, them) && !isAttacked(pos, 62, them))
      out.push(encode(60, 62, 0, F_CASTLE));
    if (pos.castling & 8 && !b[59] && !b[58] && !b[57] && b[56] === rook && !isAttacked(pos, 60, them) && !isAttacked(pos, 59, them) && !isAttacked(pos, 58, them))
      out.push(encode(60, 58, 0, F_CASTLE));
  }
}

// ---------- Esecuzione ----------

function setCastling(pos: Position, c: number) {
  pos.hashLo ^= Z_CASTLE_LO[pos.castling] ^ Z_CASTLE_LO[c];
  pos.hashHi ^= Z_CASTLE_HI[pos.castling] ^ Z_CASTLE_HI[c];
  pos.castling = c;
}

function setEp(pos: Position, ep: number) {
  if (pos.ep >= 0) {
    pos.hashLo ^= Z_EP_LO[fileOf(pos.ep)];
    pos.hashHi ^= Z_EP_HI[fileOf(pos.ep)];
  }
  pos.ep = ep;
  if (ep >= 0) {
    pos.hashLo ^= Z_EP_LO[fileOf(ep)];
    pos.hashHi ^= Z_EP_HI[fileOf(ep)];
  }
}

function moveRook(pos: Position, from: number, to: number) {
  const rook = pos.board[from];
  xorPiece(pos, rook, from);
  xorPiece(pos, rook, to);
  pos.board[to] = rook;
  pos.board[from] = 0;
}

export function makeMove(pos: Position, m: number): Undo {
  const b = pos.board;
  const from = moveFrom(m);
  const to = moveTo(m);
  const promo = movePromo(m);
  const flags = moveFlags(m);
  const piece = b[from];
  const us = pos.turn;
  const capSq = flags & F_EP ? (us === WHITE ? to - 8 : to + 8) : to;
  const captured = flags & F_CAPTURE ? b[capSq] : 0;
  const undo: Undo = {
    move: m,
    captured,
    castling: pos.castling,
    ep: pos.ep,
    halfmove: pos.halfmove,
    hashLo: pos.hashLo,
    hashHi: pos.hashHi,
  };

  xorPiece(pos, piece, from);
  b[from] = 0;
  if (captured) {
    xorPiece(pos, captured, capSq);
    b[capSq] = 0;
  }
  const placed = promo ? promo | us : piece;
  b[to] = placed;
  xorPiece(pos, placed, to);

  if (flags & F_CASTLE) {
    if (to === 6) moveRook(pos, 7, 5);
    else if (to === 2) moveRook(pos, 0, 3);
    else if (to === 62) moveRook(pos, 63, 61);
    else moveRook(pos, 56, 59);
  }
  if (typeOf(piece) === KING) pos.kings[us ? 1 : 0] = to;

  setCastling(pos, pos.castling & CASTLE_MASK[from] & CASTLE_MASK[to]);
  setEp(pos, flags & F_DOUBLE ? (from + to) >> 1 : -1);
  pos.halfmove = typeOf(piece) === PAWN || captured ? 0 : pos.halfmove + 1;
  if (us === BLACK) pos.fullmove++;
  pos.turn ^= 8;
  pos.hashLo ^= Z_SIDE_LO;
  pos.hashHi ^= Z_SIDE_HI;
  return undo;
}

export function unmakeMove(pos: Position, u: Undo) {
  const b = pos.board;
  const m = u.move;
  const from = moveFrom(m);
  const to = moveTo(m);
  const flags = moveFlags(m);
  pos.turn ^= 8;
  const us = pos.turn;
  const moved = movePromo(m) ? PAWN | us : b[to];
  b[from] = moved;
  b[to] = 0;
  if (u.captured) b[flags & F_EP ? (us === WHITE ? to - 8 : to + 8) : to] = u.captured;
  if (flags & F_CASTLE) {
    const [rf, rt] = to === 6 ? [7, 5] : to === 2 ? [0, 3] : to === 62 ? [63, 61] : [56, 59];
    b[rf] = b[rt];
    b[rt] = 0;
  }
  if (typeOf(moved) === KING) pos.kings[us ? 1 : 0] = from;
  if (us === BLACK) pos.fullmove--;
  pos.castling = u.castling;
  pos.ep = u.ep;
  pos.halfmove = u.halfmove;
  pos.hashLo = u.hashLo;
  pos.hashHi = u.hashHi;
}

/** "Mossa nulla" (passa il turno), usata dalla ricerca del computer. */
export function makeNull(pos: Position): Undo {
  const undo: Undo = { move: 0, captured: 0, castling: pos.castling, ep: pos.ep, halfmove: pos.halfmove, hashLo: pos.hashLo, hashHi: pos.hashHi };
  setEp(pos, -1);
  pos.turn ^= 8;
  pos.hashLo ^= Z_SIDE_LO;
  pos.hashHi ^= Z_SIDE_HI;
  return undo;
}

export function unmakeNull(pos: Position, u: Undo) {
  pos.turn ^= 8;
  pos.ep = u.ep;
  pos.hashLo = u.hashLo;
  pos.hashHi = u.hashHi;
}

/** La mossa appena eseguita ha lasciato il proprio re sotto scacco? */
export const leftKingInCheck = (pos: Position) => isAttacked(pos, pos.kings[pos.turn ? 0 : 1], pos.turn);

export function legalMoves(pos: Position): number[] {
  const out: number[] = [];
  for (const m of genMoves(pos, [])) {
    const u = makeMove(pos, m);
    if (!leftKingInCheck(pos)) out.push(m);
    unmakeMove(pos, u);
  }
  return out;
}

export function uciOf(m: number): string {
  const promo = movePromo(m);
  return squareName(moveFrom(m)) + squareName(moveTo(m)) + (promo ? ' pnbrq'[promo] : '');
}

/** Conta le posizioni raggiungibili (per verificare la generazione delle mosse). */
export function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of genMoves(pos, [])) {
    const u = makeMove(pos, m);
    if (!leftKingInCheck(pos)) n += depth === 1 ? 1 : perft(pos, depth - 1);
    unmakeMove(pos, u);
  }
  return n;
}

/** Nessuno dei due può dare matto (re soli, re e un pezzo minore, alfieri dello stesso colore). */
export function insufficientMaterial(pos: Position): boolean {
  const minors: { type: number; sq: number }[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p) continue;
    const t = typeOf(p);
    if (t === KING) continue;
    if (t === PAWN || t === ROOK || t === QUEEN) return false;
    minors.push({ type: t, sq });
  }
  if (minors.length <= 1) return true;
  // Solo alfieri, tutti su case dello stesso colore.
  if (minors.every((m) => m.type === BISHOP)) {
    const shade = (sq: number) => (fileOf(sq) + rankOf(sq)) & 1;
    return minors.every((m) => shade(m.sq) === shade(minors[0].sq));
  }
  return false;
}

/** Il colore `color` (WHITE/BLACK) ha ancora materiale per dare matto? (per il tempo scaduto) */
export function canMate(pos: Position, color: number): boolean {
  let knights = 0;
  let bishops = 0;
  for (const p of pos.board) {
    if (!p || colorOf(p) !== color) continue;
    const t = typeOf(p);
    if (t === PAWN || t === ROOK || t === QUEEN) return true;
    if (t === KNIGHT) knights++;
    if (t === BISHOP) bishops++;
  }
  return bishops >= 2 || (bishops >= 1 && knights >= 1) || knights >= 2;
}
