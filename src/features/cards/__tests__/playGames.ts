/** Partite complete tra computer, per i test lenti (*.slow.test.ts). */
import { mulberry32 } from '@/features/game/engine/rng';
import { AI_LEVELS } from '../engine/deck';
import { applyScopaMove, createScopaGame, nextScopaHand, ScopaState } from '../engine/scopa';
import { chooseScopaMove } from '../engine/scopaAi';
import { createTrickGame, legalMoves, nextHand, playCard, resolveTrick, TrickGame, TrickState } from '../engine/trick';
import { chooseTrickCard } from '../engine/trickAi';

export function playTrickGame(game: TrickGame, seed: number, level: (typeof AI_LEVELS)[number]) {
  let s: TrickState = createTrickGame(game, seed);
  const rng = mulberry32(seed);
  let guard = 0;
  while (s.phase !== 'gameOver' && guard++ < 5000) {
    if (s.phase === 'handOver') {
      s = nextHand(s);
      continue;
    }
    if (s.phase === 'trickDone') {
      s = resolveTrick(s);
      if (s.phase !== 'playing') {
        const total = s.captured.reduce((a, c) => a + c.length, 0);
        expect(total).toBe(40);
      }
      continue;
    }
    const card = chooseTrickCard(s, s.turn, level, rng);
    expect(legalMoves(s, s.turn)).toContain(card);
    s = playCard(s, s.turn, card);
  }
  expect(s.phase).toBe('gameOver');
  return s;
}

export function playScopaGame(game: 'scopa' | 'scopone', seed: number, level: (typeof AI_LEVELS)[number]) {
  let s: ScopaState = createScopaGame(game, seed);
  const rng = mulberry32(seed);
  let guard = 0;
  while (s.phase !== 'gameOver' && guard++ < 5000) {
    if (s.phase === 'handOver') {
      expect(s.captured[0].length + s.captured[1].length).toBe(40);
      s = nextScopaHand(s);
      continue;
    }
    s = applyScopaMove(s, s.turn, chooseScopaMove(s, s.turn, level, rng));
  }
  expect(s.phase).toBe('gameOver');
  return s;
}
