import { mulberry32 } from '@/features/game/engine/rng';
import { applyMove, autoStep, createCardState, needsAuto, nextHandOf, outcomeFor } from '../engine/auto';
import {
  ArcobalenoState,
  arcobalenoAct,
  arcoLegalPlays,
  arcoPoints,
  canCallLast,
  canCatch,
  createArcobalenoGame,
  newArcoDeck,
  nextArcobalenoHand,
} from '../engine/arcobaleno';
import { chooseArcoAction } from '../engine/arcobalenoAi';
import { AI_LEVELS } from '../engine/deck';
import { HIDDEN, viewFor } from '../engine/views';

/** Stato preparato a mano: mani, carta in cima, turno. */
function setup(hands: string[][], top: string, extra: Partial<ArcobalenoState> = {}): ArcobalenoState {
  const base = createArcobalenoGame(1, hands.length);
  const used = new Set([...hands.flat(), top]);
  return {
    ...base,
    hands,
    discard: [top],
    stock: newArcoDeck().filter((c) => !used.has(c)),
    color: top.charAt(0) === 'N' ? 'R' : (top.charAt(0) as ArcobalenoState['color']),
    turn: 0,
    direction: 1,
    called: hands.map(() => false),
    exposed: null,
    drawn: null,
    ...extra,
  };
}

const total = (s: ArcobalenoState) => s.hands.flat().length + s.stock.length + s.discard.length;

describe('arcobaleno: mazzo e distribuzione', () => {
  it('108 carte tutte diverse, con i punti giusti', () => {
    const deck = newArcoDeck();
    expect(deck).toHaveLength(108);
    expect(new Set(deck).size).toBe(108);
    expect(deck.reduce((a, c) => a + arcoPoints(c), 0)).toBe(4 * (0 + 2 * 45) + 4 * 6 * 20 + 8 * 50);
  });

  it.each([2, 3, 4])('in %i: 7 carte a testa e una carta numero scoperta', (n) => {
    const s = createArcobalenoGame(42, n);
    expect(s.hands).toHaveLength(n);
    for (const h of s.hands) expect(h).toHaveLength(7);
    expect(s.discard[0]).toMatch(/^[RGVB]\d/);
    expect(s.color).toBe(s.discard[0].charAt(0));
    expect(total(s)).toBe(108);
  });
});

describe('arcobaleno: regole', () => {
  it('si gioca per colore, per valore o un jolly', () => {
    const s = setup([['R50', 'G51', 'B70', 'NJ0'], ['V10']], 'R30');
    expect(arcoLegalPlays(s, 0).sort()).toEqual(['NJ0', 'R50'].sort());
    const s2 = setup([['R50', 'G51', 'B70'], ['V10']], 'B50');
    expect(arcoLegalPlays(s2, 0).sort()).toEqual(['B70', 'G51', 'R50'].sort());
  });

  it('il +4 solo senza carte del colore richiesto', () => {
    const s = setup([['R50', 'NQ0'], ['V10']], 'R30');
    expect(arcoLegalPlays(s, 0)).toEqual(['R50']);
    expect(() => arcobalenoAct(s, 0, { type: 'play', card: 'NQ0', color: 'B' })).toThrow(/\+4/);
    const ok = setup([['G50', 'NQ0', 'B11'], ['V10', 'V20']], 'R30');
    const t = arcobalenoAct(ok, 0, { type: 'play', card: 'NQ0', color: 'B' });
    expect(t.hands[1]).toHaveLength(6);
    expect(t.color).toBe('B');
    expect(t.turn).toBe(0); // in due l'altro salta il turno
  });

  it('il jolly chiede il colore', () => {
    const s = setup([['NJ0', 'R10'], ['V10']], 'G30');
    expect(() => arcobalenoAct(s, 0, { type: 'play', card: 'NJ0' })).toThrow(/colore/);
    const t = arcobalenoAct(s, 0, { type: 'play', card: 'NJ0', color: 'V' });
    expect(t.color).toBe('V');
    expect(t.turn).toBe(1);
  });

  it('salta, inverti e +2 in quattro', () => {
    const hands = [['RS0', 'RI0', 'RP0', 'G10'], ['R10', 'R20'], ['R30', 'R40'], ['R50', 'R60']];
    const skip = arcobalenoAct(setup(hands, 'R90'), 0, { type: 'play', card: 'RS0' });
    expect(skip.turn).toBe(2);
    const rev = arcobalenoAct(setup(hands, 'R90'), 0, { type: 'play', card: 'RI0' });
    expect(rev.direction).toBe(-1);
    expect(rev.turn).toBe(3);
    const plus = arcobalenoAct(setup(hands, 'R90'), 0, { type: 'play', card: 'RP0' });
    expect(plus.hands[1]).toHaveLength(4);
    expect(plus.turn).toBe(2);
  });

  it('in due l\'inverti fa rigiocare chi lo tira', () => {
    const t = arcobalenoAct(setup([['RI0', 'G10'], ['V10']], 'R90'), 0, { type: 'play', card: 'RI0' });
    expect(t.turn).toBe(0);
  });

  it('pescando una carta giocabile si sceglie se tirarla; altrimenti si passa da soli', () => {
    const s = setup([['G10'], ['V10']], 'R30');
    // la prossima carta del mazzo è giocabile
    const playable = arcobalenoAct({ ...s, stock: ['B20', 'R70'] }, 0, { type: 'draw' });
    expect(playable.drawn).toBe('R70');
    expect(playable.turn).toBe(0);
    expect(() => arcobalenoAct(playable, 0, { type: 'play', card: 'G10' })).toThrow(/pescato/);
    const passed = arcobalenoAct(playable, 0, { type: 'pass' });
    expect(passed.turn).toBe(1);
    expect(passed.hands[0]).toHaveLength(2);
    // non giocabile: il turno passa subito
    const auto = arcobalenoAct({ ...s, stock: ['R70', 'B20'] }, 0, { type: 'draw' });
    expect(auto.drawn).toBeNull();
    expect(auto.turn).toBe(1);
  });

  it('mazzo finito: si rimescolano gli scarti tranne quello in cima', () => {
    const s = setup([['G10'], ['V10']], 'R30', { stock: [] });
    const withDiscard = { ...s, discard: ['B20', 'B30', 'R30'] };
    const t = arcobalenoAct(withDiscard, 0, { type: 'draw' });
    expect(t.discard).toEqual(['R30']);
    expect(t.hands[0].length + t.stock.length).toBe(3);
  });
});

describe('arcobaleno: «Ultima!» e «Beccato!»', () => {
  const hands = [['R10', 'R20'], ['G10', 'G20', 'G30'], ['B10', 'B20'], ['V10', 'V20']];

  it('detto prima di giocare la penultima: nessuno può segnalarlo', () => {
    let s = setup(hands, 'R90');
    expect(canCallLast(s, 0)).toBe(true);
    s = arcobalenoAct(s, 0, { type: 'call' });
    expect(s.lastEvent?.type).toBe('call');
    s = arcobalenoAct(s, 0, { type: 'play', card: 'R10' });
    expect(s.exposed).toBeNull();
    expect(canCatch(s, 1)).toBe(false);
  });

  it('dimenticato: chiunque lo becca e lui pesca 2 carte, finché il successivo non muove', () => {
    let s = arcobalenoAct(setup(hands, 'R90'), 0, { type: 'play', card: 'R10' });
    expect(s.exposed).toBe(0);
    expect(canCatch(s, 2)).toBe(true);
    const caught = arcobalenoAct(s, 2, { type: 'catch' });
    expect(caught.hands[0]).toHaveLength(3);
    expect(caught.lastEvent).toMatchObject({ type: 'caught', player: 2, target: 0, count: 2 });
    expect(caught.turn).toBe(1); // il turno non cambia
    // detto in ritardo, prima che qualcuno lo becchi: salvo
    const late = arcobalenoAct(s, 0, { type: 'call' });
    expect(late.exposed).toBeNull();
    // il successivo ha mosso: troppo tardi per beccarlo
    s = arcobalenoAct(s, 1, { type: 'play', card: 'G10' }); // stesso valore dell'1 rosso
    expect(s.exposed).toBeNull();
    expect(() => arcobalenoAct(s, 2, { type: 'catch' })).toThrow();
  });

  it('non si può dire «Ultima!» con più di due carte', () => {
    const s = setup([['R10', 'R20', 'R30'], ['G10']], 'R90');
    expect(canCallLast(s, 0)).toBe(false);
    expect(() => arcobalenoAct(s, 0, { type: 'call' })).toThrow();
  });

  it('il computer difficile non si dimentica mai e becca sempre', () => {
    const rng = mulberry32(5);
    const s = setup(hands, 'R90');
    expect(chooseArcoAction(s, 0, 'hard', rng)).toEqual({ type: 'call' });
    const exposed = arcobalenoAct(s, 0, { type: 'play', card: 'R10' });
    expect(chooseArcoAction(exposed, 1, 'hard', rng)).toEqual({ type: 'catch' });
  });
});

describe('arcobaleno: fine smazzata e punti', () => {
  it('chi chiude prende i punti delle carte rimaste agli altri (anche quelle del +2 finale)', () => {
    const s = setup([['RP0'], ['G50', 'NJ0'], ['B70', 'BS0']], 'R90', { called: [true, false, false] });
    const t = arcobalenoAct(s, 0, { type: 'play', card: 'RP0' });
    expect(t.phase).toBe('handOver');
    expect(t.lastHand!.winner).toBe(0);
    const extra = t.hands[1].slice(2).reduce((a, c) => a + arcoPoints(c), 0);
    expect(t.lastHand!.points[0]).toBe(5 + 50 + extra + 7 + 20);
    expect(t.scores[0]).toBe(t.lastHand!.points[0]);
    const next = nextArcobalenoHand(t);
    expect(next.handNo).toBe(2);
    expect(next.scores).toEqual(t.scores);
    expect(total(next)).toBe(108);
  });

  it('arrivati all\'obiettivo la partita finisce', () => {
    const s = setup([['R10'], ['NJ0', 'NQ0', 'NJ1']], 'R90', { called: [true, false], target: 150 });
    const t = arcobalenoAct(s, 0, { type: 'play', card: 'R10' });
    expect(t.phase).toBe('gameOver');
    expect(outcomeFor(t)).toBe('won');
  });
});

describe('arcobaleno: partite intere tra computer', () => {
  // fino a 4 sul telefono, online fino a 8
  for (const n of [2, 3, 4, 5, 8]) {
    it.each(AI_LEVELS)(`in ${n}, livello %s: le 108 carte restano tutte in gioco fino alla fine`, (level) => {
      for (let seed = 1; seed <= 3; seed++) {
        let s = createCardState('arcobaleno', seed * 101 + n, n, level, 150);
        const rng = mulberry32(seed);
        let guard = 0;
        while (s.phase !== 'gameOver' && guard++ < 20000) {
          if (s.kind !== 'arcobaleno') throw new Error('stato sbagliato');
          if (s.phase === 'handOver') {
            s = nextHandOf(s);
            continue;
          }
          expect(total(s)).toBe(108);
          expect(needsAuto(s, () => true)).toBe(true);
          s = autoStep(s, level, rng);
        }
        expect(s.phase).toBe('gameOver');
        if (s.kind === 'arcobaleno') expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(150);
      }
    });
  }

  it('le mosse passano anche da applyMove (come online)', () => {
    let s = createCardState('arcobaleno', 9, 2);
    const rng = mulberry32(9);
    for (let k = 0; k < 30 && s.kind === 'arcobaleno' && s.phase === 'playing'; k++) {
      const a = chooseArcoAction(s, s.turn, 'medium', rng);
      s = applyMove(s, s.turn, { kind: 'arco', action: a });
    }
    expect(s.kind).toBe('arcobaleno');
  });
});

describe('arcobaleno: in otto (online)', () => {
  it('8 giocatori da 7 carte, gli altri numeri di giocatori non validi tornano a 4', () => {
    const s = createCardState('arcobaleno', 5, 8);
    if (s.kind !== 'arcobaleno') throw new Error('stato sbagliato');
    expect(s.numPlayers).toBe(8);
    expect(s.hands.every((h) => h.length === 7)).toBe(true);
    expect(s.stock.length).toBe(108 - 56 - 1);
    const nine = createCardState('arcobaleno', 5, 9);
    expect(nine.kind === 'arcobaleno' && nine.numPlayers).toBe(4);
  });

  it('ognuno dei 7 avversari vede solo le sue carte', () => {
    const s = createCardState('arcobaleno', 6, 8) as ArcobalenoState;
    for (let seat = 0; seat < 8; seat++) {
      const v = viewFor(s, seat) as ArcobalenoState;
      expect(v.hands[0]).toEqual(s.hands[seat]);
      for (let o = 1; o < 8; o++) expect(v.hands[o].every((c) => c === HIDDEN)).toBe(true);
    }
  });
});

describe('arcobaleno: vista online', () => {
  it('la carta appena pescata la vede solo chi l\'ha pescata', () => {
    const s = arcobalenoAct({ ...setup([['G10'], ['V10'], ['B10']], 'R30'), stock: ['B20', 'R70'] }, 0, { type: 'draw' });
    expect(s.drawn).toBe('R70');
    expect(viewFor(s, 0).kind === 'arcobaleno' && (viewFor(s, 0) as ArcobalenoState).drawn).toBe('R70');
    const other = viewFor(s, 1) as ArcobalenoState;
    expect(other.drawn).toBe(HIDDEN);
    expect(other.turn).toBe(2); // il posto 0 visto dal posto 1
    expect(JSON.stringify(other).includes('"R70"')).toBe(false);
  });
});
