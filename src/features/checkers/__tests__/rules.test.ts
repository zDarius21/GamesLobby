import { think } from '../engine/ai';
import {
  Board,
  CheckersState,
  createCheckersState,
  destOf,
  initialBoard,
  isDark,
  legalMoves,
  legalMovesOf,
  moveId,
  Piece,
  playMove,
  Side,
  squareNumber,
  undoMoves,
} from '../engine/rules';

/** Casa in notazione algebrica (a1 in basso a sinistra, lato Bianco). */
const sq = (name: string) => (Number(name[1]) - 1) * 8 + (name.charCodeAt(0) - 97);

function boardWith(pieces: Record<string, Piece>): Board {
  const b: Board = Array(64).fill(null);
  for (const [name, p] of Object.entries(pieces)) {
    if (!isDark(sq(name))) throw new Error(`${name} non è una casa scura`);
    b[sq(name)] = p;
  }
  return b;
}

function stateWith(pieces: Record<string, Piece>, turn: Side = 'w'): CheckersState {
  return { board: boardWith(pieces), turn, moves: [], quiet: 0, seen: {}, result: null };
}

const fast = { yieldFn: () => Promise.resolve(), rng: () => 0.5 };

describe('damiera', () => {
  it('ha la casa scura in basso a destra per tutti e due', () => {
    expect(isDark(sq('h1'))).toBe(true);
    expect(isDark(sq('a8'))).toBe(true);
    expect(isDark(sq('a1'))).toBe(false);
  });

  it('numera le case come la notazione italiana', () => {
    expect(squareNumber(sq('a8'))).toBe(1);
    expect(squareNumber(sq('h1'))).toBe(32);
    // le pedine bianche partono dalle case 21-32, le nere dalle 1-12
    const b = initialBoard();
    const whites = b.map((p, s) => (p === 'w' ? squareNumber(s) : 0)).filter(Boolean);
    expect(Math.min(...whites)).toBe(21);
    expect(whites).toHaveLength(12);
    expect(b.filter((p) => p === 'b')).toHaveLength(12);
  });

  it('il Bianco ha 7 mosse all’inizio', () => {
    const s = createCheckersState();
    expect(s.turn).toBe('w');
    expect(legalMoves(s)).toHaveLength(7);
    expect(playMove(s, moveId(legalMoves(s)[0])).moves[0].notation).toMatch(/^2\d-\d+$/);
  });
});

describe('prese', () => {
  it('mangiare è obbligatorio', () => {
    const moves = legalMovesOf(boardWith({ d3: 'w', b3: 'w', e4: 'b' }), 'w');
    expect(moves).toHaveLength(1);
    expect(moves[0]).toEqual({ from: sq('d3'), path: [sq('f5')], captured: [sq('e4')] });
  });

  it('la pedina non mangia la dama', () => {
    const moves = legalMovesOf(boardWith({ d3: 'w', e4: 'B' }), 'w');
    expect(moves.every((m) => m.captured.length === 0)).toBe(true);
  });

  it('la pedina non mangia all’indietro, la dama sì', () => {
    expect(legalMovesOf(boardWith({ d5: 'w', e4: 'b' }), 'w').every((m) => m.captured.length === 0)).toBe(true);
    expect(legalMovesOf(boardWith({ d5: 'W', e4: 'b' }), 'w')[0].captured).toEqual([sq('e4')]);
  });

  it('si mangiano più pezzi possibile', () => {
    const moves = legalMovesOf(boardWith({ b3: 'w', c4: 'b', e6: 'b', f3: 'w', g4: 'b' }), 'w');
    expect(moves).toHaveLength(1);
    expect(moves[0].captured).toEqual([sq('c4'), sq('e6')]);
    expect(destOf(moves[0])).toBe(sq('f7'));
  });

  it('a parità si mangia con la dama', () => {
    const moves = legalMovesOf(boardWith({ b3: 'w', c4: 'b', f3: 'W', g4: 'b' }), 'w');
    expect(moves.map((m) => m.from)).toEqual([sq('f3')]);
  });

  it('con la dama si mangia la dama piuttosto che la pedina', () => {
    const moves = legalMovesOf(boardWith({ d3: 'W', c4: 'b', e4: 'B' }), 'w');
    expect(moves).toHaveLength(1);
    expect(moves[0].captured).toEqual([sq('e4')]);
  });

  it('a parità si mangia prima la dama', () => {
    // tutte e due le strade mangiano gli stessi quattro pezzi (due dame): vince quella che parte dalla dama
    const moves = legalMovesOf(boardWith({ d3: 'W', c4: 'b', c6: 'B', e4: 'B', e6: 'b' }), 'w');
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) {
      expect(m.captured).toHaveLength(4);
      expect(m.captured[0]).toBe(sq('e4'));
    }
  });

  it('la pedina che diventa dama si ferma', () => {
    const s = stateWith({ c6: 'w', d7: 'b', f7: 'b', a8: 'b' });
    const moves = legalMoves(s);
    expect(moves).toHaveLength(1);
    expect(moves[0].captured).toEqual([sq('d7')]);
    const next = playMove(s, moveId(moves[0]));
    expect(next.board[sq('e8')]).toBe('W');
    expect(next.moves[0].promoted).toBe(true);
  });

  it('un pezzo non si mangia due volte e i pezzi mangiati spariscono alla fine', () => {
    const s = stateWith({ b3: 'w', c4: 'b', e6: 'b', g8: 'b' });
    const next = playMove(s, moveId(legalMoves(s)[0]));
    expect(next.board[sq('c4')]).toBeNull();
    expect(next.board[sq('e6')]).toBeNull();
    expect(next.moves[0].notation).toBe(`${squareNumber(sq('b3'))}x${squareNumber(sq('d5'))}x${squareNumber(sq('f7'))}`);
  });
});

describe('fine partita', () => {
  it('perde chi resta senza pezzi', () => {
    const s = stateWith({ d3: 'w', e4: 'b' });
    const next = playMove(s, moveId(legalMoves(s)[0]));
    expect(next.result).toEqual({ winner: 'w', reason: 'no_moves' });
  });

  it('perde chi non può muovere', () => {
    // la pedina nera in g2 è chiusa da f1 e h1, che non può mangiare perché ha il bordo dietro;
    // f3 e h3 impediscono al Bianco di mangiarla
    const s = stateWith({ f1: 'w', h1: 'w', f3: 'w', h3: 'w', g2: 'b', b1: 'w' });
    const next = playMove(s, moveId(legalMoves(s).find((m) => m.from === sq('b1'))!));
    expect(next.result).toEqual({ winner: 'w', reason: 'no_moves' });
  });

  it('patta per triplice ripetizione', () => {
    let s = stateWith({ a2: 'W', h7: 'B' });
    const go = (from: string, to: string) => {
      const m = legalMoves(s).find((x) => x.from === sq(from) && destOf(x) === sq(to))!;
      s = playMove(s, moveId(m));
    };
    for (let i = 0; i < 2; i++) {
      go('a2', 'b3');
      go('h7', 'g6');
      go('b3', 'a2');
      go('g6', 'h7');
    }
    // la posizione dopo a2-b3 si presenta per la terza volta
    go('a2', 'b3');
    expect(s.result).toEqual({ winner: null, reason: 'repetition' });
  });

  it('annullare le mosse ricostruisce la partita', () => {
    let s = createCheckersState();
    for (let i = 0; i < 6; i++) s = playMove(s, moveId(legalMoves(s)[0]));
    const back = undoMoves(s, 2);
    expect(back.moves).toHaveLength(4);
    expect(back.turn).toBe('w');
  });
});

describe('computer', () => {
  it.each(['easy', 'medium', 'hard'] as const)('gioca una mossa legale (%s)', async (level) => {
    const s = createCheckersState();
    const r = await think(s, level, { ...fast, timeMs: 150 });
    expect(legalMoves(s).map(moveId)).toContain(r.id);
  });

  it('non lascia una pedina in presa quando può evitarlo', async () => {
    // Nero: se muove f5-e4 la pedina viene mangiata da d3; con f5-g4 no
    const s = stateWith({ d3: 'w', f5: 'b', b1: 'w', h1: 'w', a8: 'b' }, 'b');
    const r = await think(s, 'hard', { ...fast, timeMs: 400 });
    expect(r.id).not.toBe(`${sq('f5')}-${sq('e4')}`);
  });

  it('gioca una partita intera contro sé stesso', async () => {
    let s = createCheckersState();
    while (!s.result && s.moves.length < 300) {
      const r = await think(s, 'easy', { ...fast, timeMs: 20 });
      s = playMove(s, r.id);
    }
    expect(s.moves.length).toBeGreaterThan(10);
  });
});
