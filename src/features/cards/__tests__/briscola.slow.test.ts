// Test lenti: partite intere simulate tra computer. `npm test` li salta, `npm run test:all` (e la CI) li esegue.
import { mulberry32 } from '@/features/game/engine/rng';
import { AI_LEVELS } from '../engine/deck';
import { createTrickGame, playCard, resolveTrick } from '../engine/trick';
import { chooseTrickCard } from '../engine/trickAi';
import { playTrickGame } from './playGames';

describe('briscola', () => {
  it('assegna 120 punti in totale', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 5; seed++) {
        const s = playTrickGame('briscola', seed, level);
        expect(s.scores[0] + s.scores[1]).toBe(120);
      }
  });

  it('il computer difficile batte quello facile più spesso', () => {
    let hardWins = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s = createTrickGame('briscola', seed);
      const rng = mulberry32(seed);
      while (s.phase !== 'gameOver') {
        if (s.phase === 'trickDone') s = resolveTrick(s);
        else s = playCard(s, s.turn, chooseTrickCard(s, s.turn, s.turn === 0 ? 'hard' : 'easy', rng));
      }
      if (s.scores[0] > 60) hardWins++;
    }
    expect(hardWins).toBeGreaterThan(36);
  });
});
