import { mulberry32 } from '@/features/game/engine/rng';
import { AI_LEVELS, sortHand } from '../engine/deck';
import {
  applyScopaMove,
  captureOptions,
  createScopaGame,
  nextScopaHand,
  primieraScore,
  ScopaState,
} from '../engine/scopa';
import { chooseScopaMove } from '../engine/scopaAi';
import {
  cardPoints,
  createTrickGame,
  legalMoves,
  nextHand,
  playCard,
  resolveTrick,
  TrickGame,
  TrickState,
  trickWinner,
} from '../engine/trick';
import { chooseTrickCard } from '../engine/trickAi';

function playTrickGame(game: TrickGame, seed: number, level: (typeof AI_LEVELS)[number]) {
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

function playScopaGame(game: 'scopa' | 'scopone', seed: number, level: (typeof AI_LEVELS)[number]) {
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

describe('briscola', () => {
  it('assegna 120 punti in totale', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 5; seed++) {
        const s = playTrickGame('briscola', seed, level);
        expect(s.scores[0] + s.scores[1]).toBe(120);
      }
  });

  it('la briscola batte il seme di uscita', () => {
    const s = { game: 'briscola' as const, trump: '2S' };
    expect(trickWinner(s, [{ player: 0, card: '1C' }, { player: 1, card: '4S' }])).toBe(1);
    expect(trickWinner(s, [{ player: 0, card: '3C' }, { player: 1, card: '1D' }])).toBe(0);
    expect(trickWinner(s, [{ player: 0, card: '10C' }, { player: 1, card: '3C' }])).toBe(1);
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

  it('obbliga a rispondere al seme', () => {
    let s = createTrickGame('tresette', 7);
    const first = s.hands[s.turn][0];
    s = playCard(s, s.turn, first);
    const legal = legalMoves(s, s.turn);
    const hasSuit = s.hands[s.turn].some((c) => c.slice(-1) === first.slice(-1));
    if (hasSuit) expect(legal.every((c) => c.slice(-1) === first.slice(-1))).toBe(true);
    else expect(legal).toEqual(s.hands[s.turn]);
  });
});

describe('tresette a perdere', () => {
  it("l'asso di bastoni vale 11 punti e la smazzata ne distribuisce circa 21", () => {
    expect(cardPoints('tresette-perdere', '1B')).toBe(33);
    expect(cardPoints('tresette-perdere', '1C')).toBe(3);
    expect(cardPoints('tresette', '1B')).toBe(3);
    for (let seed = 1; seed <= 10; seed++) {
      let s = createTrickGame('tresette-perdere', seed);
      const rng = mulberry32(seed);
      while (s.phase === 'playing' || s.phase === 'trickDone') {
        s = s.phase === 'trickDone' ? resolveTrick(s) : playCard(s, s.turn, chooseTrickCard(s, s.turn, 'medium', rng));
      }
      const h = s.lastHand!;
      const sum = h.points.reduce((a, b) => a + b, 0);
      if (h.cappotto === null) {
        expect(sum).toBeGreaterThanOrEqual(19);
        expect(sum).toBeLessThanOrEqual(21);
      } else expect(sum).toBe(63);
    }
  });

  it('termina quando qualcuno arriva a 21', () => {
    for (const level of AI_LEVELS) {
      const s = playTrickGame('tresette-perdere', 11, level);
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(21);
      const hand = s.lastHand!;
      if (hand.cappotto === null) expect(hand.points.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('scopa', () => {
  it('prese: pari valore obbligatorio, altrimenti somme', () => {
    expect(captureOptions(['7D', '3C', '4S'], '7B')).toEqual([['7D']]);
    expect(captureOptions(['3C', '4S', '2D', '5B'], '7B')).toEqual(
      expect.arrayContaining([
        ['3C', '4S'],
        ['2D', '5B'],
      ]),
    );
    expect(captureOptions(['9C'], '2B')).toEqual([]);
  });

  it('primiera', () => {
    expect(primieraScore(['7D', '7C', '7S', '7B'])).toBe(84);
    expect(primieraScore(['7D', '7C', '7S'])).toBe(0);
  });

  it('partite complete a ogni livello', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 3; seed++) {
        const s = playScopaGame('scopa', seed, level);
        expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(11);
        playScopaGame('scopone', seed, level);
      }
  });
});

describe('ordine delle carte in mano', () => {
  const hand = ['7S', '1C', '10D', '7D', '3B', '1D'];

  it('per seme (denari, coppe, spade, bastoni) e poi per valore', () => {
    expect(sortHand(hand)).toEqual(['1D', '7D', '10D', '1C', '7S', '3B']);
  });

  it('per numero, a parità di numero nell’ordine dei semi', () => {
    expect(sortHand(hand, undefined, 'rank')).toEqual(['1D', '1C', '3B', '7D', '7S', '10D']);
    // la mano originale non cambia
    expect(hand[0]).toBe('7S');
  });
});
