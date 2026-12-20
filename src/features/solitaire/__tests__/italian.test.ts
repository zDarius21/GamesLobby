import {
  canMove,
  countFor,
  dealItalian,
  draw,
  hasMoves,
  isWon,
  ItalianLoc,
  ItalianState,
  moveCards,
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

  it('niente mosse automatiche: le carte vanno alle basi solo a mano', () => {
    const s = state({ columns: cols(['1D'], ['2D'], ['1C']) });
    const t = moveCards(s, { kind: 'column', i: 0 }, 1, { kind: 'foundation' });
    expect(t.foundations).toEqual([1, 0, 0, 0]);
    expect(t.columns.slice(0, 3)).toEqual([[], ['2D'], ['1C']]);
    // tutto scoperto e mazzo finito: la partita non si chiude da sola
    const open = state({ columns: ['D', 'C', 'S', 'B'].map((suit) => Array.from({ length: 10 }, (_, k) => `${10 - k}${suit}`)).concat([[], [], []]) });
    expect(isWon(open)).toBe(false);
  });

  it('si accorge quando non ci sono più mosse utili', () => {
    // il 5 di coppe si può spostare sul 6 di spade e ritorno, ma non serve a niente
    const stuck = state({ columns: cols(['5C'], ['6S'], ['3B']), foundations: [10, 0, 0, 1] });
    expect(hasMoves(stuck)).toBe(false);
    expect(hasMoves({ ...stuck, stock: ['1C'] })).toBe(true);
    expect(hasMoves({ ...stuck, columns: cols(['4S', '5C'], ['6S'], ['3B']), hidden: [1, 0, 0, 0, 0, 0, 0] })).toBe(true);
  });

  it('partite a caso: le mosse non perdono né duplicano carte', () => {
    /** La prima mossa possibile per le carte prese: base, poi un'altra colonna (anche solo con parte della scala). */
    const anyMove = (s: ItalianState, from: ItalianLoc, count: number): ItalianState => {
      if (count === 1 && canMove(s, from, 1, { kind: 'foundation' })) return moveCards(s, from, 1, { kind: 'foundation' });
      for (let i = 0; i < s.columns.length; i++) {
        const n = countFor(s, from, count, { kind: 'column', i });
        if (n > 0) return moveCards(s, from, n, { kind: 'column', i });
      }
      return s;
    };
    for (let seed = 1; seed <= 20; seed++) {
      let s = dealItalian(seed % 3 === 0 ? 'hard' : 'classic', seed);
      for (let step = 0; step < 400; step++) {
        const k = (seed * 13 + step * 5) % 8;
        if (k === 7) {
          const next = s.waste.length ? anyMove(s, { kind: 'waste' }, 1) : s;
          s = next === s ? draw(s) : next;
          continue;
        }
        const n = runLength(s, k);
        if (!n) continue;
        s = anyMove(s, { kind: 'column', i: k }, n);
      }
      const all = [...s.columns.flat(), ...s.stock, ...s.waste];
      expect(all.length + s.foundations.reduce((a, b) => a + b, 0)).toBe(40);
      expect(new Set(all).size).toBe(all.length);
      s.columns.forEach((c, i) => expect(s.hidden[i]).toBeLessThanOrEqual(Math.max(0, c.length - 1)));
    }
  });
});
