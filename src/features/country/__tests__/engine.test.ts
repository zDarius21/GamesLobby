import { COUNTRIES } from '@/features/flags/countries';
import {
  CountryGame,
  dailyTarget,
  giveUpCountry,
  guessColor,
  guessCountry,
  heatColor,
  mainArea,
  MAX_GUESSES,
  MIN_TARGET_AREA,
  newCountryGame,
  RIGHT_COLOR,
  shareText,
  TARGETS,
} from '../engine';
import { fineRings, mainRings, silhouettePath } from '../orthographic';

const game = (target: string): CountryGame => ({ ...newCountryGame('free', 7), target });

describe('stati da indovinare', () => {
  it('ci sono gli stati grandi, non quelli minuscoli', () => {
    expect(TARGETS.length).toBeGreaterThan(150);
    expect(TARGETS.length).toBeLessThan(COUNTRIES.length);
    for (const c of ['it', 'ru', 'us', 'br', 'lu', 'jm', 'cy']) expect(TARGETS).toContain(c);
    for (const c of ['va', 'mc', 'sm', 'mv', 'tv', 'mt']) expect(TARGETS).not.toContain(c);
    for (const c of TARGETS) expect(mainArea(c)).toBeGreaterThanOrEqual(MIN_TARGET_AREA);
  });

  it('ognuno ha una sagoma', () => {
    for (const c of TARGETS) expect(silhouettePath(c, 120, 90)).toMatch(/^M[\d.-]+ [\d.-]+/);
  });

  it('la sagoma prende le isole vicine ma non i territori lontani', () => {
    const set = fineRings();
    const lngOf = (i: number) => (Math.atan2(set.center[i * 3 + 1], set.center[i * 3]) * 180) / Math.PI;
    const latOf = (i: number) => (Math.asin(set.center[i * 3 + 2]) * 180) / Math.PI;
    // Stati Uniti: niente Alaska (a nord-ovest) né Hawaii
    const us = mainRings(set, set.byCode.get('us')!);
    expect(us.every((i) => lngOf(i) > -130)).toBe(true);
    // Francia: c'è la Corsica, non la Guyana francese
    const fr = mainRings(set, set.byCode.get('fr')!);
    expect(fr.length).toBeGreaterThan(1);
    expect(fr.every((i) => latOf(i) > 40)).toBe(true);
    // Italia: Sicilia e Sardegna ci sono
    expect(mainRings(set, set.byCode.get('it')!).length).toBeGreaterThanOrEqual(3);
  });
});

describe('partita', () => {
  it('sfida del giorno uguale per tutti e diversa da un giorno all’altro', () => {
    expect(dailyTarget('2026-12-08')).toBe(dailyTarget('2026-12-08'));
    const week = new Set(['01', '02', '03', '04', '05', '06', '07'].map((d) => dailyTarget(`2026-12-${d}`)));
    expect(week.size).toBe(7);
    expect(TARGETS).toContain(dailyTarget('2026-12-08'));
    expect(newCountryGame('daily', 1, { day: '2026-12-08' })).toMatchObject({ mode: 'daily', day: '2026-12-08', target: dailyTarget('2026-12-08') });
  });

  it('allenamento: uno stato a caso, diverso da quello da evitare', () => {
    const a = newCountryGame('free', 123);
    expect(TARGETS).toContain(a.target);
    for (let s = 0; s < 30; s++) expect(newCountryGame('free', s, { avoid: a.target }).target).not.toBe(a.target);
  });

  it('si vince indovinando, si perde dopo 6 errori', () => {
    let g = game('it');
    const r = guessCountry(g, 'fr');
    expect(typeof r).not.toBe('string');
    g = r as CountryGame;
    expect(g.status).toBe('playing');
    expect(guessCountry(g, 'fr')).toBe("L'hai già provato");
    expect(guessCountry(g, 'xx')).toBe('Stato sconosciuto');
    expect((guessCountry(g, 'it') as CountryGame).status).toBe('won');

    let h = game('it');
    for (const c of ['fr', 'de', 'es', 'pt', 'at', 'ch']) h = guessCountry(h, c) as CountryGame;
    expect(h.guesses).toHaveLength(MAX_GUESSES);
    expect(h.status).toBe('lost');
    expect(guessCountry(h, 'it')).toBe('La partita è finita');
  });

  it('si possono provare anche gli stati piccoli', () => {
    expect((guessCountry(game('it'), 'sm') as CountryGame).guesses).toEqual(['sm']);
  });

  it('arrendersi conta come persa', () => {
    expect(giveUpCountry(game('it')).status).toBe('lost');
  });

  it('colori: più vicino è più caldo, verde se giusto', () => {
    expect(guessColor('it', 'it')).toBe(RIGHT_COLOR);
    expect(heatColor(99)).not.toBe(heatColor(10));
    expect(guessColor('sm', 'it')).toBe(heatColor(100)); // San Marino è dentro l'Italia
    expect(guessColor('au', 'it')).toBe(heatColor(0));
  });

  it('testo da condividere', () => {
    let g = { ...newCountryGame('daily', 1, { day: '2026-12-08' }), target: 'it' };
    g = guessCountry(g, 'au') as CountryGame;
    g = guessCountry(g, 'it') as CountryGame;
    expect(shareText(g)).toBe('Indovina la nazione del 2026-12-08 · 2/6\n⬜🟩');
  });
});
