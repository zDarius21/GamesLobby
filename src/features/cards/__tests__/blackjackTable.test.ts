import { mulberry32 } from '@/features/game/engine/rng';
import { applyMove, autoStep, createCardState, needsAuto, outcomeFor } from '../engine/auto';
import {
  BJ_TABLE_MAX_ROUNDS,
  blackjackTableAct,
  BlackjackTableState,
  createBlackjackTable,
  waitingBets,
} from '../engine/blackjackTable';
import { HIDDEN, viewFor } from '../engine/views';

/** Fa avanzare la partita finché serve un passo automatico. */
function runAuto(s: BlackjackTableState, isBot: (seat: number) => boolean, max = 500): BlackjackTableState {
  let st = s;
  const rng = mulberry32(1);
  for (let i = 0; i < max && needsAuto(st, isBot); i++) st = autoStep(st, 'medium', rng) as BlackjackTableState;
  return st;
}

describe('Blackjack online: tavolo a più posti', () => {
  it('online si crea il tavolo, da soli la partita contro il banco', () => {
    expect(createCardState('blackjack', 1, 3).kind).toBe('bjtable');
    expect(createCardState('blackjack', 1).kind).toBe('blackjack');
    const t = createBlackjackTable(1, 3, 'medium', 5000);
    expect(t.seats).toHaveLength(3);
    expect(t.target).toBe(5000);
    expect(t.rules.hints).toBe(false);
  });

  it.each([2, 3, 4])('partite complete tra computer con %i posti: si arriva sempre in fondo', (n) => {
    for (const seed of [1, 2, 3]) {
      let s = createBlackjackTable(seed, n, 'medium', 2500);
      s = runAuto(s, () => true, 20000);
      expect(s.phase).toBe('gameOver');
      expect(s.handNo).toBeLessThanOrEqual(BJ_TABLE_MAX_ROUNDS);
      for (const x of s.seats) {
        expect(x.chips).toBeGreaterThanOrEqual(0);
        expect(x.chips % 5).toBe(0);
      }
      expect(s.scores).toEqual(s.seats.map((x) => x.chips));
      const over = s.handNo >= BJ_TABLE_MAX_ROUNDS || s.seats.every((x) => x.out) || s.scores.some((c) => c >= 2500);
      expect(over).toBe(true);
    }
  });

  it('i computer puntano solo per i loro posti: si aspetta la persona', () => {
    // posto 0 persona, 1 e 2 computer
    const isBot = (i: number) => i !== 0;
    let s = createBlackjackTable(7, 3);
    expect(needsAuto(s, isBot)).toBe(false); // il primo da aspettare è la persona
    s = blackjackTableAct(s, 0, { type: 'deal', bet: 100 });
    expect(s.seats[0].betPlaced).toBe(true);
    expect(waitingBets(s)).toEqual([1, 2]);
    s = runAuto(s, isBot);
    // i computer hanno puntato e si è distribuito: ora tocca alla persona (o il giro è già finito)
    expect(s.seats.every((x) => x.hands.length > 0)).toBe(true);
    if (s.phase === 'playing') expect(s.turn).toBe(0);
    if (s.phase === 'playing') {
      expect(() => blackjackTableAct(s, 1, { type: 'stand' })).toThrow();
      s = applyMove(s, 0, { kind: 'blackjack', action: { type: 'stand' } }) as BlackjackTableState;
      s = runAuto(s, isBot);
    }
    expect(s.phase === 'betting' || s.phase === 'gameOver').toBe(true);
    expect(s.seats[0].lastNet).not.toBeNull();
  });

  it('puntate fuori dai limiti o fuori turno vengono rifiutate', () => {
    const s = createBlackjackTable(3, 2);
    expect(() => blackjackTableAct(s, 0, { type: 'deal', bet: 5 })).toThrow();
    expect(() => blackjackTableAct(s, 0, { type: 'deal', bet: 5000 })).toThrow();
    const once = blackjackTableAct(s, 0, { type: 'deal', bet: 50 });
    expect(() => blackjackTableAct(once, 0, { type: 'deal', bet: 50 })).toThrow();
    expect(() => applyMove(s, 0, { kind: 'blackjack', action: { type: 'insurance', take: true } })).toThrow();
  });

  it('le viste nascondono sabot e carta coperta e mettono ognuno al posto 0', () => {
    let s = createBlackjackTable(11, 3);
    for (let seat = 0; seat < 3; seat++) if (s.phase === 'betting') s = blackjackTableAct(s, seat, { type: 'deal', bet: 50 });
    expect(s.phase === 'playing' || s.phase === 'betting').toBe(true);
    for (let seat = 0; seat < 3; seat++) {
      const v = viewFor(s, seat) as BlackjackTableState;
      expect(v.shoe.every((c) => c === HIDDEN)).toBe(true);
      if (s.holeHidden) {
        expect(v.dealer[1]).toBe(HIDDEN);
        // la carta coperta non compare da nessuna parte (le carte del sabot hanno anche il numero del mazzo: sono uniche)
        expect(JSON.stringify(v)).not.toContain(`"${s.dealer[1]}"`);
      }
      expect(v.seats[0]).toEqual(s.seats[seat]);
      if (s.turn >= 0) expect(v.turn).toBe((s.turn - seat + 3) % 3);
    }
  });

  it('vince chi ha più fiches', () => {
    const s = { ...createBlackjackTable(1, 3), phase: 'gameOver' as const, scores: [3000, 1200, 800] };
    expect(outcomeFor(s)).toBe('won');
    expect(outcomeFor({ ...s, scores: [800, 3000, 1200] })).toBe('lost');
    expect(outcomeFor({ ...s, scores: [3000, 3000, 10] })).toBe('draw');
  });
});
