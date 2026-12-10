import {
  autoPlay,
  bestMove,
  canMove,
  countFor,
  dealFreecell,
  FreecellState,
  hasMoves as freecellHasMoves,
  isWon as freecellWon,
  maxMovable,
  play,
  runLength,
} from '../freecell';
import {
  canRemove,
  coveredBy,
  dealPyramid,
  draw,
  findRemoval,
  hasMoves as pyramidHasMoves,
  isFree,
  isWon as pyramidWon,
  PyramidState,
  remove,
} from '../pyramid';

describe('piramide', () => {
  it('distribuisce 28 carte nella piramide e 24 nel mazzo, tutte diverse', () => {
    const s = dealPyramid('classic', 42);
    expect(s.pyramid).toHaveLength(28);
    expect(s.stock).toHaveLength(24);
    expect(new Set([...s.pyramid, ...s.stock]).size).toBe(52);
    expect(dealPyramid('classic', 42)).toEqual(s);
  });

  it('le carte sono coperte da quelle della fila sotto', () => {
    expect(coveredBy(0)).toEqual([1, 2]);
    expect(coveredBy(4)).toEqual([7, 8]);
    expect(coveredBy(27)).toEqual([]);
    const s = dealPyramid('classic', 1);
    expect(isFree(s, 0)).toBe(false);
    expect(isFree(s, 21)).toBe(true);
  });

  const base = (pyramid: (string | null)[], stock: string[] = [], waste: string[] = []): PyramidState => ({
    mode: 'classic',
    pyramid: [...pyramid, ...Array(28 - pyramid.length).fill(null)],
    stock,
    waste,
    pass: 1,
  });

  it('toglie le coppie che fanno 13 e i Re da soli, solo se libere', () => {
    // piramide con solo la cima (0) e i due posti sotto (1, 2)
    const s = base(['13H0', '6S0', '7D0']);
    expect(canRemove(s, [{ kind: 'pyramid', i: 0 }])).toBe(false); // coperto
    expect(canRemove(s, [{ kind: 'pyramid', i: 1 }, { kind: 'pyramid', i: 2 }])).toBe(true);
    const t = remove(s, [{ kind: 'pyramid', i: 1 }, { kind: 'pyramid', i: 2 }]);
    expect(canRemove(t, [{ kind: 'pyramid', i: 0 }])).toBe(true);
    expect(pyramidWon(remove(t, [{ kind: 'pyramid', i: 0 }]))).toBe(true);
    expect(canRemove(s, [{ kind: 'pyramid', i: 1 }, { kind: 'pyramid', i: 1 }])).toBe(false);
  });

  it('usa la cima degli scarti', () => {
    const s = base([null, null, '5C0'], [], ['2H0', '8D0']);
    expect(canRemove(s, [{ kind: 'waste' }, { kind: 'pyramid', i: 2 }])).toBe(true);
    const t = remove(s, [{ kind: 'waste' }, { kind: 'pyramid', i: 2 }]);
    expect(t.waste).toEqual(['2H0']);
  });

  it('gira il mazzo solo quante volte consentito', () => {
    let s = base(['1H0'], ['2H0', '3H0']);
    s = draw(draw(s));
    expect(s.waste).toEqual(['3H0', '2H0']);
    s = draw(s); // secondo giro
    expect(s.pass).toBe(2);
    expect(s.stock).toEqual(['2H0', '3H0']);
    s = draw(draw(draw(draw(draw(s))))); // finisce il secondo giro e fa il terzo
    expect(s.pass).toBe(3);
    expect(s.stock).toHaveLength(0);
    expect(draw(s)).toBe(s);
  });

  it('si blocca quando nessuna carta raggiungibile serve', () => {
    // un Asso libero: serve una Q (12)
    expect(pyramidHasMoves(base(['1H0'], ['2H0', '3H0']))).toBe(false);
    expect(pyramidHasMoves(base(['1H0'], ['2H0', '12S0']))).toBe(true);
    // la Q negli scarti (sotto la cima) serve solo se si può ancora girare il mazzo
    expect(pyramidHasMoves(base(['1H0'], [], ['12S0', '3H0']))).toBe(true);
    expect(pyramidHasMoves({ ...base(['1H0'], [], ['12S0', '3H0']), pass: 3 })).toBe(false);
    expect(pyramidHasMoves(base(['1H0'], [], ['3H0', '12S0']))).toBe(true);
  });

  it('una partita giocata a caso finisce (vinta o bloccata)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let s = dealPyramid(seed % 2 ? 'classic' : 'relaxed', seed);
      for (let step = 0; step < 5000 && pyramidHasMoves(s); step++) {
        const r = findRemoval(s);
        s = r ? remove(s, r) : draw(s);
      }
      expect(pyramidWon(s) || !pyramidHasMoves(s)).toBe(true);
    }
  });
});

describe('FreeCell', () => {
  it('distribuisce 52 carte in 8 colonne (4 da 7 e 4 da 6)', () => {
    const s = dealFreecell('classic', 7);
    expect(s.columns.map((c) => c.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
    expect(new Set(s.columns.flat()).size).toBe(52);
    expect(s.cells).toHaveLength(4);
    expect(dealFreecell('expert', 7).cells).toHaveLength(2);
  });

  const empty = (columns: string[][], cells: (string | null)[] = [null, null, null, null], foundations = [0, 0, 0, 0]): FreecellState => ({
    mode: 'classic',
    cells,
    foundations,
    columns: [...columns, ...Array(8 - columns.length).fill([])],
  });

  it('scale e numero di carte spostabili', () => {
    const s = empty([['9C0', '8H0', '7S0'], ['9H0']]);
    expect(runLength(s.columns[0])).toBe(3);
    expect(maxMovable(s, false)).toBe(5 * 2 ** 6);
    const full = empty(
      [['9C0', '8H0', '7S0'], ['9H0'], ['1S0'], ['1C0'], ['2S0'], ['2C0'], ['3S0'], ['3C0']],
      ['4H0', '4D0', null, null],
    );
    expect(maxMovable(full, false)).toBe(3);
    expect(canMove(full, { kind: 'column', i: 0 }, 2, { kind: 'column', i: 1 })).toBe(false); // 8♥ su 9♥: stesso colore
    expect(countFor(full, { kind: 'column', i: 0 }, 3, { kind: 'column', i: 1 })).toBe(0);
  });

  it('sposta una scala sopra un colore diverso e usa la parte giusta della selezione', () => {
    const s = empty([['9C0', '8H0', '7S0'], ['10D0'], ['8D0']]);
    expect(countFor(s, { kind: 'column', i: 0 }, 3, { kind: 'column', i: 1 })).toBe(3);
    expect(countFor(s, { kind: 'column', i: 0 }, 3, { kind: 'column', i: 2 })).toBe(1);
    const t = play(s, { kind: 'column', i: 0 }, 3, { kind: 'column', i: 1 });
    expect(t.columns[1]).toEqual(['10D0', '9C0', '8H0', '7S0']);
  });

  it('manda da sola alla base solo le carte sicure', () => {
    const s = autoPlay(empty([['3H0', '1H0'], ['2H0'], ['1S0'], ['1C0'], ['2S0', '5D0']]));
    expect(s.foundations).toEqual([2, 0, 1, 1]); // Assi e Due vanno sempre, il 3♥ aspetta i Due neri
    const done = autoPlay(empty([['13H0']], [null, null, null, null], [12, 13, 13, 13]));
    expect(freecellWon(done)).toBe(true);
  });

  it('chiude la partita da sola quando le colonne sono in ordine', () => {
    const cols = ['H', 'D', 'C', 'S'].map((suit) => Array.from({ length: 13 }, (_, k) => `${13 - k}${suit}0`));
    expect(freecellWon(autoPlay(empty(cols)))).toBe(true);
  });

  it('mossa automatica: base, poi colonna, poi cella', () => {
    const s = empty([['5S0', '1H0'], ['6H0'], ['9C0', '5C0']]);
    expect(bestMove(s, { kind: 'column', i: 0 }, 1)).toEqual({ to: { kind: 'foundation', i: 0 }, count: 1 });
    expect(bestMove(s, { kind: 'column', i: 2 }, 1)).toEqual({ to: { kind: 'column', i: 1 }, count: 1 });
    const t = empty([['5S0', '1H0'], ['6S0'], ['9C0', '5C0'], ['2D0'], ['3D0'], ['4D0'], ['7D0'], ['8D0']]);
    expect(bestMove(t, { kind: 'column', i: 2 }, 1)).toEqual({ to: { kind: 'cell', i: 0 }, count: 1 });
  });

  it('si blocca solo con celle piene, nessuna colonna vuota e nessuna mossa', () => {
    const stuck = empty(
      [['2H0'], ['2D0'], ['3H0'], ['3D0'], ['4H0'], ['4D0'], ['5H0'], ['5D0']],
      ['6H0', '6D0', '7H0', '7D0'],
    );
    expect(freecellHasMoves(stuck)).toBe(false);
    expect(freecellHasMoves({ ...stuck, cells: ['6H0', '6D0', '7H0', null] })).toBe(true);
  });

  it('partite a caso: le mosse non perdono né duplicano carte', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = dealFreecell('classic', seed);
      for (let step = 0; step < 300; step++) {
        const k = (seed * 31 + step * 7) % 8;
        const col = s.columns[k];
        if (!col.length) continue;
        const m = bestMove(s, { kind: 'column', i: k }, 1);
        if (m) s = play(s, { kind: 'column', i: k }, m.count, m.to);
      }
      const all = [...s.columns.flat(), ...(s.cells.filter(Boolean) as string[])];
      expect(all.length + s.foundations.reduce((a, b) => a + b, 0)).toBe(52);
      expect(new Set(all).size).toBe(all.length);
    }
  });
});
