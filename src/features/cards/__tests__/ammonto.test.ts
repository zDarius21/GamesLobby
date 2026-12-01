import { applyMove, autoStep } from '../engine/auto';
import { ammontare, canAmmontare, createTrickGame, handThirds, playCard, TrickState } from '../engine/trick';
import { viewFor } from '../engine/views';

/** Tresette in due con la mano del giocatore 0 sostituita (le altre carte restano un mazzo valido). */
function withHand(hand: string[], players = 2): TrickState {
  const s = createTrickGame('tresette', 42, players);
  const all = [...s.hands.flat(), ...s.stock];
  const others = all.filter((c) => !hand.includes(c));
  const hands = s.hands.map((h, p) => (p === 0 ? hand : others.splice(0, h.length)));
  return { ...s, hands, stock: others, accusi: [] };
}

// 1 punto e ⅓: un Asso e una figura, il resto lisci
const WEAK = ['1D', '10C', '4D', '5D', '6D', '7D', '4C', '5C', '6C', '7C'];
// 1 punto e ⅔: un punto in più del consentito
const TOO_STRONG = ['1D', '10C', '9C', '4D', '5D', '6D', '7D', '4C', '5C', '6C'];

describe('ammonto (Tresette in due)', () => {
  it('conta i punti in terzi', () => {
    expect(handThirds(WEAK)).toBe(4);
    expect(handThirds(TOO_STRONG)).toBe(5);
  });

  it('si può ammontare con al massimo 1 punto e ⅓', () => {
    expect(canAmmontare(withHand(WEAK), 0)).toBe(true);
    expect(canAmmontare(withHand(TOO_STRONG), 0)).toBe(false);
  });

  it('solo nel Tresette in due', () => {
    expect(canAmmontare(withHand(WEAK, 4), 0)).toBe(false);
    const perdere = { ...withHand(WEAK), game: 'tresette-perdere' as const };
    expect(canAmmontare(perdere, 0)).toBe(false);
  });

  it('ridà carte nuove nella stessa smazzata', () => {
    const s = withHand(WEAK);
    const r = ammontare(s, 0);
    expect(r.handNo).toBe(s.handNo);
    expect(r.dealer).toBe(s.dealer);
    expect(r.scores).toEqual(s.scores);
    expect(r.hands[0]).toHaveLength(10);
    expect(r.hands[0]).not.toEqual(WEAK);
    expect(r.lastAmmonto).toEqual({ player: 0, thirds: 4 });
    // 40 carte, nessun doppione
    const all = [...r.hands.flat(), ...r.stock];
    expect(new Set(all).size).toBe(40);
    // un secondo ammonto dà ancora un mazzo diverso
    const again = ammontare({ ...r, hands: [WEAK, ...r.hands.slice(1)] }, 0);
    expect(again.hands[0]).not.toEqual(r.hands[0]);
  });

  it('non si può più ammontare dopo aver giocato la prima carta', () => {
    let s = withHand(WEAK);
    s = { ...s, leader: 0, turn: 0 };
    const played = playCard(s, 0, WEAK[2]);
    expect(canAmmontare(played, 0)).toBe(false);
    expect(() => applyMove(played, 0, { kind: 'ammonta' })).toThrow();
    // l'avversario, che non ha ancora giocato, può ancora farlo se ha una mano scarsa
    const opp = { ...played, hands: [played.hands[0], WEAK] };
    expect(canAmmontare(opp, 1)).toBe(true);
  });

  it('il computer ammonta con una mano scarsa', () => {
    const s0 = withHand(WEAK);
    // il computer è il giocatore 1: gli diamo la mano scarsa
    const s = { ...s0, hands: [s0.hands[1], WEAK], turn: 1, leader: 1 };
    const r = autoStep(s, 'hard', () => 0.9) as TrickState;
    expect(r.lastAmmonto?.player).toBe(1);
    expect(r.trick).toHaveLength(0);
  });

  it('la mossa arriva anche online, con il giocatore ruotato nella vista', () => {
    const s0 = withHand(WEAK);
    const s = { ...s0, hands: [s0.hands[1], WEAK] };
    const r = applyMove(s, 1, { kind: 'ammonta' }) as TrickState;
    const view = viewFor(r, 1) as TrickState;
    expect(view.lastAmmonto).toEqual({ player: 0, thirds: 4 });
  });
});
