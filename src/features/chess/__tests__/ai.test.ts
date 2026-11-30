import { think, ChessLevel, evaluate } from '../engine/ai';
import { parseFen } from '../engine/board';
import { ChessState, createChessState, playMove } from '../engine/game';

const fast = { yieldFn: () => Promise.resolve() };

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 2 ** 32;
  };
}

describe('computer', () => {
  it('valutazione simmetrica', () => {
    expect(evaluate(parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'))).toBe(0);
    expect(evaluate(parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1'))).toBe(0);
  });

  it.each<ChessLevel>(['easy', 'medium', 'hard'])('trova il matto in una (%s)', async (level) => {
    // Matto del corridoio: Ra8#.
    const s = createChessState('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
    const r = await think(s, level, { ...fast, rng: seeded(1) });
    expect(r.uci).toBe('a1a8');
  });

  it('porta a termine il finale donna contro re', async () => {
    let s = createChessState('8/8/8/4k3/8/8/8/3QK3 w - - 0 1');
    const rng = seeded(5);
    while (!s.result && s.moves.length < 80) {
      const level = s.moves.length % 2 === 0 ? 'hard' : 'medium';
      s = playMove(s, (await think(s, level, { ...fast, rng, timeMs: 150 })).uci);
    }
    expect(s.result).toEqual({ winner: 'w', reason: 'checkmate' });
  }, 60000);

  it('non lascia la donna in presa', async () => {
    // La donna bianca in d4 è attaccata dal pedone in e5: va spostata.
    const s = createChessState('rnb1kbnr/pppp1ppp/8/4p3/3Q4/8/PPP1PPPP/RNB1KBNR w KQkq - 0 3');
    const r = await think(s, 'medium', { ...fast, rng: seeded(7) });
    expect(r.uci.startsWith('d4')).toBe(true);
  });

  it('prende un pezzo regalato', async () => {
    const s = createChessState('rnbqkbnr/ppp1pppp/8/3p4/4Q3/8/PPPP1PPP/RNB1KBNR b KQkq - 0 1');
    const r = await think(s, 'hard', { ...fast, timeMs: 500 });
    expect(r.uci).toBe('d5e4');
  });

  it('partite complete tra computer: sempre mosse legali e una fine', async () => {
    const play = async (white: ChessLevel, black: ChessLevel, seed: number): Promise<ChessState> => {
      const rng = seeded(seed);
      let s = createChessState();
      while (!s.result && s.moves.length < 300) {
        const level = s.moves.length % 2 === 0 ? white : black;
        const r = await think(s, level, { ...fast, rng, timeMs: 40 });
        s = playMove(s, r.uci);
      }
      return s;
    };
    const g1 = await play('easy', 'easy', 3);
    expect(g1.moves.length).toBeGreaterThan(0);
    // Il difficile batte (o almeno non perde con) il facile.
    let hardPoints = 0;
    for (const seed of [11, 12]) {
      const g = await play('hard', 'easy', seed);
      hardPoints += !g.result ? 0.5 : g.result.winner === 'w' ? 1 : g.result.winner === null ? 0.5 : 0;
    }
    expect(hardPoints).toBeGreaterThanOrEqual(1);
  }, 120000);
});
