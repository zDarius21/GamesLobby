import {
  AngleGame,
  angleShareText,
  closeness,
  giveUpAngle,
  guessAngle,
  hintFor,
  MAX_ANGLE,
  MAX_ANGLE_GUESSES,
  MIN_ANGLE,
  newAngleGame,
  TOLERANCE,
} from '../engine';

const game = (angle: number): AngleGame => ({ ...newAngleGame('free', 1), angle });

describe("indovina l'angolo", () => {
  it('angoli e rotazioni nei limiti', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const g = newAngleGame('free', seed);
      expect(g.angle).toBeGreaterThanOrEqual(MIN_ANGLE);
      expect(g.angle).toBeLessThanOrEqual(MAX_ANGLE);
      expect(g.rotation).toBeGreaterThanOrEqual(0);
      expect(g.rotation).toBeLessThan(360);
    }
  });

  it('indizi: più alto, più basso, giusto entro la tolleranza', () => {
    expect(hintFor(40, 72)).toBe('up');
    expect(hintFor(100, 72)).toBe('down');
    expect(TOLERANCE).toBe(0);
    expect(hintFor(72, 72)).toBe('ok');
    // bisogna essere esatti: anche 1° di differenza non basta
    expect(hintFor(73, 72)).toBe('down');
    expect(hintFor(71, 72)).toBe('up');
    expect(hintFor(240, 230)).toBe('down');
    expect(closeness(72, 72)).toBe(100);
    expect(closeness(252, 72)).toBe(0);
  });

  it('vinta entro la tolleranza, errori per valori non validi o ripetuti', () => {
    let g = game(135);
    expect(guessAngle(g, 400)).toBe('Scrivi un numero da 0 a 360');
    expect(guessAngle(g, 12.5)).toBe('Scrivi un numero da 0 a 360');
    g = guessAngle(g, 90) as AngleGame;
    expect(g.status).toBe('playing');
    expect(guessAngle(g, 90)).toBe("L'hai già provato");
    g = guessAngle(g, 136) as AngleGame;
    expect(g.status).toBe('playing');
    g = guessAngle(g, 135) as AngleGame;
    expect(g.status).toBe('won');
    expect(angleShareText(g)).toContain('3/4');
  });

  it(`persa dopo ${MAX_ANGLE_GUESSES} tentativi lontani, o arrendendosi`, () => {
    let g = game(200);
    for (const v of [10, 20, 30, 40]) g = guessAngle(g, v) as AngleGame;
    expect(g.status).toBe('lost');
    expect(giveUpAngle(game(200)).status).toBe('lost');
  });

  it('angolo del giorno: uguale per tutti, diverso il giorno dopo', () => {
    const a = newAngleGame('daily', 1, { day: '2026-12-01' });
    const b = newAngleGame('daily', 999, { day: '2026-12-01' });
    expect([a.angle, a.rotation]).toEqual([b.angle, b.rotation]);
    const c = newAngleGame('daily', 1, { day: '2026-12-02' });
    expect([c.angle, c.rotation]).not.toEqual([a.angle, a.rotation]);
  });
});
