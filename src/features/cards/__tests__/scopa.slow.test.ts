// Test lenti: partite intere simulate tra computer. `npm test` li salta, `npm run test:all` (e la CI) li esegue.
import { mulberry32 } from '@/features/game/engine/rng';
import { AI_LEVELS } from '../engine/deck';
import { applyScopaMove, createScopaGame, nextScopaHand } from '../engine/scopa';
import { chooseScopaMove } from '../engine/scopaAi';
import { playScopaGame } from './playGames';

describe('scopa e scopone', () => {
  it('partite complete a ogni livello', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 3; seed++) {
        const s = playScopaGame('scopa', seed, level);
        expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(11);
        playScopaGame('scopone', seed, level);
      }
  });
});

describe('scopa accusa', () => {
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
