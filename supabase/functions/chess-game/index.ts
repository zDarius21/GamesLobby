// @ts-nocheck
// FILE GENERATO da scripts/build-edge.mjs: non modificarlo a mano.


// supabase/functions-src/chess-game.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// src/features/chess/engine/board.ts
var WHITE = 0;
var BLACK = 8;
var PAWN = 1;
var KNIGHT = 2;
var BISHOP = 3;
var ROOK = 4;
var QUEEN = 5;
var KING = 6;
var F_CAPTURE = 1;
var F_EP = 2;
var F_CASTLE = 4;
var F_DOUBLE = 8;
var typeOf = (p) => p & 7;
var colorOf = (p) => p & 8;
var moveFrom = (m) => m & 63;
var moveTo = (m) => m >> 6 & 63;
var movePromo = (m) => m >> 12 & 7;
var moveFlags = (m) => m >> 15;
var encode = (from, to, promo, flags) => from | to << 6 | promo << 12 | flags << 15;
var INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
var fileOf = (sq) => sq & 7;
var rankOf = (sq) => sq >> 3;
var DIRS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1]
];
function targets(offsets) {
  const out = [];
  for (let sq = 0; sq < 64; sq++) {
    const list = [];
    for (const [df, dr] of offsets) {
      const f = fileOf(sq) + df;
      const r = rankOf(sq) + dr;
      if (f >= 0 && f < 8 && r >= 0 && r < 8) list.push(r * 8 + f);
    }
    out.push(list);
  }
  return out;
}
var KNIGHT_MOVES = targets([
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2]
]);
var KING_MOVES = targets(DIRS);
var RAYS = DIRS.map(([df, dr]) => {
  const out = [];
  for (let sq = 0; sq < 64; sq++) {
    const ray = [];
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
var CASTLE_MASK = new Array(64).fill(15);
CASTLE_MASK[0] = 13;
CASTLE_MASK[7] = 14;
CASTLE_MASK[4] = 12;
CASTLE_MASK[56] = 7;
CASTLE_MASK[63] = 11;
CASTLE_MASK[60] = 3;
function mulberry32(seed) {
  let a = seed;
  return () => {
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return t ^ t >>> 14 | 0;
  };
}
var zr = mulberry32(1592594996);
var fill = (n) => Int32Array.from({ length: n }, () => zr());
var Z_PIECE_LO = fill(16 * 64);
var Z_PIECE_HI = fill(16 * 64);
var Z_CASTLE_LO = fill(16);
var Z_CASTLE_HI = fill(16);
var Z_EP_LO = fill(8);
var Z_EP_HI = fill(8);
var Z_SIDE_LO = zr();
var Z_SIDE_HI = zr();
function xorPiece(pos, piece, sq) {
  const i = piece * 64 + sq;
  pos.hashLo ^= Z_PIECE_LO[i];
  pos.hashHi ^= Z_PIECE_HI[i];
}
function computeHash(pos) {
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
var PIECE_CHARS = " pnbrqk";
var squareName = (sq) => "abcdefgh"[fileOf(sq)] + (rankOf(sq) + 1);
function parseSquare(name) {
  if (!/^[a-h][1-8]$/.test(name)) return -1;
  return (name.charCodeAt(1) - 49) * 8 + (name.charCodeAt(0) - 97);
}
function pieceChar(p) {
  const c = PIECE_CHARS[typeOf(p)];
  return colorOf(p) === WHITE ? c.toUpperCase() : c;
}
function parseFen(fen) {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) throw new Error("invalid_fen");
  const board = new Array(64).fill(0);
  const rows = parts[0].split("/");
  if (rows.length !== 8) throw new Error("invalid_fen");
  const kings = [-1, -1];
  for (let i = 0; i < 8; i++) {
    const rank = 7 - i;
    let file = 0;
    for (const ch of rows[i]) {
      if (/[1-8]/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const t = PIECE_CHARS.indexOf(ch.toLowerCase());
      if (t < 1 || file > 7) throw new Error("invalid_fen");
      const piece = t | (ch === ch.toLowerCase() ? BLACK : WHITE);
      const sq = rank * 8 + file;
      board[sq] = piece;
      if (t === KING) kings[colorOf(piece) ? 1 : 0] = sq;
      file++;
    }
    if (file !== 8) throw new Error("invalid_fen");
  }
  if (kings[0] < 0 || kings[1] < 0) throw new Error("invalid_fen");
  let castling = 0;
  if (parts[2].includes("K")) castling |= 1;
  if (parts[2].includes("Q")) castling |= 2;
  if (parts[2].includes("k")) castling |= 4;
  if (parts[2].includes("q")) castling |= 8;
  const pos = {
    board,
    turn: parts[1] === "b" ? BLACK : WHITE,
    castling,
    ep: parts[3] === "-" ? -1 : parseSquare(parts[3]),
    halfmove: Number(parts[4] ?? 0) || 0,
    fullmove: Number(parts[5] ?? 1) || 1,
    kings,
    hashLo: 0,
    hashHi: 0
  };
  computeHash(pos);
  return pos;
}
function epRelevant(pos) {
  if (pos.ep < 0) return false;
  const pawn = PAWN | pos.turn;
  const from = pos.turn === WHITE ? pos.ep - 8 : pos.ep + 8;
  const f = fileOf(pos.ep);
  return f > 0 && pos.board[from - 1] === pawn || f < 7 && pos.board[from + 1] === pawn;
}
function toFen(pos) {
  const rows = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = "";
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
  let castle = "";
  if (pos.castling & 1) castle += "K";
  if (pos.castling & 2) castle += "Q";
  if (pos.castling & 4) castle += "k";
  if (pos.castling & 8) castle += "q";
  const ep = epRelevant(pos) ? squareName(pos.ep) : "-";
  return `${rows.join("/")} ${pos.turn === WHITE ? "w" : "b"} ${castle || "-"} ${ep} ${pos.halfmove} ${pos.fullmove}`;
}
function isAttacked(pos, sq, by) {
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
var inCheck = (pos) => isAttacked(pos, pos.kings[pos.turn ? 1 : 0], pos.turn ^ 8);
function addPawnMove(out, from, to, flags, promoRank) {
  if (promoRank) {
    for (let p = QUEEN; p >= KNIGHT; p--) out.push(encode(from, to, p, flags));
  } else {
    out.push(encode(from, to, 0, flags));
  }
}
function genMoves(pos, out, tactical = false) {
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
        if (df < 0 && f === 0 || df > 0 && f === 7) continue;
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
function genCastles(pos, out) {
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
function setCastling(pos, c) {
  pos.hashLo ^= Z_CASTLE_LO[pos.castling] ^ Z_CASTLE_LO[c];
  pos.hashHi ^= Z_CASTLE_HI[pos.castling] ^ Z_CASTLE_HI[c];
  pos.castling = c;
}
function setEp(pos, ep) {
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
function moveRook(pos, from, to) {
  const rook = pos.board[from];
  xorPiece(pos, rook, from);
  xorPiece(pos, rook, to);
  pos.board[to] = rook;
  pos.board[from] = 0;
}
function makeMove(pos, m) {
  const b = pos.board;
  const from = moveFrom(m);
  const to = moveTo(m);
  const promo = movePromo(m);
  const flags = moveFlags(m);
  const piece = b[from];
  const us = pos.turn;
  const capSq = flags & F_EP ? us === WHITE ? to - 8 : to + 8 : to;
  const captured = flags & F_CAPTURE ? b[capSq] : 0;
  const undo = {
    move: m,
    captured,
    castling: pos.castling,
    ep: pos.ep,
    halfmove: pos.halfmove,
    hashLo: pos.hashLo,
    hashHi: pos.hashHi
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
  setEp(pos, flags & F_DOUBLE ? from + to >> 1 : -1);
  pos.halfmove = typeOf(piece) === PAWN || captured ? 0 : pos.halfmove + 1;
  if (us === BLACK) pos.fullmove++;
  pos.turn ^= 8;
  pos.hashLo ^= Z_SIDE_LO;
  pos.hashHi ^= Z_SIDE_HI;
  return undo;
}
function unmakeMove(pos, u) {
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
  if (u.captured) b[flags & F_EP ? us === WHITE ? to - 8 : to + 8 : to] = u.captured;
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
var leftKingInCheck = (pos) => isAttacked(pos, pos.kings[pos.turn ? 0 : 1], pos.turn);
function legalMoves(pos) {
  const out = [];
  for (const m of genMoves(pos, [])) {
    const u = makeMove(pos, m);
    if (!leftKingInCheck(pos)) out.push(m);
    unmakeMove(pos, u);
  }
  return out;
}
function uciOf(m) {
  const promo = movePromo(m);
  return squareName(moveFrom(m)) + squareName(moveTo(m)) + (promo ? " pnbrq"[promo] : "");
}
function insufficientMaterial(pos) {
  const minors = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p) continue;
    const t = typeOf(p);
    if (t === KING) continue;
    if (t === PAWN || t === ROOK || t === QUEEN) return false;
    minors.push({ type: t, sq });
  }
  if (minors.length <= 1) return true;
  if (minors.every((m) => m.type === BISHOP)) {
    const shade = (sq) => fileOf(sq) + rankOf(sq) & 1;
    return minors.every((m) => shade(m.sq) === shade(minors[0].sq));
  }
  return false;
}
function canMate(pos, color) {
  let knights = 0;
  let bishops = 0;
  for (const p of pos.board) {
    if (!p || colorOf(p) !== color) continue;
    const t = typeOf(p);
    if (t === PAWN || t === ROOK || t === QUEEN) return true;
    if (t === KNIGHT) knights++;
    if (t === BISHOP) bishops++;
  }
  return bishops >= 2 || bishops >= 1 && knights >= 1 || knights >= 2;
}

// src/features/chess/engine/game.ts
var positionKey = (fen) => fen.split(" ").slice(0, 4).join(" ");
var other = (c) => c === "w" ? "b" : "w";
var turnOf = (s) => s.fen.split(" ")[1] === "b" ? "b" : "w";
function createChessState(start = INITIAL_FEN) {
  const pos = parseFen(start);
  const fen = toFen(pos);
  return { start: fen, fen, moves: [], keys: [positionKey(fen)], check: inCheck(pos), result: null };
}
var SAN_LETTER = ["", "", "N", "B", "R", "Q", "K"];
function sanBase(pos, m, legal) {
  const from = moveFrom(m);
  const to = moveTo(m);
  const flags = moveFlags(m);
  const piece = pos.board[from];
  const t = typeOf(piece);
  if (flags & F_CASTLE) return to > from ? "O-O" : "O-O-O";
  const capture = (flags & 1) !== 0;
  const dest = squareName(to);
  if (t === PAWN) {
    const promo = movePromo(m);
    return (capture ? squareName(from)[0] + "x" : "") + dest + (promo ? "=" + SAN_LETTER[promo] : "");
  }
  const rivals = legal.filter((o) => o !== m && moveTo(o) === to && pos.board[moveFrom(o)] === piece).map(moveFrom);
  let dis = "";
  if (rivals.length) {
    const name = squareName(from);
    const sameFile = rivals.some((r) => (r & 7) === (from & 7));
    const sameRank = rivals.some((r) => r >> 3 === from >> 3);
    if (!sameFile) dis = name[0];
    else if (!sameRank) dis = name[1];
    else dis = name;
  }
  return SAN_LETTER[t] + dis + (capture ? "x" : "") + dest;
}
function playMove(state, uci) {
  if (state.result) throw new Error("game_over");
  const pos = parseFen(state.fen);
  const legal = legalMoves(pos);
  const m = legal.find((x) => uciOf(x) === uci.toLowerCase());
  if (m === void 0) throw new Error("illegal_move");
  let san = sanBase(pos, m, legal);
  const mover = pos.turn === WHITE ? "w" : "b";
  makeMove(pos, m);
  const fen = toFen(pos);
  const key = positionKey(fen);
  const keys = [...state.keys, key];
  const check = inCheck(pos);
  const replies = legalMoves(pos).length;
  let result = null;
  if (replies === 0) result = check ? { winner: mover, reason: "checkmate" } : { winner: null, reason: "stalemate" };
  else if (insufficientMaterial(pos)) result = { winner: null, reason: "material" };
  else if (keys.filter((k) => k === key).length >= 3) result = { winner: null, reason: "repetition" };
  else if (pos.halfmove >= 100) result = { winner: null, reason: "fifty" };
  if (check) san += replies === 0 ? "#" : "+";
  return { ...state, fen, keys, check, result, moves: [...state.moves, { uci: uciOf(m), san }] };
}
function endGame(state, result) {
  if (state.result) return state;
  return { ...state, result };
}
function timeoutResult(state, loser) {
  const pos = parseFen(state.fen);
  const winner = other(loser);
  return canMate(pos, winner === "w" ? WHITE : BLACK) ? { winner, reason: "timeout" } : { winner: null, reason: "timeout" };
}

// supabase/functions-src/chess-game.ts
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var randomCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: auth } }
    });
    const {
      data: { user }
    } = await userClient.auth.getUser();
    if (!user) return json({ error: "not_authenticated" }, 401);
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    const body = await req.json();
    const op = body.op;
    const { data } = await db.from("chess_games").select("*").eq("id", body.game_id).single();
    const g = data;
    if (!g) return json({ error: "room_not_found" }, 404);
    const me = g.white_id === user.id ? "w" : g.black_id === user.id ? "b" : null;
    if (!me) return json({ error: "not_member" }, 403);
    const now = Date.now();
    if (op === "rematch") {
      if (g.status !== "finished") return json({ error: "room_not_playing" }, 409);
      if (g.rematch_id) return json({ ok: true, rematch_id: g.rematch_id });
      if (g.rematch_offer !== other(me)) {
        await db.from("chess_games").update({ rematch_offer: me, version: g.version + 1, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", g.id);
        return json({ ok: true, offered: true });
      }
      let created = null;
      for (let i = 0; i < 5 && !created; i++) {
        const { data: row } = await db.from("chess_games").insert({
          code: randomCode(),
          host_id: g.host_id,
          guest_id: g.guest_id,
          white_id: g.black_id,
          black_id: g.white_id,
          host_color: g.host_id === g.black_id ? "w" : "b",
          base_ms: g.base_ms,
          inc_ms: g.inc_ms,
          rated: g.rated,
          status: "playing",
          state: createChessState(),
          white_ms: g.base_ms || null,
          black_ms: g.base_ms || null,
          started_at: (/* @__PURE__ */ new Date()).toISOString(),
          turn_started_at: (/* @__PURE__ */ new Date()).toISOString()
        }).select("id").single();
        created = row;
      }
      if (!created) return json({ error: "conflict" }, 409);
      await db.from("chess_games").update({ rematch_id: created.id, version: g.version + 1, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", g.id);
      return json({ ok: true, rematch_id: created.id });
    }
    if (g.status !== "playing") return json({ error: "room_not_playing" }, 409);
    let state = g.state;
    const turn = turnOf(state);
    const clocked = g.base_ms > 0;
    const running = clocked && state.moves.length >= 2 && !!g.turn_started_at;
    const elapsed = running ? now - Date.parse(g.turn_started_at) : 0;
    let whiteMs = g.white_ms;
    let blackMs = g.black_ms;
    const moverLeft = clocked ? (turn === "w" ? whiteMs : blackMs) - elapsed : Infinity;
    let drawOffer = g.draw_offer;
    let turnStartedAt = g.turn_started_at;
    let status = g.status;
    switch (op) {
      case "move": {
        if (turn !== me) return json({ error: "not_your_turn" }, 409);
        if (moverLeft <= 0) {
          state = endGame(state, timeoutResult(state, turn));
          if (turn === "w") whiteMs = 0;
          else blackMs = 0;
          break;
        }
        try {
          state = playMove(state, String(body.uci ?? ""));
        } catch (e) {
          return json({ error: e.message }, 400);
        }
        if (clocked) {
          const left = running ? moverLeft + g.inc_ms : turn === "w" ? whiteMs : blackMs;
          if (turn === "w") whiteMs = left;
          else blackMs = left;
        }
        turnStartedAt = new Date(now).toISOString();
        if (drawOffer && drawOffer !== me) drawOffer = null;
        break;
      }
      case "resign":
        state = endGame(state, { winner: other(me), reason: "resign" });
        break;
      case "offer_draw":
        if (drawOffer === other(me)) state = endGame(state, { winner: null, reason: "agreement" });
        else drawOffer = me;
        break;
      case "accept_draw":
        if (drawOffer !== other(me)) return json({ error: "no_draw_offer" }, 409);
        state = endGame(state, { winner: null, reason: "agreement" });
        break;
      case "decline_draw":
        if (drawOffer === other(me)) drawOffer = null;
        break;
      case "claim_timeout": {
        if (!clocked) return json({ error: "no_clock" }, 400);
        if (moverLeft > 0) return json({ ok: true, remaining: moverLeft });
        state = endGame(state, timeoutResult(state, turn));
        if (turn === "w") whiteMs = 0;
        else blackMs = 0;
        break;
      }
      case "abort":
        if (state.moves.length >= 2) return json({ error: "too_late" }, 409);
        status = "cancelled";
        break;
      default:
        return json({ error: "unknown_op" }, 400);
    }
    if (state.result) {
      status = "finished";
      drawOffer = null;
      if (running && op !== "move" && op !== "claim_timeout") {
        if (turn === "w") whiteMs = Math.max(0, moverLeft);
        else blackMs = Math.max(0, moverLeft);
      }
    }
    const finished = status === "finished" || status === "cancelled";
    const { data: saved } = await db.from("chess_games").update({
      state,
      status,
      version: g.version + 1,
      white_ms: whiteMs,
      black_ms: blackMs,
      turn_started_at: turnStartedAt,
      draw_offer: drawOffer,
      winner: state.result?.winner ?? null,
      reason: state.result?.reason ?? (status === "cancelled" ? "aborted" : null),
      finished_at: finished ? new Date(now).toISOString() : null,
      updated_at: new Date(now).toISOString()
    }).eq("id", g.id).eq("version", g.version).select("version");
    if (!saved || saved.length === 0) return json({ error: "conflict" }, 409);
    if (status === "finished") await db.rpc("apply_chess_result", { p_game: g.id });
    return json({ ok: true, version: g.version + 1, server_now: now });
  } catch (e) {
    return json({ error: e.message ?? String(e) }, 500);
  }
});
