import { mulberry32 } from '@/features/game/engine/rng';
import { applyMove, autoStep } from '../engine/auto';
import { canSignal, createTrickGame, playCard, resolveTrick, signalsFor, TrickState } from '../engine/trick';
import { viewFor } from '../engine/views';

/** Tresette in quattro alla seconda presa, con il giocatore 0 di mano e la mano scelta. */
function secondTrick(hand: string[]): TrickState {
  const s = createTrickGame('tresette', 11, 4);
  return {
    ...s,
    hands: [hand, ...s.hands.slice(1)],
    captured: [['4D', '5D', '6D', '7D'], [], [], []],
    trick: [],
    leader: 0,
    turn: 0,
  };
}

describe('Tresette: busso, striscio e volo', () => {
  it('solo a chi apre la presa, in quattro e non alla prima presa della smazzata', () => {
    const first = createTrickGame('tresette', 11, 4);
    expect(canSignal(first, first.turn)).toBe(false);
    const s = secondTrick(['1C', '4C']);
    expect(canSignal(s, 0)).toBe(true);
    expect(canSignal(s, 1)).toBe(false);
    const led = playCard(s, 0, '1C');
    expect(canSignal(led, 1)).toBe(false);
    expect(canSignal({ ...createTrickGame('tresette', 11, 2), captured: [['4D'], []] }, 0)).toBe(false);
    expect(canSignal({ ...createTrickGame('tresette-perdere', 11, 4), captured: [['4D'], [], [], []] }, 0)).toBe(false);
  });

  it('i segnali possibili dipendono dalle carte del seme rimaste in mano', () => {
    const s = secondTrick(['4C', '3C', '2C', '5C', '1S', '7D']);
    expect(signalsFor(s, 0, '4C')).toEqual(['busso']);
    expect(signalsFor(s, 0, '1S')).toEqual(['volo']);
    const t = secondTrick(['4C', '5C', '6C', '1S']);
    expect(signalsFor(t, 0, '4C')).toEqual(['striscio']);
    expect(signalsFor(secondTrick(['4C', '3C']), 0, '4C')).toEqual(['busso']);
  });

  it('lo striscio vale solo con carte dal Re in giù', () => {
    // basta un'altra carta liscia
    expect(signalsFor(secondTrick(['10C', '8C']), 0, '10C')).toEqual(['striscio']);
    // con l'Asso in mano (o giocandolo) niente striscio
    expect(signalsFor(secondTrick(['4C', '1C', '5C']), 0, '4C')).toEqual([]);
    expect(signalsFor(secondTrick(['1C', '5C', '6C']), 0, '1C')).toEqual([]);
    // con il Tre o il Due è busso, non striscio
    expect(signalsFor(secondTrick(['4C', '2C', '6C']), 0, '4C')).toEqual(['busso']);
    // l'ultima carta del seme è volo, non striscio
    expect(signalsFor(secondTrick(['9C', '1S']), 0, '9C')).toEqual(['volo']);
  });

  it('il segnale resta sulla carta giocata e si vede nelle viste di tutti', () => {
    const s = playCard(secondTrick(['4C', '3C', '2C', '5C', '1S']), 0, '4C', 'busso');
    expect(s.trick[0]).toEqual({ player: 0, card: '4C', signal: 'busso' });
    for (let seat = 0; seat < 4; seat++) {
      const v = viewFor(s, seat) as TrickState;
      expect(v.trick[0].signal).toBe('busso');
    }
    expect(() => playCard(secondTrick(['4C', '5C']), 0, '4C', 'volo')).toThrow();
    expect(() => playCard(secondTrick(['4C', '1C', '5C']), 0, '4C', 'striscio')).toThrow();
    expect(() => applyMove(secondTrick(['4C', '5C', '6C']), 0, { kind: 'card', card: '4C', signal: 'striscio' })).not.toThrow();
  });

  it('il computer segnala solo quando può e la partita arriva in fondo', () => {
    let s: TrickState = createTrickGame('tresette', 5, 4);
    const rng = mulberry32(9);
    let signals = 0;
    for (let k = 0; k < 400 && (s.phase === 'playing' || s.phase === 'trickDone'); k++) {
      s = s.phase === 'trickDone' ? resolveTrick(s) : (autoStep(s, 'medium', rng) as TrickState);
      const lead = s.trick[0];
      if (lead?.signal && s.trick.length === 1) {
        signals++;
        expect(s.captured.some((c) => c.length > 0)).toBe(true);
      }
    }
    expect(s.phase === 'handOver' || s.phase === 'gameOver').toBe(true);
    expect(signals).toBeGreaterThan(0);
  });

  it('gli accusi degli altri si vedono online solo dalla seconda presa', () => {
    const base = createTrickGame('tresette', 11, 4);
    const s: TrickState = {
      ...base,
      accusi: [
        { player: 1, kind: 'napoletana', cards: ['1C', '2C', '3C'], points: 3 },
        { player: 2, kind: 'tris', cards: ['1D', '1S', '1B'], points: 3 },
      ],
    };
    expect((viewFor(s, 1) as TrickState).accusi).toHaveLength(1);
    expect((viewFor(s, 0) as TrickState).accusi).toHaveLength(0);
    const later = { ...s, captured: [['4D', '5D', '6D', '7D'], [], [], []] };
    expect((viewFor(later, 0) as TrickState).accusi).toHaveLength(2);
  });
});
