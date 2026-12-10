import { chord, createMinesState, DIFFICULTIES, DIFFICULTY_IDS, MinesState, minesLeft, neighbors, placeMines, reveal, toggleFlag } from '../engine';

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 2 ** 32;
  };
}

/** Campo con le mine messe a mano (per i casi precisi). */
function fieldWith(cols: number, rows: number, mines: number[]): MinesState {
  const s = { ...createMinesState('easy'), cols, rows, mines: mines.length };
  const n = cols * rows;
  const mine = Array.from({ length: n }, (_, i) => mines.includes(i));
  return {
    ...s,
    mine,
    adj: mine.map((_, i) => neighbors({ cols, rows }, i).filter((j) => mine[j]).length),
    cell: Array(n).fill('hidden'),
    status: 'playing',
  };
}

describe('campo minato', () => {
  it.each(DIFFICULTY_IDS)('il primo tocco è sempre sicuro e apre una zona (%s)', (d) => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = reveal(createMinesState(d), 40, seeded(seed));
      expect(s.status).not.toBe('lost');
      expect(s.mine.filter(Boolean)).toHaveLength(DIFFICULTIES[d].mines);
      expect(s.adj[40]).toBe(0);
      expect(s.cell.filter((c) => c === 'open').length).toBeGreaterThan(1);
    }
  });

  it('conta le mine intorno', () => {
    const s = placeMines(createMinesState('easy'), 0, seeded(3));
    for (let i = 0; i < s.mine.length; i++) {
      expect(s.adj[i]).toBe(neighbors(s, i).filter((j) => s.mine[j]).length);
    }
  });

  it('toccando una mina si perde e si vedono tutte', () => {
    // 3×3 con mine agli angoli in alto
    const s = reveal(fieldWith(3, 3, [0, 2]), 0);
    expect(s.status).toBe('lost');
    expect(s.exploded).toBe(0);
    expect(s.cell[2]).toBe('open');
  });

  it('si vince scoprendo tutte le caselle senza mine', () => {
    let s = fieldWith(3, 1, [0]);
    s = reveal(s, 1);
    expect(s.status).toBe('playing');
    s = reveal(s, 2);
    expect(s.status).toBe('won');
    expect(s.cell[0]).toBe('flag');
    expect(minesLeft(s)).toBe(0);
  });

  it('la bandierina protegge la casella', () => {
    let s = toggleFlag(fieldWith(3, 1, [0]), 0);
    expect(s.cell[0]).toBe('flag');
    s = reveal(s, 0);
    expect(s.status).toBe('playing');
    expect(toggleFlag(s, 0).cell[0]).toBe('hidden');
  });

  it('toccando un numero con le bandierine giuste si apre il resto', () => {
    // riga di 4: mina in 0; 1 ha il numero 1
    let s = fieldWith(4, 1, [0]);
    s = reveal(s, 1);
    expect(s.cell[2]).toBe('hidden');
    s = toggleFlag(s, 0);
    s = chord(s, 1);
    expect(s.status).toBe('won');
  });

  it('con una bandierina sbagliata il tocco sul numero fa saltare in aria', () => {
    // 3×2: mina in 3 (in basso a sinistra), bandierina messa per sbaglio in 0
    let s = fieldWith(3, 2, [3]);
    s = reveal(s, 1);
    s = toggleFlag(s, 0);
    s = chord(s, 1);
    expect(s.status).toBe('lost');
    expect(s.exploded).toBe(3);
  });
});
