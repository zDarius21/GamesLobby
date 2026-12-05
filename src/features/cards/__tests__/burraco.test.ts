import { mulberry32 } from '@/features/game/engine/rng';
import { autoStep, needsAuto } from '../engine/auto';
import {
  analyzeBurracoMeld,
  burracoAttach,
  burracoDiscard,
  burracoDraw,
  burracoMeld,
  BurracoState,
  createBurracoGame,
  nextBurracoHand,
  STOCK_END,
} from '../engine/burraco';
import { AI_LEVELS } from '../engine/deck';
import { HIDDEN, viewFor } from '../engine/views';

const total = (s: BurracoState) =>
  s.hands.flat().length + s.stock.length + s.discard.length + s.pozzetti.flat().length + s.melds.flatMap((m) => m.cards).length;

describe('burraco: combinazioni', () => {
  it('scale', () => {
    // il 2 del seme al suo posto è una carta normale
    expect(analyzeBurracoMeld(['1H0', '2H0', '3H0'])).toMatchObject({ kind: 'run', wild: null });
    // asso dopo il re
    expect(analyzeBurracoMeld(['12S0', '13S0', '1S0'])?.cards).toEqual(['12S0', '13S0', '1S0']);
    // matta nel buco
    expect(analyzeBurracoMeld(['5D0', '0X0', '7D0'])).toMatchObject({ cards: ['5D0', '0X0', '7D0'], wild: '0X0' });
    // matta in fondo
    expect(analyzeBurracoMeld(['5D0', '6D0', '2C0'])?.cards).toEqual(['5D0', '6D0', '2C0']);
    // pinella del seme al suo posto più un'altra matta
    expect(analyzeBurracoMeld(['2H0', '3H0', '4H0', '2S1'])).toMatchObject({ wild: '2S1' });
    // dall'asso all'asso: 14 carte
    const full = ['1C0', ...Array.from({ length: 12 }, (_, i) => `${i + 2}C0`), '1C1'];
    expect(analyzeBurracoMeld(full)?.cards).toHaveLength(14);
  });

  it('combinazioni non valide', () => {
    expect(analyzeBurracoMeld(['5D0', '6D0'])).toBeNull();
    expect(analyzeBurracoMeld(['5D0', '6H0', '7D0'])).toBeNull();
    // due matte
    expect(analyzeBurracoMeld(['5D0', '0X0', '0X1'])).toBeNull();
    expect(analyzeBurracoMeld(['5D0', '2C0', '7D0', '0X1'])).toBeNull();
    // buco di due carte
    expect(analyzeBurracoMeld(['5D0', '0X0', '8D0'])).toBeNull();
    // niente tris di matte
    expect(analyzeBurracoMeld(['2D0', '2C0', '2H0'])).toBeNull();
    // stessa carta due volte
    expect(analyzeBurracoMeld(['5D0', '5D0', '5C0'])).toBeNull();
  });

  it('tris di semi qualsiasi, anche uguali', () => {
    expect(analyzeBurracoMeld(['9H0', '9H1', '9S0'])).toMatchObject({ kind: 'set', wild: null });
    expect(analyzeBurracoMeld(['9H0', '2C0', '9S0'])).toMatchObject({ kind: 'set', wild: '2C0' });
    expect(analyzeBurracoMeld(['9H0', '9S0', '2C0'], 'run')).toBeNull();
  });
});

/** Partita preparata: mano del giocatore 0 scelta, turno suo, fase di gioco. */
function prepared(hand: string[], over: Partial<BurracoState> = {}): BurracoState {
  const s = createBurracoGame(5);
  const used = new Set(hand);
  const rest = [...s.hands.flat(), ...s.stock, ...s.discard, ...s.pozzetti.flat()].filter((c) => !used.has(c));
  return {
    ...s,
    hands: [hand, rest.slice(0, 11)],
    pozzetti: [rest.slice(11, 22), rest.slice(22, 33)],
    discard: [rest[33]],
    stock: rest.slice(34),
    turn: 0,
    phase: 'play',
    ...over,
  };
}

describe('burraco: pozzetto e chiusura', () => {
  it('la matta si sposta quando si attacca la carta che sostituisce', () => {
    let s = prepared(['5H0', '6H0', '0X0', '7H0', '9C0', '9D0']);
    s = burracoMeld(s, 0, ['5H0', '6H0', '0X0']);
    const id = s.melds[0].id;
    s = burracoAttach(s, 0, ['7H0'], id);
    expect(s.melds[0].cards).toEqual(['5H0', '6H0', '7H0', '0X0']);
  });

  it('chi finisce le carte calando prende il pozzetto e continua', () => {
    let s = prepared(['5H0', '6H0', '7H0']);
    const poz = s.pozzetti[0];
    s = burracoMeld(s, 0, ['5H0', '6H0', '7H0']);
    expect(s.hands[0]).toEqual(poz);
    expect(s.pozzettoBy[0]).toBe(0);
    expect(s.phase).toBe('play');
    expect(s.turn).toBe(0);
  });

  it('chi finisce le carte scartando prende il pozzetto e passa il turno', () => {
    let s = prepared(['5H0', '6H0', '7H0', '9C0']);
    s = burracoMeld(s, 0, ['5H0', '6H0', '7H0']);
    s = burracoDiscard(s, 0, '9C0');
    expect(s.hands[0]).toHaveLength(11);
    expect(s.pozzettoBy[0]).toBe(0);
    expect(s.turn).toBe(1);
  });

  it('senza burraco non si chiude', () => {
    const s = prepared(['5H0', '6H0', '7H0', '9C0'], { pozzettoBy: [0, -1], pozzetti: [[], []] });
    // non si può restare con una carta sola (non potrebbe chiudere)
    expect(() => burracoMeld(s, 0, ['5H0', '6H0', '7H0'])).toThrow(/burraco/);
    expect(() => burracoMeld(s, 0, ['5H0', '6H0', '7H0', '9C0'])).toThrow();
  });

  it('con il pozzetto e un burraco si chiude scartando: punti della smazzata', () => {
    const hand = ['3S0', '4S0', '5S0', '6S0', '7S0', '8S0', '9S0', '13D0'];
    let s = prepared(hand, { pozzettoBy: [0, -1] });
    s = { ...s, pozzetti: [[], s.pozzetti[1]] };
    s = burracoMeld(s, 0, hand.slice(0, 7));
    s = burracoDiscard(s, 0, '13D0');
    expect(s.phase).toBe('handOver');
    const h = s.lastHand!;
    expect(h.closer).toBe(0);
    // 3..7 = 5 punti, 8 e 9 = 10 punti → 45; burraco pulito 200; chiusura 100
    expect(h.melded[0]).toBe(45);
    expect(h.bonus[0]).toBe(200);
    expect(h.closing[0]).toBe(100);
    expect(h.points[0]).toBe(345);
    // l'avversario non ha preso il pozzetto: -100 e le carte in mano
    expect(h.pozzetto[1]).toBe(-100);
    expect(h.points[1]).toBe(-100 - h.inHand[1]);
    expect(s.scores).toEqual(h.points);
  });

  it('si prendono tutti gli scarti', () => {
    let s = prepared(['5H0'], { phase: 'draw' });
    s = { ...s, discard: ['9C0', '9D0', '4S1'] };
    s = burracoDraw(s, 0, 'discard');
    expect(s.hands[0]).toEqual(['5H0', '9C0', '9D0', '4S1']);
    expect(s.discard).toEqual([]);
    expect(s.lastTake?.cards).toEqual(['9C0', '9D0', '4S1']);
  });

  it('quando nel mazzo restano 2 carte la smazzata finisce', () => {
    let s = prepared(['5H0', '6H0', '9C0']);
    s = { ...s, stock: s.stock.slice(0, STOCK_END) };
    s = burracoDiscard(s, 0, '9C0');
    expect(s.phase).toBe('handOver');
    expect(s.lastHand!.closer).toBe(-1);
  });
});

describe('burraco: partite tra computer', () => {
  it.each([2, 4])('in %i: partite complete a ogni livello, carte sempre 108', (players) => {
    for (const level of AI_LEVELS) {
      let s = createBurracoGame(players * 31 + level.length, players, 1005);
      const rng = mulberry32(players * 7 + level.length);
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 20000) {
        if (s.phase === 'handOver') {
          s = nextBurracoHand(s);
          continue;
        }
        expect(needsAuto(s, () => true)).toBe(true);
        s = autoStep(s, level, rng) as BurracoState;
        if (s.phase === 'draw' || s.phase === 'play') expect(total(s)).toBe(108);
        for (const m of s.melds) expect(analyzeBurracoMeld(m.cards, m.kind)).not.toBeNull();
      }
      expect(s.phase).toBe('gameOver');
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(1005);
    }
  });

  it('il computer difficile batte quello facile più spesso', () => {
    let hardWins = 0;
    const games = 12;
    for (let g = 0; g < games; g++) {
      let s = createBurracoGame(1000 + g, 2, 1005);
      const rng = mulberry32(g);
      // il posto 0 gioca al Difficile, il posto 1 al Facile (si alternano chi comincia)
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 20000) {
        if (s.phase === 'handOver') s = nextBurracoHand(s);
        else s = autoStep(s, s.turn === 0 ? 'hard' : 'easy', rng) as BurracoState;
      }
      if (s.scores[0] > s.scores[1]) hardWins++;
    }
    expect(hardWins).toBeGreaterThan(games / 2);
  });
});

describe('burraco online', () => {
  it('in quattro: nessuno vede le carte degli altri (nemmeno del compagno) né i pozzetti; squadre ruotate', () => {
    let s = createBurracoGame(77, 4, 1005);
    const rng = mulberry32(9);
    for (let k = 0; k < 120 && s.phase !== 'handOver' && s.phase !== 'gameOver'; k++) {
      for (let seat = 0; seat < 4; seat++) {
        const v = viewFor(s, seat) as BurracoState;
        expect(v.hands[0]).toEqual(s.hands[seat]);
        for (let o = 1; o < 4; o++) expect(v.hands[o].every((c) => c === HIDDEN)).toBe(true);
        expect(v.stock.every((c) => c === HIDDEN)).toBe(true);
        expect(v.pozzetti.flat().every((c) => c === HIDDEN)).toBe(true);
        // la squadra 0 della vista è sempre la mia
        expect(v.scores[0]).toBe(s.scores[seat % 2]);
        expect(v.pozzettoBy[0] < 0).toBe(s.pozzettoBy[seat % 2] < 0);
        for (const m of v.melds) {
          const real = s.melds.find((x) => x.id === m.id)!;
          expect(m.team === 0).toBe(real.team === seat % 2);
        }
      }
      s = autoStep(s, 'medium', rng) as BurracoState;
    }
  });
});
