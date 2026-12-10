import {
  autoPlay,
  bestMove,
  canMove,
  dealItalian,
  draw,
  hasMoves,
  isWon,
  ItalianState,
  moveCards,
  play,
  reachableWaste,
  runLength,
} from '../italian';

const state = (p: Partial<ItalianState>): ItalianState => ({
  mode: 'classic',
  columns: Array.from({ length: 7 }, () => []),
  hidden: Array(7).fill(0),
  stock: [],
  waste: [],
  foundations: [0, 0, 0, 0],
  ...p,
});

/** Colonne da un elenco (le mancanti vuote). */
const cols = (...c: string[][]) => [...c, ...Array.from({ length: 7 - c.length }, () => [])];

describe('solitario italiano', () => {
  it('distribuisce 1…7 carte nelle colonne (solo l\'ultima scoperta) e 12 nel mazzo', () => {
    const s = dealItalian('classic', 3);
    expect(s.columns.map((c) => c.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(s.hidden).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(s.stock).toHaveLength(12);
    expect(new Set([...s.columns.flat(), ...s.stock]).size).toBe(40);
    expect(dealItalian('classic', 3)).toEqual(s);
  });

  it('nelle colonne si scende cambiando seme (o con qualsiasi seme nel Facile)', () => {
    const s = state({ columns: cols(['7D'], ['6D'], ['6C']) });
    expect(canMove(s, { kind: 'column', i: 1 }, 1, { kind: 'column', i: 0 })).toBe(false);
    expect(canMove(s, { kind: 'column', i: 2 }, 1, { kind: 'column', i: 0 })).toBe(true);
    expect(canMove({ ...s, mode: 'easy' }, { kind: 'column', i: 1 }, 1, { kind: 'column', i: 0 })).toBe(true);
  });

  it('in una colonna vuota va solo un Re', () => {
    const s = state({ columns: cols(['10D', '9C'], ['9S']) });
    expect(canMove(s, { kind: 'column', i: 1 }, 1, { kind: 'column', i: 3 })).toBe(false);
    expect(runLength(s, 0)).toBe(2);
    expect(canMove(s, { kind: 'column', i: 0 }, 2, { kind: 'column', i: 3 })).toBe(true);
  });

  it('gira da sola la carta coperta che resta in fondo', () => {
    const s = state({ columns: cols(['3B', '5D'], ['6C']), hidden: [1, 0, 0, 0, 0, 0, 0] });
    expect(runLength(s, 0)).toBe(1); // la carta coperta non fa parte della scala
    const t = moveCards(s, { kind: 'column', i: 0 }, 1, { kind: 'column', i: 1 });
    expect(t.columns[0]).toEqual(['3B']);
    expect(t.hidden[0]).toBe(0);
  });

  it('gira 1 o 3 carte e rimette gli scarti nel mazzo nello stesso ordine', () => {
    const s = state({ stock: ['1D', '2D', '3D', '4D'] });
    expect(draw(s).waste).toEqual(['4D']);
    const hard = draw({ ...s, mode: 'hard' });
    expect(hard.waste).toEqual(['4D', '3D', '2D']);
    expect(hard.stock).toEqual(['1D']);
    const again = draw(draw(hard));
    expect(again.stock).toEqual(['1D', '2D', '3D', '4D']);
    expect(again.waste).toEqual([]);
  });

  it('con 3 carte alla volta solo alcune arrivano in cima agli scarti', () => {
    const s = state({ mode: 'hard', stock: ['1D', '2D', '3D', '4D', '5D', '6D'] });
    expect(reachableWaste(s).sort()).toEqual(['1D', '4D']);
    expect(reachableWaste({ ...s, mode: 'classic' })).toHaveLength(6);
  });

  it('manda da sola alla base le carte sicure e chiude la partita quando è tutto scoperto', () => {
    const s = autoPlay(state({ columns: cols(['1D'], ['2D'], ['3D']), stock: ['5S'] }));
    expect(s.foundations).toEqual([2, 0, 0, 0]); // il 3 di denari aspetta i Due degli altri semi
    const done = autoPlay(state({ columns: ['D', 'C', 'S', 'B'].map((suit) => Array.from({ length: 10 }, (_, k) => `${10 - k}${suit}`)).concat([[], [], []]) }));
    expect(isWon(done)).toBe(true);
  });

  it('mossa automatica: base, poi colonna, poi colonna vuota per il Re', () => {
    const s = state({ columns: cols(['1C'], ['7D'], ['6C', '6S'], ['5D', '10B']), hidden: [0, 0, 1, 1, 0, 0, 0] });
    expect(bestMove(s, { kind: 'column', i: 0 }, 1)).toEqual({ to: { kind: 'foundation' }, count: 1 });
    expect(bestMove(s, { kind: 'column', i: 2 }, 1)).toEqual({ to: { kind: 'column', i: 1 }, count: 1 });
    expect(bestMove(s, { kind: 'column', i: 3 }, 1)).toEqual({ to: { kind: 'column', i: 4 }, count: 1 });
  });

  it('si accorge quando non ci sono più mosse utili', () => {
    // il 5 di coppe si può spostare sul 6 di spade e ritorno, ma non serve a niente
    const stuck = state({ columns: cols(['5C'], ['6S'], ['3B']), foundations: [10, 0, 0, 1] });
    expect(hasMoves(stuck)).toBe(false);
    expect(hasMoves({ ...stuck, stock: ['1C'] })).toBe(true);
    expect(hasMoves({ ...stuck, columns: cols(['4S', '5C'], ['6S'], ['3B']), hidden: [1, 0, 0, 0, 0, 0, 0] })).toBe(true);
  });

  it('partite a caso: le mosse non perdono né duplicano carte', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = dealItalian(seed % 3 === 0 ? 'hard' : 'classic', seed);
      for (let step = 0; step < 400; step++) {
        const k = (seed * 13 + step * 5) % 8;
        if (k === 7) {
          s = s.waste.length && bestMove(s, { kind: 'waste' }, 1) ? play(s, { kind: 'waste' }, 1, bestMove(s, { kind: 'waste' }, 1)!.to) : draw(s);
          continue;
        }
        const n = runLength(s, k);
        if (!n) continue;
        const m = bestMove(s, { kind: 'column', i: k }, n);
        if (m) s = play(s, { kind: 'column', i: k }, m.count, m.to);
      }
      const all = [...s.columns.flat(), ...s.stock, ...s.waste];
      expect(all.length + s.foundations.reduce((a, b) => a + b, 0)).toBe(40);
      expect(new Set(all).size).toBe(all.length);
      s.columns.forEach((c, i) => expect(s.hidden[i]).toBeLessThanOrEqual(Math.max(0, c.length - 1)));
    }
  });
});
