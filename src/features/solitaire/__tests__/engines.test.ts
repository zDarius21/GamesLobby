import {
  canMove,
  countFor,
  dealFreecell,
  FreecellLoc,
  FreecellState,
  hasMoves as freecellHasMoves,
  isWon as freecellWon,
  maxMovable,
  moveCards,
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
  ITALIAN_PYRAMID,
  ItalianPyramidMode,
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

describe('piramide con le carte italiane', () => {
  const P = ITALIAN_PYRAMID;
  const pyr = (i: number) => ({ kind: 'pyramid' as const, i });

  it('6 file nelle modalità Classica e Rilassata, 7 nella Grande, con tutte le 40 carte', () => {
    for (const [mode, inPyramid] of [
      ['classic', 21],
      ['relaxed', 21],
      ['big', 28],
    ] as const) {
      const s = P.deal(mode, 7);
      expect(s.pyramid).toHaveLength(inPyramid);
      expect(s.stock).toHaveLength(40 - inPyramid);
      expect(new Set([...s.pyramid, ...s.stock]).size).toBe(40);
      expect(P.deal(mode, 7)).toEqual(s);
    }
  });

  it('Coperta: si vedono solo le carte libere, le altre si scoprono quando si liberano', () => {
    const s = P.deal('hidden', 5);
    expect(s.pyramid).toHaveLength(21);
    for (let i = 0; i < 15; i++) expect(P.isFaceDown(s, i)).toBe(true);
    for (let i = 15; i < 21; i++) expect(P.isFaceDown(s, i)).toBe(false);
    // le carte 15 e 16 coprono la 10: tolte quelle, la 10 si scopre (e la 11 resta coperta dalla 17)
    const t = { ...s, pyramid: s.pyramid.map((c, i) => (i === 15 || i === 16 ? null : c)) };
    expect(P.isFaceDown(t, 10)).toBe(false);
    expect(P.isFaceDown(t, 11)).toBe(true);
    // nelle altre modalità niente è coperto
    const open = P.deal('classic', 5);
    expect(open.pyramid.some((_, i) => P.isFaceDown(open, i))).toBe(false);
  });

  it("con 6 file l'ultima fila è libera e le altre coperte", () => {
    const s = P.deal('classic', 3);
    for (let i = 15; i < 21; i++) expect(P.isFree(s, i)).toBe(true);
    for (let i = 0; i < 15; i++) expect(P.isFree(s, i)).toBe(false);
  });

  const base = (pyramid: (string | null)[], stock: string[] = [], waste: string[] = [], mode: ItalianPyramidMode = 'classic'): PyramidState<ItalianPyramidMode> => ({
    mode,
    pyramid: [...pyramid, ...Array(21 - pyramid.length).fill(null)],
    stock,
    waste,
    pass: 1,
  });

  it('toglie le coppie che fanno 10 (Fante 8, Cavallo 9) e i Re da soli', () => {
    const s = base(['10D', '1C', '9S']);
    expect(P.canRemove(s, [pyr(0)])).toBe(false); // coperto
    expect(P.canRemove(s, [pyr(1), pyr(2)])).toBe(true); // Asso + Cavallo
    const t = P.remove(s, [pyr(1), pyr(2)]);
    expect(P.canRemove(t, [pyr(0)])).toBe(true); // Re da solo
    expect(P.isWon(P.remove(t, [pyr(0)]))).toBe(true);
    expect(P.canRemove(base([null, '2B', '8D']), [pyr(1), pyr(2)])).toBe(true); // 2 + Fante
    expect(P.canRemove(base([null, '5B', '5D']), [pyr(1), pyr(2)])).toBe(true);
    expect(P.canRemove(base([null, '6B', '6D']), [pyr(1), pyr(2)])).toBe(false);
    expect(P.canRemove(base([null, '5B']), [pyr(1), pyr(1)])).toBe(false); // la stessa carta due volte
  });

  it('usa la cima degli scarti e gira il mazzo 3 volte nella Classica', () => {
    const s = base([null, null, '3C'], [], ['2D', '7S']);
    expect(P.canRemove(s, [{ kind: 'waste' }, pyr(2)])).toBe(true);
    expect(P.remove(s, [{ kind: 'waste' }, pyr(2)]).waste).toEqual(['2D']);
    let t = base(['4C'], ['2D']);
    t = P.draw(P.draw(P.draw(P.draw(t))));
    expect(t.pass).toBe(3);
    expect(P.canDraw(P.draw(t))).toBe(false);
    expect(P.canRedeal({ ...t, mode: 'relaxed', pass: 50, stock: [], waste: ['2D'] })).toBe(true);
  });

  it('si blocca quando nessuna carta raggiungibile serve', () => {
    expect(P.hasMoves(base(['1C'], ['2D', '3D']))).toBe(false);
    expect(P.hasMoves(base(['1C'], ['2D', '9D']))).toBe(true);
    expect(P.hasMoves(base(['1C'], ['10S']))).toBe(true);
  });

  it('una partita giocata a caso finisce (vinta o bloccata)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let s = P.deal((['classic', 'relaxed', 'big', 'hidden'] as const)[seed % 4], seed);
      for (let step = 0; step < 5000 && P.hasMoves(s); step++) {
        const r = P.findRemoval(s);
        s = r ? P.remove(s, r) : P.draw(s);
      }
      expect(P.isWon(s) || !P.hasMoves(s)).toBe(true);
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
    const t = moveCards(s, { kind: 'column', i: 0 }, 3, { kind: 'column', i: 1 });
    expect(t.columns[1]).toEqual(['10D0', '9C0', '8H0', '7S0']);
  });

  it('niente mosse automatiche: le altre carte non vanno alle basi da sole', () => {
    const s = empty([['1H0'], ['1S0'], ['2H0']]);
    const t = moveCards(s, { kind: 'column', i: 0 }, 1, { kind: 'foundation', i: 0 });
    expect(t.foundations).toEqual([1, 0, 0, 0]);
    expect(t.columns.slice(0, 3)).toEqual([[], ['1S0'], ['2H0']]);
    // anche con le colonne tutte in ordine la partita non si chiude da sola
    const cols = ['H', 'D', 'C', 'S'].map((suit) => Array.from({ length: 13 }, (_, k) => `${13 - k}${suit}0`));
    expect(freecellWon(empty(cols))).toBe(false);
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
        const from = { kind: 'column' as const, i: k };
        // la prima mossa possibile: base, un'altra colonna, una cella
        const targets: FreecellLoc[] = [{ kind: 'foundation', i: 0 }, ...s.columns.map((_, i) => ({ kind: 'column' as const, i })), ...s.cells.map((_, i) => ({ kind: 'cell' as const, i }))];
        const to = targets.find((t) => canMove(s, from, 1, t));
        if (to) s = moveCards(s, from, 1, to);
      }
      const all = [...s.columns.flat(), ...(s.cells.filter(Boolean) as string[])];
      expect(all.length + s.foundations.reduce((a, b) => a + b, 0)).toBe(52);
      expect(new Set(all).size).toBe(all.length);
    }
  });
});
