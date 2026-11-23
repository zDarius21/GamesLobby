import { mulberry32 } from '@/features/game/engine/rng';
import { createTrickGame, nextHand, playCard, resolveTrick, TrickState } from '../engine/trick';
import { chooseTrickCard } from '../engine/trickAi';
import { AI_LEVELS } from '../engine/deck';
import { evaluate, createPokerGame, nextPokerHand, pokerAct, PokerState } from '../engine/poker';
import { choosePokerAction } from '../engine/pokerAi';
import { analyzeMeld, createScala40Game, nextScala40Hand, Scala40State } from '../engine/scala40';
import { scala40AiDraw, scala40AiPlay } from '../engine/scala40Ai';
import { applyScopaMove, captureOptions, createScopaGame, findAccusi, isAccuso, nextScopaHand } from '../engine/scopa';
import { chooseScopaMove } from '../engine/scopaAi';

describe("scopa d'accusa", () => {
  it('riconosce gli accusi', () => {
    expect(isAccuso('1D', '1C')).toBe(true);
    expect(isAccuso('2D', '3D')).toBe(true);
    expect(isAccuso('2D', '3C')).toBe(false);
    expect(isAccuso('4D', '4C')).toBe(false);
    // asso, due e tre dello stesso seme: 3 accusi
    expect(findAccusi([['1D', '2D', '3D']])).toHaveLength(3);
    expect(findAccusi([['1D', '1C', '2D']])).toHaveLength(2);
  });

  it("l'asso prende tutto, tranne se in tavola c'è un asso", () => {
    expect(captureOptions(['5D', '7C', '10S'], '1B', true)).toEqual([['5D', '7C', '10S']]);
    expect(captureOptions(['5D', '1C', '10S'], '1B', true)).toEqual([['1C']]);
    expect(captureOptions([], '1B', true)).toEqual([]);
  });

  it('partite complete', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 3; seed++) {
        let s = createScopaGame('scopa-accusa', seed);
        const rng = mulberry32(seed);
        while (s.phase !== 'gameOver') {
          if (s.phase === 'handOver') {
            expect(s.captured[0].length + s.captured[1].length).toBe(40);
            s = nextScopaHand(s);
          } else s = applyScopaMove(s, s.turn, chooseScopaMove(s, s.turn, level, rng));
        }
        expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(21);
      }
  });
});

describe('scala 40', () => {
  it('valida tris e scale', () => {
    expect(analyzeMeld(['7H0', '7D0', '7C0'])?.value).toBe(21);
    expect(analyzeMeld(['7H0', '7H1', '7C0'])).toBeNull();
    expect(analyzeMeld(['1H0', '2H0', '3H0'])?.value).toBe(6);
    expect(analyzeMeld(['12H0', '13H0', '1H0'])?.value).toBe(31);
    expect(analyzeMeld(['5S0', '0X0', '7S0'])?.cards).toEqual(['5S0', '0X0', '7S0']);
    expect(analyzeMeld(['5S0', '0X0', '0X1'])).toBeNull();
    expect(analyzeMeld(['13S0', '1S0', '2S0'])).toBeNull();
  });

  it('partite complete tra computer', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 4; seed++) {
        let s: Scala40State = createScala40Game(seed);
        const rng = mulberry32(seed);
        let guard = 0;
        while (s.phase !== 'gameOver' && guard++ < 20000) {
          if (s.phase === 'handOver') s = nextScala40Hand(s);
          else if (s.phase === 'draw') s = scala40AiDraw(s, s.turn, level);
          else s = scala40AiPlay(s, s.turn, level, rng);
          const total = s.hands.flat().length + s.stock.length + s.discard.length + s.melds.flatMap((m) => m.cards).length;
          if (s.phase !== 'handOver' && s.phase !== 'gameOver') expect(total).toBe(108);
          for (const m of s.melds) expect(analyzeMeld(m.cards)).not.toBeNull();
        }
        expect(s.phase).toBe('gameOver');
      }
  });
});

describe("texas hold'em", () => {
  it('valuta le mani', () => {
    const e = (c: string[]) => evaluate(c);
    expect(e(['1S0', '13S0', '12S0', '11S0', '10S0', '2H0', '3D0']).cat).toBe(9);
    expect(e(['5S0', '5H0', '5D0', '9C0', '9H0', '2H0', '3D0']).cat).toBe(6);
    expect(e(['1S0', '2H0', '3D0', '4C0', '5S0', '9H0', '13D0']).cat).toBe(4);
    expect(e(['2S0', '2H0', '9D0', '9C0', '13S0', '4H0', '5D0']).score).toBeGreaterThan(
      e(['2S0', '2H0', '8D0', '8C0', '13S0', '4H0', '5D0']).score,
    );
  });

  it('le fiches si conservano e la partita finisce', () => {
    for (const level of AI_LEVELS) {
      let s: PokerState = createPokerGame(level.length * 17);
      const rng = mulberry32(42);
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 20000) {
        if (s.phase === 'handOver') s = nextPokerHand(s);
        else {
          let a = choosePokerAction(s, s.turn, level, rng);
          try {
            s = pokerAct(s, s.turn, a);
          } catch {
            a = { type: 'call' };
            s = pokerAct(s, s.turn, a);
          }
        }
        const chips = s.players.reduce((x, p) => x + p.chips + (s.phase === 'betting' ? p.total : 0), 0);
        expect(chips).toBe(4000);
      }
      expect(s.phase).toBe('gameOver');
    }
  });
});

describe('151', () => {
  it('partite complete: si arriva a 151 e le accuse valgono 20 o 40', () => {
    let sawMarriage = false;
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 4; seed++) {
        let s: TrickState = createTrickGame('centocinquantuno', seed);
        expect(s.hands[0]).toHaveLength(5);
        const rng = mulberry32(seed);
        let guard = 0;
        while (s.phase !== 'gameOver' && guard++ < 5000) {
          if (s.phase === 'handOver') s = nextHand(s);
          else if (s.phase === 'trickDone') s = resolveTrick(s);
          else s = playCard(s, s.turn, chooseTrickCard(s, s.turn, level, rng));
          for (const m of s.lastMarriages ?? []) {
            sawMarriage = true;
            expect(m.points).toBe(s.trump && m.suit === s.trump.slice(-1) ? 40 : 20);
          }
        }
        expect(s.phase).toBe('gameOver');
        expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(151);
      }
    expect(sawMarriage).toBe(true);
  });
});
