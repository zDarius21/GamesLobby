import { mulberry32 } from '@/features/game/engine/rng';
import { HIDDEN, viewFor } from '../engine/views';
import {
  canSwapSeven,
  createTrickGame,
  findTresetteAccusi,
  legalMoves,
  nextHand,
  playCard,
  resolveTrick,
  swapSeven,
  trickOutcome,
  TrickState,
} from '../engine/trick';
import { chooseTrickCard } from '../engine/trickAi';
import { AI_LEVELS } from '../engine/deck';
import {
  evaluate,
  createPokerGame,
  handsToNextBlinds,
  nextPokerHand,
  normalizeBlinds,
  pokerAct,
  PokerState,
  smallBlindAt,
} from '../engine/poker';
import { choosePokerAction } from '../engine/pokerAi';
import { analyzeMeld, createScala40Game, nextScala40Hand, Scala40State } from '../engine/scala40';
import { scala40AiDraw, scala40AiPlay } from '../engine/scala40Ai';
import { applyScopaMove, captureOptions, createScopaGame, findAccusi, isAccuso, nextScopaHand, ScopaState } from '../engine/scopa';
import { chooseScopaMove } from '../engine/scopaAi';

describe('scopa accusa', () => {
  it('riconosce gli accusi', () => {
    expect(isAccuso('1D', '1C')).toBe(true);
    expect(isAccuso('2D', '3D')).toBe(true);
    expect(isAccuso('2D', '3C')).toBe(false);
    expect(isAccuso('4D', '4C')).toBe(false);
    // asso, due e tre dello stesso seme: 3 accusi
    expect(findAccusi([['1D', '2D', '3D']])).toHaveLength(3);
    expect(findAccusi([['1D', '1C', '2D']])).toHaveLength(2);
  });

  it("l'asso prende tutto, tranne se in tavola c'è un asso", () => {
    expect(captureOptions(['5D', '7C', '10S'], '1B', true)).toEqual([['5D', '7C', '10S']]);
    expect(captureOptions(['5D', '1C', '10S'], '1B', true)).toEqual([['1C']]);
    expect(captureOptions([], '1B', true)).toEqual([]);
  });

  it("l'accusa vale solo con una presa nella stessa mano", () => {
    const base = createScopaGame('scopa-accusa', 1);
    const s: ScopaState = {
      ...base,
      hands: [
        ['1D', '1C', '9B'],
        ['4S', '5S', '6S'],
      ],
      stock: ['8D', '8C', '8B', '8S', '9D', '9C'],
      table: ['9S', '10D', '10C', '7B'],
      turn: 0,
      accusi: [0, 0],
      lastAccusi: findAccusi([
        ['1D', '1C', '9B'],
        ['4S', '5S', '6S'],
      ]),
    };
    expect(s.lastAccusi).toHaveLength(1);
    // l'asso prende: l'accusa è convalidata
    let t = applyScopaMove(s, 0, { card: '1D', take: ['9S', '10D', '10C', '7B'] });
    expect(t.accusi).toEqual([3, 0]);
    expect(t.lastMove?.accusiPoints).toBe(3);
    // una seconda presa nella stessa mano non la conta di nuovo
    t = applyScopaMove(t, 1, { card: '4S', take: [] });
    t = applyScopaMove(t, 0, { card: '1C', take: ['4S'] });
    expect(t.accusi).toEqual([3, 0]);
    expect(t.lastMove?.accusiPoints).toBeUndefined();

    // senza nessuna presa in quella mano, alla distribuzione successiva l'accusa è persa
    let u: ScopaState = {
      ...base,
      hands: [['9B'], ['4S']],
      stock: ['8D', '8C', '8S', '9D', '9C', '5B'],
      table: ['10D', '10C', '8B'],
      turn: 0,
      accusi: [0, 0],
      lastAccusi: [{ player: 0, cards: ['1D', '1C'], valid: false }],
    };
    u = applyScopaMove(u, 0, { card: '9B', take: [] });
    u = applyScopaMove(u, 1, { card: '4S', take: [] });
    expect(u.hands[0]).toHaveLength(3);
    expect(u.accusi).toEqual([0, 0]);
    expect(u.lastAccusi).toEqual([]);
  });

  it('online gli accusi degli altri si annunciano senza le carte', () => {
    const s: ScopaState = {
      ...createScopaGame('scopa-accusa', 1),
      lastAccusi: [
        { player: 0, cards: ['1D', '1C'], valid: false },
        { player: 1, cards: ['2B', '3B'], valid: false },
      ],
    };
    const v = viewFor(s, 0) as ScopaState;
    expect(v.lastAccusi[0].cards).toEqual(['1D', '1C']);
    expect(v.lastAccusi[1].cards).toEqual([HIDDEN, HIDDEN]);
  });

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

describe('scala 40', () => {
  it('valida tris e scale', () => {
    expect(analyzeMeld(['7H0', '7D0', '7C0'])?.value).toBe(21);
    expect(analyzeMeld(['7H0', '7H1', '7C0'])).toBeNull();
    expect(analyzeMeld(['1H0', '2H0', '3H0'])?.value).toBe(6);
    expect(analyzeMeld(['12H0', '13H0', '1H0'])?.value).toBe(31);
    expect(analyzeMeld(['5S0', '0X0', '7S0'])?.cards).toEqual(['5S0', '0X0', '7S0']);
    expect(analyzeMeld(['5S0', '0X0', '0X1'])).toBeNull();
    expect(analyzeMeld(['13S0', '1S0', '2S0'])).toBeNull();
  });

  it('partite complete tra computer', () => {
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 4; seed++) {
        let s: Scala40State = createScala40Game(seed);
        const rng = mulberry32(seed);
        let guard = 0;
        while (s.phase !== 'gameOver' && guard++ < 20000) {
          if (s.phase === 'handOver') s = nextScala40Hand(s);
          else if (s.phase === 'draw') s = scala40AiDraw(s, s.turn, level);
          else s = scala40AiPlay(s, s.turn, level, rng);
          const total = s.hands.flat().length + s.stock.length + s.discard.length + s.melds.flatMap((m) => m.cards).length;
          if (s.phase !== 'handOver' && s.phase !== 'gameOver') expect(total).toBe(108);
          for (const m of s.melds) expect(analyzeMeld(m.cards)).not.toBeNull();
        }
        expect(s.phase).toBe('gameOver');
      }
  });
});

describe("texas hold'em", () => {
  it('valuta le mani', () => {
    const e = (c: string[]) => evaluate(c);
    expect(e(['1S0', '13S0', '12S0', '11S0', '10S0', '2H0', '3D0']).cat).toBe(9);
    expect(e(['5S0', '5H0', '5D0', '9C0', '9H0', '2H0', '3D0']).cat).toBe(6);
    expect(e(['1S0', '2H0', '3D0', '4C0', '5S0', '9H0', '13D0']).cat).toBe(4);
    expect(e(['2S0', '2H0', '9D0', '9C0', '13S0', '4H0', '5D0']).score).toBeGreaterThan(
      e(['2S0', '2H0', '8D0', '8C0', '13S0', '4H0', '5D0']).score,
    );
  });

  it('le fiches si conservano e la partita finisce', () => {
    for (const level of AI_LEVELS) {
      let s: PokerState = createPokerGame(level.length * 17);
      const rng = mulberry32(42);
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 20000) {
        if (s.phase === 'handOver') s = nextPokerHand(s);
        else {
          let a = choosePokerAction(s, s.turn, level, rng);
          try {
            s = pokerAct(s, s.turn, a);
          } catch {
            a = { type: 'call' };
            s = pokerAct(s, s.turn, a);
          }
        }
        const chips = s.players.reduce((x, p) => x + p.chips + (s.phase === 'betting' ? p.total : 0), 0);
        expect(chips).toBe(4000);
      }
      expect(s.phase).toBe('gameOver');
    }
  });

  it('fiches iniziali a scelta, con i bui in proporzione', () => {
    const s = createPokerGame(7, 5000);
    expect(s.startChips).toBe(5000);
    expect(s.target).toBe(20000);
    expect(s.smallBlind).toBe(50);
    expect(s.bigBlind).toBe(100);
    expect(s.players.reduce((x, p) => x + p.chips + p.total, 0)).toBe(20000);
    expect(createPokerGame(7, 500).bigBlind).toBe(10);
    expect(createPokerGame(7).bigBlind).toBe(20);
    // una cifra non prevista torna a 1000
    expect(createPokerGame(7, 1234).startChips).toBe(1000);
  });

  it('bui iniziali, aumento e ogni quante mani a scelta', () => {
    let s = createPokerGame(7, 1000, { blindStart: 20, blindIncrease: 100, blindEvery: 3 });
    expect(s.blinds).toEqual({ start: 20, increase: 100, every: 3 });
    expect([s.smallBlind, s.bigBlind]).toEqual([20, 40]);
    expect(handsToNextBlinds(s)).toBe(3);
    // si gioca lasciando sempre: i bui raddoppiano alla 4ª e alla 7ª mano
    const blindsAt: Record<number, number> = {};
    let guard = 0;
    while (s.handNo < 7 && s.phase !== 'gameOver' && guard++ < 500) {
      blindsAt[s.handNo] = s.smallBlind;
      if (s.phase === 'handOver') s = nextPokerHand(s);
      else s = pokerAct(s, s.turn, { type: s.currentBet > s.players[s.turn].bet ? 'fold' : 'check' });
    }
    blindsAt[s.handNo] = s.smallBlind;
    expect(blindsAt[3]).toBe(20);
    expect(blindsAt[4]).toBe(40);
    expect(blindsAt[7]).toBe(80);

    // bui fissi
    const fixed = createPokerGame(7, 1000, { blindIncrease: 0 });
    expect(handsToNextBlinds(fixed)).toBeNull();
    expect(smallBlindAt(10, fixed.blinds!)).toBe(10);
    // aumenti piccoli: crescono sempre almeno di 1
    const b = normalizeBlinds(500, { blindStart: 3, blindIncrease: 25 });
    expect(b.start).toBe(3);
    const seq = [0, 1, 2, 3, 4, 5].map((l) => smallBlindAt(l, b));
    for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThan(seq[i - 1]);
    // valori non previsti tornano ai predefiniti (1% delle fiches, +50% ogni 6 mani)
    expect(normalizeBlinds(1000, { blindStart: 33, blindIncrease: 7, blindEvery: 4 })).toEqual({ start: 10, increase: 50, every: 6 });
    // mai oltre metà delle fiches in gioco
    expect(smallBlindAt(40, { start: 10, increase: 100, every: 1 }, 4000)).toBe(2000);
  });
});

describe('151', () => {
  it('partite complete: si arriva a 151 e le accuse valgono 20 o 40', () => {
    let sawMarriage = false;
    for (const level of AI_LEVELS)
      for (let seed = 1; seed <= 4; seed++) {
        let s: TrickState = createTrickGame('centocinquantuno', seed);
        expect(s.hands[0]).toHaveLength(5);
        const rng = mulberry32(seed);
        let guard = 0;
        while (s.phase !== 'gameOver' && guard++ < 5000) {
          if (s.phase === 'handOver') s = nextHand(s);
          else if (s.phase === 'trickDone') s = resolveTrick(s);
          else s = playCard(s, s.turn, chooseTrickCard(s, s.turn, level, rng));
          for (const m of s.lastMarriages ?? []) {
            sawMarriage = true;
            expect(m.points).toBe(s.trump && m.suit === s.trump.slice(-1) ? 40 : 20);
          }
        }
        expect(s.phase).toBe('gameOver');
        expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(151);
      }
    expect(sawMarriage).toBe(true);
  });

  it('si può scambiare il 7 di briscola con la briscola scoperta', () => {
    const base = createTrickGame('centocinquantuno', 3);
    const su = base.trump!.slice(-1);
    const seven = `7${su}`;
    const faceUp = base.trump === seven ? `1${su}` : base.trump!;
    // metto il 7 in mano a chi è di turno e la briscola scoperta (diversa dal 7) sotto il mazzo
    const others = base.hands.flat().concat(base.stock).filter((c) => c !== seven && c !== faceUp);
    const p = base.turn;
    const hands = base.hands.map((_, i) => (i === p ? [seven, ...others.slice(0, 4)] : others.slice(4, 9)));
    let s: TrickState = { ...base, hands, stock: [...others.slice(9), faceUp], trump: faceUp };
    expect(canSwapSeven(s, p)).toBe(true);
    expect(canSwapSeven(s, 1 - p)).toBe(false);
    s = swapSeven(s, p);
    expect(s.hands[p]).toContain(faceUp);
    expect(s.hands[p]).not.toContain(seven);
    expect(s.trump).toBe(seven);
    expect(s.stock[s.stock.length - 1]).toBe(seven);
    expect(canSwapSeven(s, p)).toBe(false);
    // all'ultima pescata non si può
    const last: TrickState = { ...s, hands, trump: faceUp, stock: [others[9], faceUp] };
    expect(canSwapSeven(last, p)).toBe(false);
  });

  it('a mazzo finito bisogna rispondere al seme, altrimenti giocare briscola', () => {
    const base = createTrickGame('centocinquantuno', 5);
    const su = base.trump!.slice(-1);
    const other = ['B', 'C', 'D', 'S'].filter((x) => x !== su);
    const s0: TrickState = { ...base, stock: [], leader: 0, turn: 1, trick: [{ player: 0, card: `1${other[0]}` }] };
    // ha il seme: deve rispondere
    let s: TrickState = { ...s0, hands: [[], [`2${other[0]}`, `3${su}`, `4${other[1]}`]] };
    expect(legalMoves(s, 1)).toEqual([`2${other[0]}`]);
    // non ha il seme ma ha briscola: deve giocare briscola
    s = { ...s0, hands: [[], [`3${su}`, `5${su}`, `4${other[1]}`]] };
    expect(legalMoves(s, 1)).toEqual([`3${su}`, `5${su}`]);
    // né seme né briscola: qualsiasi carta
    s = { ...s0, hands: [[], [`4${other[1]}`, `6${other[2]}`]] };
    expect(legalMoves(s, 1)).toEqual([`4${other[1]}`, `6${other[2]}`]);
    // con il mazzo ancora pieno nessun obbligo
    s = { ...s0, stock: base.stock, hands: [[], [`2${other[0]}`, `3${su}`]] };
    expect(legalMoves(s, 1)).toHaveLength(2);
  });

  it("un'accusa già nella distribuzione viene rilevata subito", () => {
    // cerco una distribuzione in cui qualcuno riceve Re e Cavallo dello stesso seme
    let found = false;
    for (let seed = 1; seed <= 200 && !found; seed++) {
      const s = createTrickGame('centocinquantuno', seed);
      s.hands.forEach((hand, player) => {
        for (const su of ['B', 'C', 'D', 'S']) {
          if (hand.includes(`10${su}`) && hand.includes(`9${su}`)) {
            found = true;
            expect(s.marriages).toContainEqual({ player, suit: su, points: s.trump!.endsWith(su) ? 40 : 20 });
            expect(s.lastMarriages).toContainEqual({ player, suit: su, points: s.trump!.endsWith(su) ? 40 : 20 });
          }
        }
      });
    }
    expect(found).toBe(true);
  });
});

describe('Tresette: accusi', () => {
  it('riconosce napoletane, tris e quattro', () => {
    expect(findTresetteAccusi(['1C', '2C', '3C', '5B'], 0)).toEqual([{ player: 0, kind: 'napoletana', cards: ['1C', '2C', '3C'], points: 3 }]);
    expect(findTresetteAccusi(['3B', '3C', '3D', '7S'], 1)).toEqual([{ player: 1, kind: 'tris', cards: ['3B', '3C', '3D'], points: 3 }]);
    expect(findTresetteAccusi(['1B', '1C', '1D', '1S'], 2)).toEqual([{ player: 2, kind: 'poker', cards: ['1B', '1C', '1D', '1S'], points: 4 }]);
    expect(findTresetteAccusi(['1B', '2B', '4B', '3C'], 0)).toEqual([]);
  });

  it('gli accusi si sommano ai punti della coppia a fine smazzata', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s: TrickState = createTrickGame('tresette', seed);
      const accusi = s.accusi ?? [];
      const rng = mulberry32(seed);
      let guard = 0;
      while (s.phase === 'playing' || s.phase === 'trickDone') {
        if (guard++ > 500) throw new Error('loop');
        s = s.phase === 'trickDone' ? resolveTrick(s) : playCard(s, s.turn, chooseTrickCard(s, s.turn, 'medium', rng));
      }
      const h = s.lastHand!;
      const expected = [0, 1].map((t) => accusi.filter((a) => a.player % 2 === t).reduce((x, a) => x + a.points, 0));
      expect(h.accuse).toEqual(expected);
      expect(h.points).toEqual(h.raw.map((r, t) => Math.floor(r / 3) + (t === h.lastTrickTeam ? 1 : 0) + expected[t]));
      if (accusi.length) checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('varianti con numero di giocatori diverso', () => {
  const play = (game: 'briscola' | 'tresette' | 'tresette-perdere', players: number, seed: number, level: 'easy' | 'medium' | 'hard') => {
    let s: TrickState = createTrickGame(game, seed, players);
    const rng = mulberry32(seed);
    let guard = 0;
    while ((s.phase === 'playing' || s.phase === 'trickDone') && guard++ < 1000) {
      s = s.phase === 'trickDone' ? resolveTrick(s) : playCard(s, s.turn, chooseTrickCard(s, s.turn, level, rng));
    }
    return s;
  };

  it('Briscola in 4: 3 carte a testa, si pesca in 4 e le coppie si dividono 120 punti', () => {
    for (const level of ['easy', 'medium'] as const)
      for (let seed = 1; seed <= 4; seed++) {
        const start = createTrickGame('briscola', seed, 4);
        expect(start.numPlayers).toBe(4);
        expect(start.hands.map((h) => h.length)).toEqual([3, 3, 3, 3]);
        expect(start.stock).toHaveLength(28);
        expect(start.scores).toHaveLength(2);
        const s = play('briscola', 4, seed, level);
        expect(s.phase).toBe('gameOver');
        expect(s.lastHand!.points).toHaveLength(2);
        expect(s.lastHand!.points[0] + s.lastHand!.points[1]).toBe(120);
      }
    // anche il difficile gioca mosse valide
    expect(play('briscola', 4, 9, 'hard').phase).toBe('gameOver');
  });

  it('Tresette in 2: 10 carte, 20 nel mazzo, si risponde al seme e si fanno 11 punti (più gli accusi)', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const start = createTrickGame('tresette', seed, 2);
      expect(start.hands.map((h) => h.length)).toEqual([10, 10]);
      expect(start.stock).toHaveLength(20);
      expect(start.trump).toBeNull();
      const s = play('tresette', 2, seed, 'medium');
      expect(s.captured.flat()).toHaveLength(40);
      const acc = s.lastHand!.accuse!;
      expect(s.lastHand!.points[0] + s.lastHand!.points[1]).toBe(11 + acc[0] + acc[1]);
    }
    expect(play('tresette', 2, 9, 'hard').captured.flat()).toHaveLength(40);
  });

  it('Tresette in 2: chi non ha il seme può giocare altro, chi ce l\'ha deve rispondere', () => {
    const base = createTrickGame('tresette', 3, 2);
    const s: TrickState = { ...base, turn: 1, trick: [{ player: 0, card: '5C' }], hands: [base.hands[0], ['2C', '3D', '4S']] };
    expect(legalMoves(s, 1)).toEqual(['2C']);
    const t: TrickState = { ...s, hands: [base.hands[0], ['3D', '4S']] };
    expect(legalMoves(t, 1)).toEqual(['3D', '4S']);
  });

  it('Tresette a perdere in 2: ognuno per sé, 21 punti a smazzata o cappotto', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const s = play('tresette-perdere', 2, seed, 'medium');
      expect(s.scores).toHaveLength(2);
      const pts = s.lastHand!.points;
      if (s.lastHand!.cappotto === null) expect(pts[0] + pts[1]).toBe(21);
      else expect(pts[s.lastHand!.cappotto]).toBe(0);
    }
    expect(play('tresette-perdere', 2, 9, 'hard').scores).toHaveLength(2);
  });
});

describe('Tresette in 2: carte pescate mostrate', () => {
  it("ogni carta pescata è mostrata e resta nota finché non viene giocata", () => {
    let s: TrickState = createTrickGame('tresette-perdere', 5, 2);
    const rng = mulberry32(5);
    let draws = 0;
    let guard = 0;
    while ((s.phase === 'playing' || s.phase === 'trickDone') && guard++ < 500) {
      if (s.phase === 'trickDone') {
        const stockBefore = s.stock.length;
        s = resolveTrick(s);
        if (stockBefore > 0) {
          draws++;
          expect(s.lastDraws).toHaveLength(2);
          // chi ha preso pesca per primo
          expect(s.lastDraws![0].player).toBe(s.lastTrickWinner);
          for (const d of s.lastDraws!) {
            expect(s.hands[d.player]).toContain(d.card);
            expect(s.shown![d.player]).toContain(d.card);
          }
        } else expect(s.lastDraws).toBeNull();
      } else s = playCard(s, s.turn, chooseTrickCard(s, s.turn, 'medium', rng));
      // le carte mostrate sono sempre ancora in mano
      s.shown!.forEach((cards, p) => cards.forEach((c) => expect(s.hands[p]).toContain(c)));
    }
    expect(draws).toBe(10);
  });

  it('nella vista online le carte pescate dall\'avversario si vedono', () => {
    let s: TrickState = createTrickGame('tresette', 2, 2);
    const rng = mulberry32(2);
    while (s.phase !== 'trickDone') s = playCard(s, s.turn, chooseTrickCard(s, s.turn, 'medium', rng));
    s = resolveTrick(s);
    const v = viewFor(s, 0) as TrickState;
    const oppDraw = s.lastDraws!.find((d) => d.player === 1)!.card;
    expect(v.shown![1]).toContain(oppDraw);
    expect(v.hands[1]).not.toContain(oppDraw); // la mano resta coperta, la carta nota è in `shown`
  });
});

describe('Scopa: ultima presa', () => {
  it("ricorda l'ultima presa anche quando dopo si cala una carta", () => {
    let s = createScopaGame('scopa', 4);
    const rng = mulberry32(4);
    let lastSeen: unknown = null;
    for (let k = 0; k < 40 && s.phase === 'playing'; k++) {
      const m = chooseScopaMove(s, s.turn, 'medium', rng);
      const player = s.turn;
      s = applyScopaMove(s, player, m);
      if (m.take.length) {
        expect(s.lastCapture).toMatchObject({ card: m.card, take: m.take, player });
        lastSeen = s.lastCapture;
      } else if (s.phase === 'playing' && s.handNo === 1) {
        expect(s.lastCapture ?? null).toEqual(lastSeen);
      }
    }
    expect(lastSeen).not.toBeNull();
  });
});

describe('lunghezza della partita', () => {
  /** Gioca fino a fine partita (più smazzate) con il livello medio. */
  const playMatch = (s: TrickState, seed: number) => {
    const rng = mulberry32(seed);
    let guard = 0;
    while (s.phase !== 'gameOver' && guard++ < 20000) {
      if (s.phase === 'handOver') s = nextHand(s);
      else if (s.phase === 'trickDone') s = resolveTrick(s);
      else s = playCard(s, s.turn, chooseTrickCard(s, s.turn, 'medium', rng));
    }
    return s;
  };

  it('Briscola secca: una smazzata, come prima', () => {
    const s = createTrickGame('briscola', 5, 2);
    expect(s.matchWins).toBeUndefined();
    expect(playMatch(s, 5).handNo).toBe(1);
  });

  it('Briscola 2 su 3 e 3 su 5: finisce quando qualcuno vince abbastanza smazzate', () => {
    for (const [goal, players] of [
      [2, 2],
      [3, 2],
      [2, 4],
    ] as const) {
      for (let seed = 1; seed <= 4; seed++) {
        const start = createTrickGame('briscola', seed, players, goal);
        expect(start.matchWins).toBe(goal);
        expect(start.handWins).toEqual([0, 0]);
        const s = playMatch(start, seed);
        expect(s.phase).toBe('gameOver');
        const wins = s.handWins!;
        expect(Math.max(...wins)).toBe(goal);
        expect(Math.min(...wins)).toBeLessThan(goal);
        expect(s.handNo).toBeGreaterThanOrEqual(goal);
        expect(trickOutcome(s)).toBe(wins[0] === goal ? 'won' : 'lost');
      }
    }
  });

  it('Briscola a più smazzate: un 60 a 60 non conta', () => {
    const s = createTrickGame('briscola', 1, 2, 2);
    const done = playMatch({ ...s, handWins: [1, 1] }, 1);
    expect(Math.max(...done.handWins!)).toBe(2);
  });

  it('Tresette e Tresette a perdere ai 31', () => {
    for (const game of ['tresette', 'tresette-perdere'] as const) {
      expect(createTrickGame(game, 1).target).toBe(21);
      expect(createTrickGame(game, 1, undefined, 50).target).toBe(21); // valore non previsto: predefinito
      const s = playMatch(createTrickGame(game, 2, 2, 31), 2);
      expect(s.target).toBe(31);
      expect(s.phase).toBe('gameOver');
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(31);
    }
  });
});
