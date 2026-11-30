import { INITIAL_FEN, parseFen, perft, toFen } from '../engine/board';
import {
  boardOf,
  createChessState,
  italianSan,
  materialOf,
  playMove,
  timeoutResult,
  turnOf,
  uiMoves,
  undoMoves,
} from '../engine/game';

const playAll = (uci: string[], start?: string) => uci.reduce((s, m) => playMove(s, m), createChessState(start));

describe('generazione delle mosse (perft)', () => {
  // Valori di riferimento standard (chessprogramming.org/Perft_Results).
  const cases: [string, string, number[]][] = [
    ['iniziale', INITIAL_FEN, [20, 400, 8902, 197281]],
    ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['posizione 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['posizione 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['posizione 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ];
  for (const [name, fen, counts] of cases) {
    it(name, () => {
      const pos = parseFen(fen);
      counts.forEach((n, i) => expect(perft(pos, i + 1)).toBe(n));
      // La posizione torna identica dopo make/unmake.
      expect(toFen(pos).split(' ').slice(0, 3)).toEqual(fen.split(' ').slice(0, 3));
    });
  }
});

describe('partita', () => {
  it('FEN iniziale e prime mosse', () => {
    const s = createChessState();
    expect(s.fen).toBe(INITIAL_FEN);
    expect(uiMoves(s)).toHaveLength(20);
    const s2 = playAll(['e2e4']);
    expect(s2.fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(turnOf(s2)).toBe('b');
    expect(s2.moves[0].san).toBe('e4');
  });

  it('matto del barbiere', () => {
    const s = playAll(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
    expect(s.result).toEqual({ winner: 'w', reason: 'checkmate' });
    expect(s.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
    expect(italianSan('Qxf7#')).toBe('Dxf7#');
    expect(() => playMove(s, 'a7a6')).toThrow('game_over');
  });

  it('rifiuta mosse illegali', () => {
    expect(() => playMove(createChessState(), 'e2e5')).toThrow('illegal_move');
    // Pezzo inchiodato.
    const pinned = createChessState('4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1');
    expect(() => playMove(pinned, 'e2d3')).toThrow('illegal_move');
  });

  it('stallo', () => {
    const s = playAll(['f7g6'], '7k/5Q2/5K2/8/8/8/8/8 w - - 0 1');
    expect(s.result).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('triplice ripetizione', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const s = playAll([...shuffle, ...shuffle]);
    expect(s.result).toEqual({ winner: null, reason: 'repetition' });
  });

  it('materiale insufficiente dopo una presa', () => {
    const s = playAll(['e1e2'], '4k3/8/8/8/8/8/4n3/4K3 w - - 0 1');
    expect(s.result).toEqual({ winner: null, reason: 'material' });
  });

  it('regola delle 50 mosse', () => {
    const s = playAll(['a1a2'], 'k7/8/8/8/8/8/8/R3K3 w - - 99 80');
    expect(s.result).toEqual({ winner: null, reason: 'fifty' });
  });

  it('arrocco, en passant e promozione', () => {
    const castle = playAll(['e1g1'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(castle.moves[0].san).toBe('O-O');
    expect(castle.fen.startsWith('r3k2r/8/8/8/8/8/8/R4RK1 b kq')).toBe(true);

    const ep = playAll(['e2e4', 'a7a6', 'e4e5', 'd7d5']);
    expect(ep.fen.split(' ')[3]).toBe('d6');
    const took = playMove(ep, 'e5d6');
    expect(took.moves.at(-1)!.san).toBe('exd6');
    expect(boardOf(took)[35]).toBeNull(); // d5 vuota

    const promo = playAll(['a7a8q'], '7k/P7/8/8/8/8/8/K7 w - - 0 1');
    expect(promo.moves[0].san).toBe('a8=Q+');
    expect(boardOf(promo)[56]).toBe('wQ');
    const under = playAll(['a7a8n'], '1k6/P7/8/8/8/8/8/K7 w - - 0 1');
    expect(boardOf(under)[56]).toBe('wN');
  });

  it('disambiguazione', () => {
    const s = playAll(['b1d2'], 'k7/8/8/8/8/8/8/KN3N2 w - - 0 1');
    expect(s.moves[0].san).toBe('Nbd2');
  });

  it('annulla mosse e materiale', () => {
    const s = playAll(['e2e4', 'd7d5', 'e4d5']);
    expect(materialOf(s).diff).toBe(1);
    expect(materialOf(s).capturedBy.w).toEqual(['bP']);
    const back = undoMoves(s, 2);
    expect(back.moves.map((m) => m.uci)).toEqual(['e2e4']);
    expect(back.fen).toBe(playAll(['e2e4']).fen);
  });

  it('tempo scaduto', () => {
    const s = createChessState('4k3/8/8/8/8/8/8/4K2Q w - - 0 1');
    expect(timeoutResult(s, 'w')).toEqual({ winner: null, reason: 'timeout' }); // il nero ha solo il re
    expect(timeoutResult(s, 'b')).toEqual({ winner: 'w', reason: 'timeout' });
  });
});
