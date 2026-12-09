import { mulberry32 } from '@/features/game/engine/rng';
import { sortHand } from '../engine/deck';
import { captureOptions, primieraScore } from '../engine/scopa';
import { cardPoints, createTrickGame, legalMoves, playCard, resolveTrick, trickWinner } from '../engine/trick';
import { chooseTrickCard } from '../engine/trickAi';


describe('briscola', () => {

  it('la briscola batte il seme di uscita', () => {
    const s = { game: 'briscola' as const, trump: '2S' };
    expect(trickWinner(s, [{ player: 0, card: '1C' }, { player: 1, card: '4S' }])).toBe(1);
    expect(trickWinner(s, [{ player: 0, card: '3C' }, { player: 1, card: '1D' }])).toBe(0);
    expect(trickWinner(s, [{ player: 0, card: '10C' }, { player: 1, card: '3C' }])).toBe(1);
  });

});

describe('tresette', () => {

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
