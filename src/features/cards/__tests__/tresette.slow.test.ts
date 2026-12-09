// Test lenti: partite intere simulate tra computer. `npm test` li salta, `npm run test:all` (e la CI) li esegue.
import { AI_LEVELS } from '../engine/deck';
import { playTrickGame } from './playGames';

describe('tresette', () => {
  it('fa 11 punti a smazzata (più gli accusi) e arriva a 21', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 3; seed++) {
        const s = playTrickGame('tresette', seed, level);
        const accuse = s.lastHand!.accuse![0] + s.lastHand!.accuse![1];
        expect(s.lastHand!.points[0] + s.lastHand!.points[1]).toBe(11 + accuse);
        expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(21);
      }
  });
});

describe('tresette a perdere', () => {
  it('termina quando qualcuno arriva a 21', () => {
    for (const level of AI_LEVELS) {
      const s = playTrickGame('tresette-perdere', 11, level);
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(21);
      const hand = s.lastHand!;
      if (hand.cappotto === null) expect(hand.points.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(10);
    }
  });
});
