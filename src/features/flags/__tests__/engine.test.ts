import { COUNTRIES, FLAG_IMAGES } from '../countries';
import {
  bearing,
  CELLS,
  COLOR_REVEAL,
  colorMatches,
  countryOf,
  dailyTarget,
  distanceKm,
  findCountry,
  FlagGame,
  giveUpFlag,
  guessFlag,
  MAX_GUESSES,
  newFlagGame,
  normalize,
  proximity,
  RANDOM_REVEAL,
  shareText,
  START_BLOCK,
  suggest,
} from '../engine';

const game = (target: string): FlagGame => ({ ...newFlagGame('free', 42), target });

describe('dati degli stati', () => {
  it('197 stati, ognuno con immagine, coordinate e griglia completa', () => {
    expect(COUNTRIES).toHaveLength(197);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(197);
    for (const c of COUNTRIES) {
      expect(FLAG_IMAGES[c.code]).toBeDefined();
      expect(c.colors.split(' ')).toHaveLength(CELLS);
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lng)).toBeLessThanOrEqual(180);
      expect(c.w).toBeGreaterThan(0);
      expect(c.h).toBeGreaterThan(0);
    }
  });

  it('nomi e nomi alternativi non si confondono tra stati diversi', () => {
    const seen = new Map<string, string>();
    for (const c of COUNTRIES)
      for (const n of [c.name, ...c.aliases]) {
        const k = normalize(n);
        if (seen.has(k)) expect(seen.get(k)).toBe(c.code);
        seen.set(k, c.code);
      }
  });
});

describe('ricerca', () => {
  it('trova i nomi senza badare a maiuscole, accenti e apostrofi', () => {
    expect(findCountry('ITALIA')?.code).toBe('it');
    expect(findCountry('peru')?.code).toBe('pe');
    expect(findCountry('Costa d’Avorio')?.code).toBe('ci');
    expect(findCountry('olanda')?.code).toBe('nl');
    expect(findCountry('USA')?.code).toBe('us');
    expect(findCountry('Birmania')?.code).toBe('mm');
    expect(findCountry('Atlantide')).toBeNull();
  });

  it('suggerisce prima chi inizia con il testo e salta quelli già provati', () => {
    expect(suggest('ital')[0].code).toBe('it');
    expect(suggest('ital', ['it']).map((c) => c.code)).not.toContain('it');
    expect(suggest('guinea').map((c) => c.code)).toEqual(expect.arrayContaining(['gn', 'gw', 'gq', 'pg']));
    expect(suggest('')).toEqual([]);
  });
});

describe('indizi', () => {
  it('distanza, direzione e vicinanza sensate', () => {
    const it_ = countryOf('it');
    const fr = countryOf('fr');
    const d = distanceKm(it_, fr);
    expect(d).toBeGreaterThan(500);
    expect(d).toBeLessThan(1500);
    const b = bearing(it_, fr); // la Francia è a nord-ovest dell'Italia
    expect(b).toBeGreaterThan(270);
    expect(b).toBeLessThan(345);
    expect(proximity(it_, it_)).toBe(100);
    expect(proximity(it_, countryOf('nz'))).toBeLessThan(20);
  });

  it("colori: l'Italia scopre il bianco e il rosso della Francia, non il blu", () => {
    const m = colorMatches(countryOf('fr'), countryOf('it'));
    expect(m).toContain(3); // bianco (prima riga, centro)
    expect(m).toContain(7); // rosso (prima riga, a destra)
    expect(m).not.toContain(0); // blu contro verde
    expect(colorMatches(countryOf('it'), countryOf('it'))).toHaveLength(CELLS);
  });
});

describe('partita', () => {
  it('stato giusto: vinta e bandiera tutta scoperta', () => {
    const g = guessFlag(game('it'), 'it') as FlagGame;
    expect(g.status).toBe('won');
    expect(g.revealed).toHaveLength(CELLS);
  });

  it("all'inizio si vede solo un quadratino", () => {
    const g = newFlagGame('free', 7);
    expect(g.revealed).toHaveLength(START_BLOCK * START_BLOCK);
    const cols = new Set(g.revealed.map((i) => i % 8));
    const rows = new Set(g.revealed.map((i) => Math.floor(i / 8)));
    expect(cols.size).toBe(START_BLOCK);
    expect(rows.size).toBe(START_BLOCK);
    // la sfida del giorno parte uguale per tutti
    expect(newFlagGame('daily', 1, { day: '2026-12-01' }).revealed).toEqual(newFlagGame('daily', 2, { day: '2026-12-01' }).revealed);
  });

  it('tentativo sbagliato: si scopre poco (qualche casella dello stesso colore e una a caso)', () => {
    const start = game('fr');
    const g = guessFlag(start, 'it') as FlagGame;
    expect(g.status).toBe('playing');
    const before = new Set(start.revealed);
    const added = g.revealed.filter((i) => !before.has(i));
    const fresh = colorMatches(countryOf('fr'), countryOf('it')).filter((i) => !before.has(i));
    expect(added).toHaveLength(Math.min(COLOR_REVEAL, fresh.length) + RANDOM_REVEAL);
    expect(added.filter((i) => fresh.includes(i)).length).toBeGreaterThanOrEqual(Math.min(COLOR_REVEAL, fresh.length));
    expect(guessFlag(g, 'it')).toBe("L'hai già provato");
  });

  it('anche dopo 5 errori la bandiera resta in buona parte coperta', () => {
    let g: FlagGame = game('jp');
    for (const c of ['it', 'fr', 'de', 'es', 'pt']) g = guessFlag(g, c) as FlagGame;
    expect(g.status).toBe('playing');
    expect(g.revealed.length).toBeLessThanOrEqual(START_BLOCK * START_BLOCK + 5 * (COLOR_REVEAL + RANDOM_REVEAL));
    expect(g.revealed.length).toBeLessThan(CELLS);
  });

  it(`dopo ${MAX_GUESSES} errori è persa`, () => {
    let g: FlagGame = game('jp');
    for (const c of ['it', 'fr', 'de', 'es', 'pt', 'gb']) g = guessFlag(g, c) as FlagGame;
    expect(g.status).toBe('lost');
    expect(g.revealed).toHaveLength(CELLS);
    expect(guessFlag(g, 'jp')).toBe('La partita è finita');
    expect(shareText(g)).toContain('X/6');
  });

  it('arrendersi chiude la partita', () => {
    expect(giveUpFlag(game('jp')).status).toBe('lost');
  });

  it('bandiera del giorno: uguale per tutti e senza ripetizioni per tutto il giro', () => {
    expect(dailyTarget('2026-12-01')).toBe(dailyTarget('2026-12-01'));
    const seen = new Set<string>();
    const start = Date.UTC(2026, 0, 1);
    for (let k = 0; k < COUNTRIES.length; k++) {
      const d = new Date(start + k * 86400000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      seen.add(dailyTarget(key));
    }
    expect(seen.size).toBe(COUNTRIES.length);
    expect(newFlagGame('daily', 1, { day: '2026-12-01' }).target).toBe(dailyTarget('2026-12-01'));
  });
});
