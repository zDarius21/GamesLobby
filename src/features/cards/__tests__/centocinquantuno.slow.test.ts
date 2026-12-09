// Test lenti: partite intere simulate tra computer. `npm test` li salta, `npm run test:all` (e la CI) li esegue.
import { mulberry32 } from '@/features/game/engine/rng';
import { AI_LEVELS } from '../engine/deck';
import { createTrickGame, nextHand, playCard, resolveTrick, TrickState } from '../engine/trick';
import { chooseTrickCard } from '../engine/trickAi';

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
