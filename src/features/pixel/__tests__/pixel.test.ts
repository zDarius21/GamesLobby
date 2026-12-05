import { readFileSync } from 'fs';
import { join } from 'path';
import { ANSWERS } from '@/features/words/words';
import {
  dailyPixelWord,
  gameMarks,
  giveUpPixel,
  guessPixel,
  MAX_PIXEL_GUESSES,
  newPixelGame,
  parsePixelMarks,
  PixelGame,
  pixelMarks,
  pixelProgress,
  pixelShareText,
  revealedRows,
} from '../engine';
import { glyph, PIXEL_FONT, PIXEL_LETTERS, PIXEL_SIZE } from '../font';

const sql = readFileSync(join(__dirname, '../../../../supabase/migrations/20261214000001_pixel_online.sql'), 'utf8');
const game = (answer: string): PixelGame => ({ ...newPixelGame('free', 1), answer });

describe('alfabeto a pixel', () => {
  it('26 lettere, 5 righe da 5 pixel, tutte diverse', () => {
    expect(PIXEL_LETTERS).toHaveLength(26);
    expect(PIXEL_LETTERS.join('')).toBe('abcdefghijklmnopqrstuvwxyz');
    const seen = new Set<string>();
    for (const l of PIXEL_LETTERS) {
      const rows = PIXEL_FONT[l];
      expect(rows).toHaveLength(PIXEL_SIZE);
      for (const r of rows) expect(r).toMatch(/^[.#]{5}$/);
      seen.add(rows.join(''));
    }
    expect(seen.size).toBe(26);
  });

  it('glyph: 25 pixel riga per riga, maiuscole comprese', () => {
    const t = glyph('T');
    expect(t).toHaveLength(25);
    expect(t.slice(0, 5)).toEqual([true, true, true, true, true]);
    expect(t.slice(5, 10)).toEqual([false, false, true, false, false]);
    expect(glyph('?').every((x) => !x)).toBe(true);
  });

  it('è uguale a quello del database (private.pixel_font)', () => {
    const body = sql.slice(sql.indexOf('create or replace function private.pixel_font'), sql.indexOf('create or replace function private.pixel_marks'));
    const fromSql: Record<string, string> = {};
    for (const m of body.matchAll(/when '([a-z])' then '([.#]{25})'/g)) fromSql[m[1]] = m[2];
    const fromApp = Object.fromEntries(PIXEL_LETTERS.map((l) => [l, PIXEL_FONT[l].join('')]));
    expect(fromSql).toEqual(fromApp);
  });
});

describe('esiti dei tentativi', () => {
  it('righe scoperte: una per tentativo, al massimo 5', () => {
    expect([0, 1, 2, 5, 6].map(revealedRows)).toEqual([1, 1, 2, 5, 5]);
  });

  it('lettera giusta = "c", le altre i pixel delle righe scoperte', () => {
    // prima riga: L (#....) contro E (#####), E (#####) contro R (####.), N (#...#) contro O (.###.),
    // T (#####) contro S (.####); la O è giusta
    expect(pixelMarks('lento', 'eroso', 1)).toBe('g....,ggggr,r...r,rgggg,c');
  });

  it('pixel per pixel: verde se acceso in tutte e due, rosso se solo in quella provata', () => {
    // T contro I: prima riga uguale (#####); seconda riga uguale (..#..)
    const first = (g: string, a: string, attempt: number) => pixelMarks(`${g}aaaa`, `${a}aaaa`, attempt).split(',')[0];
    expect(first('t', 'i', 2)).toBe('ggggg..g..');
    // T contro L alla quinta riga: T ha solo il centro, che anche L (#####) ha acceso
    const tl = first('t', 'l', 5);
    expect(tl).toHaveLength(25);
    expect(tl.slice(0, 5)).toBe('grrrr');
    expect(tl.slice(20)).toBe('..g..');
  });

  it('dal sesto tentativo in poi si vedono sempre 25 pixel', () => {
    const parts = pixelMarks('carta', 'porto', 6).split(',');
    expect(parts.map((p) => p.length)).toEqual([25, 25, 1, 1, 25]);
    expect(parts[2]).toBe('c');
  });

  it('i pixel spenti della lettera provata non dicono niente', () => {
    for (const p of pixelMarks('zaino', 'mosca', 5).split(',')) {
      if (p === 'c') continue;
      expect(p).toMatch(/^[gr.]{25}$/);
    }
  });

  it('parsePixelMarks legge il formato del server', () => {
    expect(parsePixelMarks('c,g.r..')).toEqual([
      { right: true },
      { right: false, cells: ['g', '.', 'r', '.', '.'] },
    ]);
  });

  it('progressi per gli altri: solo lettere giuste o no', () => {
    expect(pixelProgress('CARTA', 'carne')).toBe('rrraa');
  });
});

describe('partita', () => {
  it('parola del giorno: uguale per tutti, tra le soluzioni, diversa da un giorno all’altro', () => {
    const a = dailyPixelWord('2026-12-05');
    expect(dailyPixelWord('2026-12-05')).toBe(a);
    expect(ANSWERS).toContain(a);
    const week = new Set(['01', '02', '03', '04', '05', '06', '07'].map((d) => dailyPixelWord(`2026-12-${d}`)));
    expect(week.size).toBe(7);
    expect(newPixelGame('daily', 123, { day: '2026-12-05' }).answer).toBe(a);
  });

  it('allenamento: evita la parola appena giocata', () => {
    const g = newPixelGame('free', 42);
    expect(ANSWERS).toContain(g.answer);
    for (let s = 0; s < 30; s++) expect(newPixelGame('free', s, { avoid: g.answer }).answer).not.toBe(g.answer);
  });

  it('controlla le parole e finisce dopo 5 tentativi', () => {
    let g = game('carta');
    expect(guessPixel(g, 'car')).toMatch(/5 lettere/);
    expect(guessPixel(g, 'qzxwk')).toMatch(/dizionario/);
    const tries = ['porta', 'canto', 'carne', 'corpo', 'pasta'];
    for (const [i, w] of tries.entries()) {
      const next = guessPixel(g, w.toUpperCase());
      if (typeof next === 'string') throw new Error(next);
      g = next;
      expect(g.status).toBe(i === tries.length - 1 ? 'lost' : 'playing');
      if (i === 0) expect(guessPixel(g, 'porta')).toMatch(/già/);
    }
    expect(g.guesses).toHaveLength(MAX_PIXEL_GUESSES);
    expect(guessPixel(g, 'carta')).toMatch(/finita/);
  });

  it('indovinata: tutte le lettere blu, risultato da condividere', () => {
    let g = game('carta');
    for (const w of ['porta', 'carta']) {
      const next = guessPixel(g, w);
      if (typeof next === 'string') throw new Error(next);
      g = next;
    }
    expect(g.status).toBe('won');
    expect(gameMarks(g)[1].every((m) => m.right)).toBe(true);
    const share = pixelShareText(g);
    expect(share).toContain('2/5');
    expect(share.split('\n')[2]).toBe('🟦🟦🟦🟦🟦');
  });

  it('arrendersi chiude la partita come persa', () => {
    const g = giveUpPixel(game('carta'));
    expect(g.status).toBe('lost');
    expect(pixelShareText(g)).toContain('X/5');
  });
});
