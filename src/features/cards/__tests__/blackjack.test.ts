import {
  basicStrategy,
  BJ_MAX_START,
  BJ_MAX_TARGET,
  BJ_START_CHIPS,
  bjLimits,
  bjTableLimits,
  blackjackAct,
  BlackjackState,
  canDouble,
  canSplit,
  canSurrender,
  createBlackjackGame,
  dealerStep,
  handTotal,
  maxBet,
} from '../engine/blackjack';
import { viewFor, HIDDEN } from '../engine/views';

/** Carta francese: valore 1-13, seme (copia 0). */
const c = (r: number, s = 'S') => `${r}${s}0`;

/**
 * Partita con le prime carte del sabot decise dal test (ordine di distribuzione:
 * giocatore, banco scoperta, giocatore, banco coperta, poi le carte pescate).
 */
function rigged(cards: string[], level: 'easy' | 'medium' | 'hard' = 'medium'): BlackjackState {
  const s = createBlackjackGame(1, level);
  // altre carte dopo quelle scelte, così il sabot non va rimescolato
  return { ...s, shoe: [...cards, ...s.shoe.slice(0, 200)] };
}

/** Il banco gioca fino alla fine. */
function finishDealer(s: BlackjackState): BlackjackState {
  let st = s;
  for (let i = 0; i < 20 && st.phase === 'dealer'; i++) st = dealerStep(st);
  return st;
}

describe('Blackjack: valori', () => {
  it('assi da 11 o da 1, mani soft e hard', () => {
    expect(handTotal([c(1), c(13)])).toEqual({ total: 21, soft: true });
    expect(handTotal([c(1), c(1)])).toEqual({ total: 12, soft: true });
    expect(handTotal([c(1), c(1), c(9)])).toEqual({ total: 21, soft: true });
    expect(handTotal([c(1), c(6), c(10)])).toEqual({ total: 17, soft: false });
    expect(handTotal([c(11), c(12), c(5)])).toEqual({ total: 25, soft: false });
    expect(handTotal([c(1), c(1), c(1), c(1), c(7)])).toEqual({ total: 21, soft: true });
  });
});

describe('Blackjack: pagamenti', () => {
  it('il blackjack paga 3 a 2', () => {
    // giocatore A+K, banco 9 e 7
    const s = blackjackAct(rigged([c(1), c(9), c(13), c(7)]), { type: 'deal', bet: 100 });
    expect(s.phase).toBe('betting');
    expect(s.hands[0].result).toBe('blackjack');
    expect(s.chips).toBe(BJ_START_CHIPS + 150);
    expect(s.lastRound!.net).toBe(150);
  });

  it('blackjack contro blackjack è pareggio', () => {
    // giocatore A+K, banco A (scoperta) + Q: si rifiuta l'assicurazione
    let s = blackjackAct(rigged([c(1), c(1, 'H'), c(13), c(12)]), { type: 'deal', bet: 100 });
    expect(s.phase).toBe('insurance');
    s = blackjackAct(s, { type: 'insurance', take: false });
    expect(s.hands[0].result).toBe('push');
    expect(s.chips).toBe(BJ_START_CHIPS);
  });

  it('vittoria normale 1 a 1, pareggio restituisce la puntata', () => {
    // giocatore 10+9 = 19, banco 10+8 = 18
    let s = blackjackAct(rigged([c(10), c(10, 'H'), c(9), c(8)]), { type: 'deal', bet: 50 });
    s = finishDealer(blackjackAct(s, { type: 'stand' }));
    expect(s.hands[0].result).toBe('win');
    expect(s.chips).toBe(BJ_START_CHIPS + 50);
    // giocatore 10+8, banco 10+8
    let t = blackjackAct(rigged([c(10), c(10, 'H'), c(8), c(8, 'H')]), { type: 'deal', bet: 50 });
    t = finishDealer(blackjackAct(t, { type: 'stand' }));
    expect(t.hands[0].result).toBe('push');
    expect(t.chips).toBe(BJ_START_CHIPS);
  });

  it('chi sballa perde anche se poi sballa il banco, e il banco non pesca', () => {
    // giocatore 10+6, pesca un 10 (26); banco 10+6
    let s = blackjackAct(rigged([c(10), c(10, 'H'), c(6), c(6, 'H'), c(10, 'D')]), { type: 'deal', bet: 100 });
    s = blackjackAct(s, { type: 'hit' });
    expect(s.hands[0].result).toBe('bust');
    expect(s.phase).toBe('betting');
    expect(s.dealer).toHaveLength(2); // il banco non ha pescato
    expect(s.chips).toBe(BJ_START_CHIPS - 100);
  });
});

describe('Blackjack: banco', () => {
  it('sbirciata: con un 10 scoperto e blackjack si perde solo la puntata iniziale, senza giocare', () => {
    // giocatore 10+6, banco K (scoperta) + A
    const s = blackjackAct(rigged([c(10), c(13, 'H'), c(6), c(1, 'H')]), { type: 'deal', bet: 100 });
    expect(s.phase).toBe('betting');
    expect(s.lastRound!.dealerBlackjack).toBe(true);
    expect(s.hands[0].result).toBe('lose');
    expect(s.chips).toBe(BJ_START_CHIPS - 100);
  });

  it("assicurazione: costa metà puntata e paga 2 a 1 se il banco ha blackjack", () => {
    // giocatore 10+9, banco A + K
    let s = blackjackAct(rigged([c(10), c(1, 'H'), c(9), c(13, 'H')]), { type: 'deal', bet: 100 });
    s = blackjackAct(s, { type: 'insurance', take: true });
    // perde 100 di puntata, l'assicurazione da 50 restituisce 150: in pari
    expect(s.chips).toBe(BJ_START_CHIPS);
    expect(s.lastRound!.insurancePayout).toBe(150);
    // senza blackjack del banco l'assicurazione è persa e si gioca
    let t = blackjackAct(rigged([c(10), c(1, 'H'), c(9), c(7, 'H')]), { type: 'deal', bet: 100 });
    t = blackjackAct(t, { type: 'insurance', take: true });
    expect(t.phase).toBe('playing');
    expect(t.chips).toBe(BJ_START_CHIPS - 150);
    t = finishDealer(blackjackAct(t, { type: 'stand' }));
    // 19 contro soft 18 del banco (A+7, sta): vince 100, perde 50 di assicurazione
    expect(t.hands[0].result).toBe('win');
    expect(t.chips).toBe(BJ_START_CHIPS + 50);
  });

  it('sta sul 17 soft (livello medio) e chiede sul 17 soft (difficile)', () => {
    // banco A+6 = soft 17; poi un 4
    const cards = [c(10), c(1, 'H'), c(10, 'D'), c(6, 'H'), c(4, 'C')];
    let m = blackjackAct(rigged(cards, 'medium'), { type: 'deal', bet: 10 });
    m = blackjackAct(m, { type: 'insurance', take: false });
    m = finishDealer(blackjackAct(m, { type: 'stand' }));
    expect(m.dealer).toHaveLength(2);
    expect(m.lastRound!.dealerTotal).toBe(17);
    let h = blackjackAct(rigged(cards, 'hard'), { type: 'deal', bet: 10 });
    h = blackjackAct(h, { type: 'insurance', take: false });
    h = finishDealer(blackjackAct(h, { type: 'stand' }));
    expect(h.dealer).toHaveLength(3);
    expect(h.lastRound!.dealerTotal).toBe(21);
  });

  it('il banco pesca fino a 17 e sta sul 17 hard', () => {
    // banco 10+2, poi 3 (15), poi 2 (17)
    let s = blackjackAct(rigged([c(10), c(10, 'H'), c(10, 'D'), c(2, 'H'), c(3), c(2, 'D'), c(9)]), { type: 'deal', bet: 10 });
    s = finishDealer(blackjackAct(s, { type: 'stand' }));
    expect(s.dealer).toHaveLength(4);
    expect(s.lastRound!.dealerTotal).toBe(17);
    expect(s.hands[0].result).toBe('win');
  });

  it('la carta coperta del banco non si vede nella vista', () => {
    const s = blackjackAct(rigged([c(10), c(10, 'H'), c(6), c(5, 'H')]), { type: 'deal', bet: 10 });
    const v = viewFor(s, 0);
    expect(v.kind === 'blackjack' && v.dealer[1]).toBe(HIDDEN);
    expect(v.kind === 'blackjack' && v.shoe.every((x) => x === HIDDEN)).toBe(true);
  });
});

describe('Blackjack: mosse', () => {
  it('raddoppio: una sola carta e puntata doppia', () => {
    // giocatore 6+5 = 11, pesca 10 = 21; banco 10+7
    let s = blackjackAct(rigged([c(6), c(10, 'H'), c(5), c(7, 'H'), c(10, 'D')]), { type: 'deal', bet: 100 });
    expect(canDouble(s)).toBe(true);
    s = blackjackAct(s, { type: 'double' });
    expect(s.hands[0].cards).toHaveLength(3);
    s = finishDealer(s);
    expect(s.hands[0].bet).toBe(200);
    expect(s.hands[0].result).toBe('win');
    expect(s.chips).toBe(BJ_START_CHIPS + 200);
  });

  it('non si raddoppia dopo aver chiesto carta, né senza fiches', () => {
    let s = blackjackAct(rigged([c(2), c(10, 'H'), c(3), c(7, 'H'), c(4)]), { type: 'deal', bet: 100 });
    s = blackjackAct(s, { type: 'hit' });
    expect(canDouble(s)).toBe(false);
    expect(() => blackjackAct(s, { type: 'double' })).toThrow();
    const poor = blackjackAct({ ...rigged([c(6), c(10, 'H'), c(5), c(7, 'H')]), chips: 150 }, { type: 'deal', bet: 100 });
    expect(canDouble(poor)).toBe(false);
  });

  it('divisione: ogni mano riceve la seconda carta solo quando tocca a lei', () => {
    // giocatore 8+8, banco 10+7; poi 3 alla prima mano, 10 alla seconda
    let s = blackjackAct(rigged([c(8), c(10, 'H'), c(8, 'H'), c(7, 'H'), c(3), c(10, 'D'), c(10, 'C')]), { type: 'deal', bet: 50 });
    expect(canSplit(s)).toBe(true);
    s = blackjackAct(s, { type: 'split' });
    expect(s.hands).toHaveLength(2);
    expect(s.hands[0].cards).toEqual([c(8), c(3)]);
    expect(s.hands[1].cards).toEqual([c(8, 'H')]);
    expect(s.chips).toBe(BJ_START_CHIPS - 100);
    // raddoppio dopo la divisione: 11 + 10 = 21
    s = blackjackAct(s, { type: 'double' });
    expect(s.active).toBe(1);
    expect(s.hands[1].cards).toEqual([c(8, 'H'), c(10, 'C')]);
    s = finishDealer(blackjackAct(s, { type: 'stand' }));
    // 21 (puntata 100) e 18 contro 17: vince 100 + 50
    expect(s.hands.map((h) => h.result)).toEqual(['win', 'win']);
    expect(s.chips).toBe(BJ_START_CHIPS + 150);
  });

  it('assi divisi: una carta sola per mano e 21 non è blackjack', () => {
    // giocatore A+A, banco 10+8; poi K alla prima, 5 alla seconda
    let s = blackjackAct(rigged([c(1), c(10, 'H'), c(1, 'H'), c(8, 'H'), c(13), c(5)]), { type: 'deal', bet: 100 });
    s = blackjackAct(s, { type: 'split' });
    s = finishDealer(s);
    expect(s.hands.map((h) => h.cards.length)).toEqual([2, 2]);
    expect(s.hands[0].result).toBe('win'); // 21 paga 1 a 1, non 3 a 2
    expect(s.hands[0].payout).toBe(200);
    expect(s.hands[1].result).toBe('lose'); // soft 16 contro 18
    expect(s.chips).toBe(BJ_START_CHIPS);
  });

  it('si divide fino a 4 mani; gli assi non si dividono di nuovo', () => {
    // giocatore 8+8, banco 10+9, poi altri 8
    let s = blackjackAct(
      rigged([c(8), c(10, 'H'), c(8, 'H'), c(9, 'H'), c(8, 'D'), c(8, 'C'), c(2), c(2, 'H'), c(2, 'D'), c(2, 'C')]),
      { type: 'deal', bet: 10 },
    );
    s = blackjackAct(s, { type: 'split' }); // 8 + 8
    s = blackjackAct(s, { type: 'split' }); // 8 + 8
    s = blackjackAct(s, { type: 'split' }); // 4 mani
    expect(s.hands).toHaveLength(4);
    expect(canSplit(s)).toBe(false);
    let a = blackjackAct(rigged([c(1), c(10, 'H'), c(1, 'H'), c(9, 'H'), c(1, 'D'), c(5)]), { type: 'deal', bet: 10 });
    a = blackjackAct(a, { type: 'split' });
    expect(a.hands[0].done).toBe(true); // asso + asso: nessuna nuova divisione
  });

  it('resa: si recupera metà puntata, solo sulle prime due carte', () => {
    let s = blackjackAct(rigged([c(10), c(10, 'H'), c(6), c(7, 'H')]), { type: 'deal', bet: 100 });
    expect(canSurrender(s)).toBe(true);
    s = blackjackAct(s, { type: 'surrender' });
    expect(s.hands[0].result).toBe('surrender');
    expect(s.chips).toBe(BJ_START_CHIPS - 50);
    let t = blackjackAct(rigged([c(2), c(10, 'H'), c(3), c(7, 'H'), c(4)]), { type: 'deal', bet: 100 });
    t = blackjackAct(t, { type: 'hit' });
    expect(canSurrender(t)).toBe(false);
  });

  it('puntate: minimo 10, massimo 500, a multipli di 10, non oltre le fiches', () => {
    const s = rigged([]);
    expect(() => blackjackAct(s, { type: 'deal', bet: 5 })).toThrow();
    expect(() => blackjackAct(s, { type: 'deal', bet: 15 })).toThrow();
    expect(() => blackjackAct(s, { type: 'deal', bet: 510 })).toThrow();
    expect(() => blackjackAct({ ...s, chips: 40 }, { type: 'deal', bet: 50 })).toThrow();
  });

  it('si lascia il tavolo tra una mano e l\'altra: vince chi ha più di 1000 fiches', () => {
    const s = blackjackAct({ ...rigged([]), chips: 1200 }, { type: 'cashOut' });
    expect(s.phase).toBe('gameOver');
  });
});

describe('Blackjack: strategia di base', () => {
  const advise = (cards: string[], level: 'medium' | 'hard' = 'medium') => {
    const s = blackjackAct(rigged(cards, level), { type: 'deal', bet: 10 });
    return basicStrategy(s.phase === 'insurance' ? blackjackAct(s, { type: 'insurance', take: false }) : s);
  };
  it('consigli classici', () => {
    expect(advise([c(10), c(6, 'H'), c(2), c(10, 'H')])).toBe('stand'); // 12 contro 6
    expect(advise([c(10), c(2, 'H'), c(2), c(10, 'H')])).toBe('hit'); // 12 contro 2
    expect(advise([c(6), c(10, 'H'), c(5), c(7, 'H')])).toBe('double'); // 11 contro 10
    expect(advise([c(8), c(10, 'H'), c(8, 'H'), c(7, 'H')])).toBe('split'); // 8,8
    expect(advise([c(10), c(5, 'H'), c(10, 'H'), c(7, 'H')])).toBe('stand'); // 10,10 non si dividono
    expect(advise([c(10), c(10, 'H'), c(6), c(7, 'H')])).toBe('surrender'); // 16 contro 10
    expect(advise([c(1), c(9, 'H'), c(7), c(7, 'H')])).toBe('hit'); // soft 18 contro 9
    expect(advise([c(1), c(4, 'H'), c(7), c(7, 'H')])).toBe('double'); // soft 18 contro 4
  });
});

describe('Blackjack: simulazione', () => {
  it('con la strategia di base il vantaggio del banco è piccolo (circa 0,5%) e i conti tornano', () => {
    let s = createBlackjackGame(12345, 'medium');
    let wagered = 0;
    let net = 0;
    const ROUNDS = 40000;
    for (let r = 0; r < ROUNDS; r++) {
      // fiches "infinite": si gioca sempre a puntata fissa
      s = { ...s, chips: 100000, phase: 'betting' };
      const before = s.chips;
      s = blackjackAct(s, { type: 'deal', bet: 10 });
      if (s.phase === 'insurance') s = blackjackAct(s, { type: 'insurance', take: false });
      let guard = 0;
      while (s.phase === 'playing' && guard++ < 30) s = blackjackAct(s, { type: basicStrategy(s)! });
      while (s.phase === 'dealer' && guard++ < 60) s = dealerStep(s);
      expect(s.phase === 'betting' || s.phase === 'gameOver').toBe(true);
      // fiches conservate: differenza = esito netto della mano
      expect(s.chips - before).toBe(s.lastRound!.net);
      wagered += 10;
      net += s.lastRound!.net;
    }
    const edge = -net / wagered; // vantaggio del banco sulla puntata iniziale
    // valore teorico ~0,4-0,6%: con 40000 mani l'incertezza è circa ±1,1%
    expect(edge).toBeGreaterThan(-0.02);
    expect(edge).toBeLessThan(0.025);
  });
});

describe('Blackjack: fiches iniziali e obiettivo', () => {
  it('le impostazioni di sempre restano 1000 fiches, obiettivo 2500, puntate da 10 a 500', () => {
    const s = createBlackjackGame(1);
    expect(s.chips).toBe(1000);
    expect(s.target).toBe(2500);
    expect(bjLimits(s)).toEqual({ start: 1000, min: 10, max: 500 });
    expect(s.bet).toBe(50);
  });

  it('i limiti delle puntate seguono fiches iniziali e obiettivo', () => {
    expect(bjTableLimits(10000, 25000)).toEqual({ min: 100, max: 5000 });
    expect(bjTableLimits(50000, 0)).toEqual({ min: 500, max: 20000 });
    // obiettivo lontano: puntate più alte
    expect(bjTableLimits(1000, 100000).max).toBeGreaterThan(bjTableLimits(1000, 2500).max);
    for (const [start, target] of [[100, 0], [500, 1250], [1000, 150000], [50000, 150000], [7350, 0]]) {
      const { min, max } = bjTableLimits(start, target);
      expect(min % 10).toBe(0);
      expect(max % 10).toBe(0);
      expect(max).toBeGreaterThanOrEqual(min * 5);
    }
  });

  it('valori fuori dai limiti vengono riportati dentro', () => {
    const big = createBlackjackGame(1, 'medium', { startChips: 999999, target: 999999 });
    expect(big.chips).toBe(BJ_MAX_START);
    expect(big.target).toBe(BJ_MAX_TARGET);
    const low = createBlackjackGame(1, 'medium', { startChips: 5000, target: 3000 });
    expect(low.target).toBeGreaterThan(5000);
    expect(createBlackjackGame(1, 'medium', { startChips: 1234 }).chips).toBe(1230);
  });

  it('le puntate rispettano i limiti del tavolo', () => {
    const s = createBlackjackGame(1, 'medium', { startChips: 10000, target: 25000 });
    expect(maxBet(s)).toBe(5000);
    expect(() => blackjackAct(s, { type: 'deal', bet: 50 })).toThrow();
    expect(() => blackjackAct(s, { type: 'deal', bet: 6000 })).toThrow();
    expect(() => blackjackAct(s, { type: 'deal', bet: 2000 })).not.toThrow();
  });

  it('senza obiettivo non si vince arrivando a una cifra: si gioca finché si lascia il tavolo', () => {
    let s: BlackjackState = { ...createBlackjackGame(3, 'medium', { startChips: 1000, target: 0 }), chips: 900000 };
    expect(s.target).toBe(0);
    s = blackjackAct(s, { type: 'deal', bet: 500 });
    for (let i = 0; i < 30 && s.phase !== 'betting' && s.phase !== 'gameOver'; i++) {
      s = s.phase === 'insurance' ? blackjackAct(s, { type: 'insurance', take: false }) : s.phase === 'playing' ? blackjackAct(s, { type: 'stand' }) : dealerStep(s);
    }
    expect(s.phase).toBe('betting');
    s = blackjackAct(s, { type: 'cashOut' });
    expect(s.phase).toBe('gameOver');
  });
});
