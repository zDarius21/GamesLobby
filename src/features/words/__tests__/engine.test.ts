import { dailyWord, giveUpWord, guessWord, isValidWord, keyboardMarks, markGuess, newWordGame, WordGame, wordShareText } from '../engine';
import { ANSWERS, VALID_WORDS } from '../words';

const game = (answer: string): WordGame => ({ ...newWordGame('free', 1), answer });

describe('parole', () => {
  it('soluzioni e parole valide: 5 lettere senza accenti, soluzioni tutte valide', () => {
    expect(ANSWERS.length).toBeGreaterThan(800);
    const valid = VALID_WORDS.split(' ');
    expect(valid.length).toBeGreaterThan(7000);
    for (const w of [...ANSWERS, ...valid]) expect(w).toMatch(/^[a-z]{5}$/);
    for (const w of ANSWERS) expect(isValidWord(w)).toBe(true);
    expect(isValidWord('casaa')).toBe(false);
    expect(isValidWord('CANTO')).toBe(true);
  });

  it('niente preposizioni articolate tra le soluzioni', () => {
    for (const w of ['della', 'nelle', 'sulla', 'dagli']) expect(ANSWERS).not.toContain(w);
  });
});

describe('colori delle lettere', () => {
  it('giusta, fuori posto, assente', () => {
    expect(markGuess('cassa', 'casta')).toEqual(['right', 'right', 'right', 'absent', 'right']);
    // la N è al posto giusto; la seconda A non c'è più (la soluzione ne ha una sola)
    expect(markGuess('arena', 'carne')).toEqual(['present', 'present', 'present', 'right', 'absent']);
  });

  it('lettere doppie: ne conta solo quante ce ne sono', () => {
    // una sola "a" in "porta": solo la prima "a" fuori posto si colora
    expect(markGuess('aiaaa', 'porta')).toEqual(['absent', 'absent', 'absent', 'absent', 'right']);
    // due T nella soluzione, entrambe al posto giusto: la terza T del tentativo è assente
    expect(markGuess('tetto', 'testa')).toEqual(['right', 'right', 'absent', 'right', 'absent']);
  });

  it('la tastiera tiene il colore migliore', () => {
    const m = keyboardMarks(['arena', 'carne'], 'carne');
    expect(m.a).toBe('right');
    expect(m.c).toBe('right');
  });
});

describe('partita', () => {
  it('vinta alla parola giusta, errori per parole non valide o ripetute', () => {
    let g = game('canto');
    expect(guessWord(g, 'cant')).toBe('Servono 5 lettere');
    expect(guessWord(g, 'zzzzz')).toBe('Parola non presente nel dizionario');
    g = guessWord(g, 'tanto') as WordGame;
    expect(g.status).toBe('playing');
    expect(guessWord(g, 'tanto')).toBe("L'hai già provata");
    g = guessWord(g, 'CANTO') as WordGame;
    expect(g.status).toBe('won');
    expect(wordShareText(g)).toContain('2/6');
  });

  it('persa dopo 6 tentativi sbagliati, o arrendendosi', () => {
    let g = game('canto');
    for (const w of ['tanto', 'manto', 'santo', 'conto', 'porta', 'testa']) g = guessWord(g, w) as WordGame;
    expect(g.status).toBe('lost');
    expect(giveUpWord(game('canto')).status).toBe('lost');
  });

  it('parola del giorno: uguale per tutti e diversa da un giorno all’altro', () => {
    expect(dailyWord('2026-12-01')).toBe(dailyWord('2026-12-01'));
    expect(dailyWord('2026-12-01')).not.toBe(dailyWord('2026-12-02'));
    expect(ANSWERS).toContain(dailyWord('2027-05-17'));
    expect(newWordGame('daily', 9, { day: '2026-12-01' }).answer).toBe(dailyWord('2026-12-01'));
  });
});
