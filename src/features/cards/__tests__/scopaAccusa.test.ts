/**
 * Scopa accusa: accusi annunciati coperti agli avversari, in attesa, validi solo con una presa nella mano.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import { AI_LEVELS } from '../engine/deck';
import {
  Accuso,
  ACCUSO_POINTS,
  applyScopaMove,
  createScopaGame,
  findAccusi,
  nextScopaHand,
  scoreHand,
  ScopaState,
} from '../engine/scopa';
import { chooseScopaMove } from '../engine/scopaAi';
import { captureOptions, legalScopaMoves, ScopaMove } from '../engine/scopa';
import { HIDDEN, viewFor } from '../engine/views';

/** Stato di Scopa accusa preparato a mano (giocatore 0 di turno, nessun punto). */
function prepared(over: Partial<ScopaState>): ScopaState {
  const base = createScopaGame('scopa-accusa', 1);
  const hands = over.hands ?? [[], []];
  const pendingAccusi = over.pendingAccusi ?? findAccusi(hands);
  return {
    ...base,
    stock: [],
    table: [],
    captured: [[], []],
    scope: [0, 0],
    accusi: [0, 0],
    lastAccusi: [],
    lastTaker: null,
    lastMove: null,
    lastCapture: null,
    turn: 0,
    dealer: 1,
    scores: [0, 0],
    ...over,
    hands,
    pendingAccusi,
    accusing: over.accusing ?? [0, 1].map((p) => pendingAccusi.some((a) => a.player === p)),
  };
}

describe('Scopa accusa: accusi in attesa', () => {
  it('alla distribuzione gli accusi si annunciano e restano in attesa: 0 punti', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = createScopaGame('scopa-accusa', seed);
      const expected = findAccusi(s.hands);
      expect(s.pendingAccusi).toEqual(expected);
      expect(s.accusing).toEqual([0, 1].map((p) => expected.some((a) => a.player === p)));
      expect(s.accusi).toEqual([0, 0]);
      expect(s.lastAccusi).toEqual([]);
      if (expected.length) checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('alla prima presa si convalidano tutti insieme (anche più accusi)', () => {
    const s = prepared({
      hands: [
        ['1D', '2D', '3D'],
        ['5C', '6C', '9C'],
      ],
      table: ['3C', '9S'],
      stock: ['4B', '5B', '6B', '7B', '8B', '9B'],
    });
    expect(s.pendingAccusi).toHaveLength(3); // A-2, A-3, 2-3 di denari
    const after = applyScopaMove(s, 0, { card: '3D', take: ['3C'] });
    expect(after.accusi).toEqual([3 * ACCUSO_POINTS, 0]);
    expect(after.lastAccusi).toHaveLength(3);
    expect(after.pendingAccusi).toEqual([]);
    expect(after.accusing).toEqual([false, false]);
    expect(after.lastMove!.accusi).toHaveLength(3);
    // l'avversario non prende: niente cambia; alla presa dopo non si contano di nuovo
    const s2 = applyScopaMove(after, 1, { card: '5C', take: [] });
    const s3 = applyScopaMove(s2, 0, { card: '1D', take: ['9S', '5C'] });
    expect(s3.accusi).toEqual([9, 0]);
    expect(s3.lastMove!.accusi).toBeUndefined();
  });

  it("convalida anche la presa di tutta la tavola con l'asso", () => {
    const s = prepared({
      hands: [
        ['1D', '1C', '8B'],
        ['5C', '6C', '9C'],
      ],
      table: ['5D', '7S'],
      stock: ['4B', '5B', '6B', '7B', '8S', '9B'],
    });
    const after = applyScopaMove(s, 0, { card: '1D', take: ['5D', '7S'] });
    expect(after.lastMove!.aceSweep).toBe(true);
    expect(after.accusi).toEqual([ACCUSO_POINTS, 0]);
    expect(after.lastMove!.accusi).toEqual([{ player: 0, cards: ['1D', '1C'] }]);
  });

  it('senza prese, alla distribuzione successiva sono persi', () => {
    const s = prepared({
      hands: [['2D'], []],
      pendingAccusi: [{ player: 0, cards: ['1D', '2D'] }],
      table: ['10S'],
      stock: ['4B', '5B', '6B', '7B', '8B', '9B'],
    });
    const after = applyScopaMove(s, 0, { card: '2D', take: [] });
    expect(after.hands.every((h) => h.length === 3)).toBe(true);
    expect(after.pendingAccusi).toEqual([]); // le carte nuove non hanno accusi
    expect(after.accusing).toEqual([false, false]);
    expect(after.accusi).toEqual([0, 0]);
  });

  it("ultima mano senza prese: persi anche se a fine smazzata arrivano gli avanzi della tavola", () => {
    const s = prepared({
      hands: [['2D'], []],
      pendingAccusi: [{ player: 0, cards: ['1D', '2D'] }],
      table: ['10S'],
      captured: [['4B', '6C'], ['5S']],
      lastTaker: 0,
    });
    const end = applyScopaMove(s, 0, { card: '2D', take: [] });
    expect(end.phase).not.toBe('playing');
    expect(end.captured[0]).toEqual(expect.arrayContaining(['10S', '2D'])); // gli avanzi vanno a chi aveva gli accusi
    expect(end.accusi).toEqual([0, 0]);
    expect(end.lastHand!.accusi).toEqual([0, 0]);
    expect(end.pendingAccusi).toEqual([]);
  });

  it('a fine smazzata contano solo i convalidati', () => {
    const s = prepared({
      hands: [['9B'], ['8S']],
      accusi: [ACCUSO_POINTS, 0],
      lastAccusi: [{ player: 0, cards: ['2C', '3C'] }],
      pendingAccusi: [{ player: 1, cards: ['1S', '1B'] }],
      table: ['5C'],
      captured: [['2C', '3C', '7D'], ['4D']],
      lastTaker: 0,
    });
    const s1 = applyScopaMove(s, 0, { card: '9B', take: [] });
    const end = applyScopaMove(s1, 1, { card: '8S', take: [] });
    expect(end.lastHand!.accusi).toEqual([ACCUSO_POINTS, 0]);
    expect(end.lastHand).toEqual(scoreHand(end.captured, end.scope, [ACCUSO_POINTS, 0]));
    expect(end.scores).toEqual(end.lastHand!.points);
  });

  it('uno stato salvato prima di questa regola (senza i campi nuovi) si legge e si continua', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const fresh = createScopaGame('scopa-accusa', seed);
      // stato vecchio: accusi della distribuzione già contati e mostrati in lastAccusi, niente campi nuovi
      const old = { ...fresh, lastAccusi: findAccusi(fresh.hands) } as ScopaState;
      old.accusi = [0, 1].map((t) => old.lastAccusi.filter((a) => a.player % 2 === t).length * ACCUSO_POINTS);
      delete old.pendingAccusi;
      delete old.accusing;
      const counted = [...old.accusi];

      for (let seat = 0; seat < 2; seat++) expect(() => viewFor(old, seat)).not.toThrow();
      let s = old;
      const rng = mulberry32(seed);
      // si gioca la mano vecchia fino alla distribuzione successiva: i punti già contati restano, niente in attesa
      do {
        s = applyScopaMove(s, s.turn, chooseScopaMove(s, s.turn, 'medium', rng));
      } while (s.phase === 'playing' && !s.hands.every((h) => h.length === 3));
      expect(s.phase).toBe('playing');
      expect(s.accusi).toEqual(counted);
      // dalla distribuzione successiva vale la regola nuova
      expect(s.pendingAccusi).toEqual(findAccusi(s.hands));
      expect(s.lastAccusi).toEqual([]);
    }
  });
});

describe('Scopa accusa: viste online', () => {
  it('mai le carte né il numero degli accusi in attesa degli avversari; il flag sì, le carte dopo la convalida', () => {
    let pendingSeen = 0;
    let validatedSeen = 0;
    for (let seed = 1; seed <= 25; seed++) {
      let s = createScopaGame('scopa-accusa', seed);
      const rng = mulberry32(seed);
      while (s.phase !== 'gameOver') {
        if (s.phase === 'handOver') {
          s = nextScopaHand(s);
          continue;
        }
        for (let seat = 0; seat < 2; seat++) {
          const v = viewFor(s, seat) as ScopaState;
          const opp = 1 - seat;
          const oppPending = (s.pendingAccusi ?? []).filter((a) => a.player === opp);
          // i miei in attesa con le carte; degli altri nessuno
          expect(v.pendingAccusi).toEqual((s.pendingAccusi ?? []).filter((a) => a.player === seat).map((a) => ({ ...a, player: 0 })));
          // solo il flag
          expect(v.accusing).toEqual([seat, opp].map((p) => !!s.accusing?.[p]));
          // nel campo letto dalle app vecchie: convalidati + i miei in attesa, mai quelli in attesa dell'avversario
          const oldField = v.lastAccusi.filter((a) => a.player === 1);
          expect(oldField).toEqual((s.lastAccusi ?? []).filter((a) => a.player === opp).map((a) => ({ ...a, player: 1 })));
          // le carte dell'accuso in attesa dell'avversario sono nella sua mano: non compaiono da nessuna parte
          const json = JSON.stringify(v);
          for (const a of oppPending) {
            for (const c of a.cards) {
              if (s.hands[opp].includes(c)) expect(json.includes(`"${c}"`)).toBe(false);
            }
          }
          if (oppPending.length) {
            pendingSeen++;
            expect(v.hands[1].every((c) => c === HIDDEN)).toBe(true);
          }
          // convalidati: le carte li vedono tutti, nella mossa che li ha convalidati
          if (s.lastMove?.accusi?.length) {
            validatedSeen++;
            const rel = (p: number) => (p - seat + 2) % 2;
            expect(v.lastMove!.accusi).toEqual(s.lastMove.accusi.map((a: Accuso) => ({ ...a, player: rel(a.player) })));
          }
        }
        s = applyScopaMove(s, s.turn, chooseScopaMove(s, s.turn, 'medium', rng));
      }
    }
    expect(pendingSeen).toBeGreaterThan(10);
    expect(validatedSeen).toBeGreaterThan(10);
  });
});

describe('Scopa accusa: partite complete tra computer', () => {
  beforeAll(() => {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
  });
  afterAll(() => jest.restoreAllMocks());

  it.each(AI_LEVELS)('livello %s: finiscono e i punteggi tornano', (level) => {
    for (let seed = 1; seed <= (level === 'hard' ? 2 : 4); seed++) {
      let s = createScopaGame('scopa-accusa', seed);
      const rng = mulberry32(seed + 100);
      let validated = [0, 0];
      let total = [0, 0];
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 5000) {
        const p = s.turn;
        const m = chooseScopaMove(s, p, level, rng);
        const pendingBefore = (s.pendingAccusi ?? []).filter((a) => a.player === p).length;
        s = applyScopaMove(s, p, m);
        const got = s.lastMove!.accusi?.length ?? 0;
        // si convalida solo con una presa, e allora tutti gli accusi in attesa di chi prende
        expect(got).toBe(m.take.length ? pendingBefore : 0);
        validated[p % 2] += got * ACCUSO_POINTS;
        if (s.phase !== 'playing') {
          expect(s.captured[0].length + s.captured[1].length).toBe(40);
          expect(s.lastHand!.accusi).toEqual(validated);
          expect(s.lastHand).toEqual(scoreHand(s.captured, s.scope, validated));
          total = total.map((v, i) => v + s.lastHand!.points[i]);
          expect(s.scores).toEqual(total);
          validated = [0, 0];
          if (s.phase === 'handOver') s = nextScopaHand(s);
        }
      }
      expect(s.phase).toBe('gameOver');
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(21);
      expect(s.scores[0]).not.toBe(s.scores[1]);
    }
  });
});

describe('Scopa accusa: computer', () => {
  beforeAll(() => {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
  });
  afterAll(() => jest.restoreAllMocks());

  it("non usa le carte né il numero degli accusi in attesa dell'avversario, solo il fatto che accusa", () => {
    let compared = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = createScopaGame('scopa-accusa', seed);
      const ai = s.turn;
      const opp = 1 - ai;
      // stessa partita, ma l'avversario annuncia accusi diversi (carte e numero) o nessuno
      const variants: Accuso[][] = [
        [{ player: opp, cards: ['1S', '2S'] }],
        [
          { player: opp, cards: ['1B', '1C'] },
          { player: opp, cards: ['2B', '3B'] },
        ],
      ];
      const mine = (s.pendingAccusi ?? []).filter((a) => a.player === ai);
      for (const level of AI_LEVELS) {
        const moves = variants.map((v) => {
          const st: ScopaState = { ...s, pendingAccusi: [...mine, ...v], accusing: [0, 1].map((p) => p === opp || mine.length > 0) };
          return chooseScopaMove(st, ai, level, mulberry32(seed));
        });
        expect(moves[1]).toEqual(moves[0]);
        compared++;
      }
    }
    expect(compared).toBe(120);
  });

  it('con accusi in attesa dà valore alla presa che li convalida (medio e difficile)', () => {
    // Prendere il 2 lascia in tavola solo il 3 (rischio di scopa): senza accusi il computer cala il 9;
    // con un accuso in attesa prende, perché la presa gli vale 3 punti.
    const base = prepared({
      hands: [
        ['2B', '9S', '8S'],
        ['5C', '6C', '10C'],
      ],
      table: ['2C', '3D'],
      stock: ['4B', '5B', '6B', '7B', '8B', '10B'],
      pendingAccusi: [],
    });
    const withAccuso: ScopaState = { ...base, pendingAccusi: [{ player: 0, cards: ['1B', '2B'] }], accusing: [true, false] };
    expect(chooseScopaMove(base, 0, 'medium', mulberry32(1)).take).toEqual([]);
    expect(chooseScopaMove(withAccuso, 0, 'medium', mulberry32(1))).toEqual({ card: '2B', take: ['2C'] });
    expect(chooseScopaMove(withAccuso, 0, 'hard', mulberry32(1))).toEqual({ card: '2B', take: ['2C'] });
  });

  it("se l'avversario accusa, il medio evita di lasciargli prese facili", () => {
    // Stesse posizioni con e senza l'annuncio dell'avversario: quando la scelta cambia, la tavola lasciata
    // all'avversario si prende con meno valori di carta (o è vuota).
    let changed = 0;
    for (let seed = 1; seed <= 400; seed++) {
      let s = createScopaGame('scopa-accusa', seed);
      const rng = mulberry32(seed);
      for (let k = 0; k < (seed % 5) && s.phase === 'playing'; k++) s = applyScopaMove(s, s.turn, chooseScopaMove(s, s.turn, 'easy', rng));
      if (s.phase !== 'playing') continue;
      const p = s.turn;
      const opp = 1 - p;
      const mine = (s.pendingAccusi ?? []).filter((a) => a.player === p);
      const quiet: ScopaState = { ...s, pendingAccusi: mine, accusing: [0, 1].map((q) => q === p && mine.length > 0) };
      const loud: ScopaState = {
        ...quiet,
        pendingAccusi: [...mine, { player: opp, cards: ['1S', '1B'] }],
        accusing: quiet.accusing!.map((v, q) => v || q === opp),
      };
      const a = chooseScopaMove(quiet, p, 'medium', mulberry32(1));
      const b = chooseScopaMove(loud, p, 'medium', mulberry32(1));
      if (a.card === b.card && a.take.join() === b.take.join()) continue;
      changed++;
      expect(capturableRanks(tableAfter(s, b))).toBeLessThanOrEqual(capturableRanks(tableAfter(s, a)));
    }
    expect(changed).toBeGreaterThan(0);
  });
});

/** Il giocatore di turno ha almeno una presa possibile. */
function legalTakes(s: ScopaState): boolean {
  return legalScopaMoves(s, s.turn).some((m) => m.take.length > 0);
}

/** Tavola dopo una mossa. */
function tableAfter(s: ScopaState, m: ScopaMove) {
  return m.take.length ? s.table.filter((c) => !m.take.includes(c)) : [...s.table, m.card];
}

/** Quanti valori di carta (1–10) fanno una presa su questa tavola (con l'asso che piglia tutto). */
function capturableRanks(table: string[]): number {
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((r) => captureOptions(table, `${r}B`, true).length > 0).length;
}
