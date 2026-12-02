import { mulberry32 } from '@/features/game/engine/rng';
import { MAX_WAIT_MS, MIN_WAIT_MS, randomWait, rating, reflexPoints, reflexShareText, summarize, toTry } from '../engine';
import { addReflexResult, emptyReflexStats } from '../stats';

describe('Reflex tester', () => {
  it('attese sempre tra 1,5 e 4,5 secondi', () => {
    const rng = mulberry32(5);
    for (let i = 0; i < 2000; i++) {
      const w = randomWait(rng);
      expect(w).toBeGreaterThanOrEqual(MIN_WAIT_MS);
      expect(w).toBeLessThanOrEqual(MAX_WAIT_MS);
    }
  });

  it('sotto i 100 ms è una partenza anticipata, come online', () => {
    expect(toTry(null)).toBeNull();
    expect(toTry(80)).toBeNull();
    expect(toTry(100)).toBe(100);
    expect(toTry(245.6)).toBe(246);
  });

  it('punti come online: 1000 meno i millisecondi, mai sotto zero', () => {
    expect(reflexPoints(250)).toBe(750);
    expect(reflexPoints(1200)).toBe(0);
    expect(reflexPoints(null)).toBe(0);
  });

  it('riepilogo: media e migliore dei round validi', () => {
    expect(summarize([250, null, 300, 200, null])).toEqual({ average: 250, best: 200, early: 2, points: 750 + 700 + 800 });
    expect(summarize([null, null])).toEqual({ average: null, best: null, early: 2, points: 0 });
  });

  it('giudizio più severo per i tempi più lenti', () => {
    expect(rating(180).title).toBe('Fulmine');
    expect(rating(280).title).toBe('Ottimi riflessi');
    expect(rating(600).title).toBe('Svegliati!');
    expect(rating(null).title).toBe('Troppa fretta!');
  });

  it('statistiche: record di media e tempo singolo', () => {
    let s = addReflexResult(emptyReflexStats(), [300, 280, null, 320, 310], 1);
    expect(s.bestAverage).toBe(303);
    expect(s.bestSingle).toBe(280);
    s = addReflexResult(s, [null, null, null, null, null], 2);
    expect(s.bestAverage).toBe(303);
    expect(s.early).toBe(6);
    s = addReflexResult(s, [210, 220, 230, 240, 250], 3);
    expect(s.bestAverage).toBe(230);
    expect(s.bestSingle).toBe(210);
    expect(s.played).toBe(3);
    expect(s.history[0].at).toBe(3);
  });

  it('testo da condividere con un riga per round', () => {
    const t = reflexShareText([250, null, 300, 200, 280]);
    expect(t.split('\n')).toHaveLength(7);
    expect(t).toContain('partenza anticipata');
  });
});
