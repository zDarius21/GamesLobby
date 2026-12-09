import { COUNTRIES } from '@/features/flags/countries';
import {
  bordersWith,
  CountryGame,
  dailyTarget,
  giveUpCountry,
  guessColor,
  guessCountry,
  heatColor,
  mainCenter,
  mainRadius,
  MAX_GUESSES,
  newCountryGame,
  RIGHT_COLOR,
  shareText,
  TARGETS,
} from '../engine';
import { BORDER_PAIRS } from '../borders';
import { fineRings, mainRings } from '../orthographic';

const game = (target: string): CountryGame => ({ ...newCountryGame('free', 7), target });

describe('stati da indovinare', () => {
  it('ci sono tutti gli stati, anche i più piccoli', () => {
    expect(TARGETS).toHaveLength(COUNTRIES.length);
    for (const c of ['it', 'ru', 'us', 'va', 'mc', 'sm', 'mv', 'tv']) expect(TARGETS).toContain(c);
  });

  it('gli stati piccoli hanno i confini dettagliati, anche nel buco dentro l’Italia', () => {
    const set = fineRings();
    // Vaticano: circa 1 km (nella cartina delle bandiere era un quadratino)
    const va = mainRadius('va');
    expect(va).toBeGreaterThan(0.003);
    expect(va).toBeLessThan(0.01);
    expect(set.byCode.get('va')!.reduce((n, i) => n + set.len[i], 0)).toBeGreaterThan(15);
    expect(set.byCode.get('tv')).toBeDefined();
    // il buco dell'Italia attorno al Vaticano è proprio il Vaticano
    const vaRing = set.byCode.get('va')![0];
    const same = set.byCode.get('it')!.filter((i) => set.len[i] === set.len[vaRing]);
    expect(same.length).toBeGreaterThanOrEqual(1);
    const c = mainCenter('va');
    expect(c.lat).toBeCloseTo(41.904, 2);
    expect(c.lng).toBeCloseTo(12.452, 2);
  });

  it('ognuno ha i suoi confini sul mappamondo', () => {
    for (const c of TARGETS) expect(fineRings().byCode.get(c)?.length).toBeGreaterThan(0);
  });

  it('stati confinanti', () => {
    expect(bordersWith('it', 'fr')).toBe(true);
    expect(bordersWith('fr', 'it')).toBe(true);
    expect(bordersWith('it', 'va')).toBe(true);
    expect(bordersWith('fr', 'br')).toBe(true); // Guyana francese
    expect(bordersWith('it', 'de')).toBe(false);
    expect(bordersWith('dk', 'se')).toBe(false); // c'è il mare
    expect(bordersWith('gb', 'fr')).toBe(false);
    expect(bordersWith('it', 'it')).toBe(false);
    expect(BORDER_PAIRS.length).toBeGreaterThan(300);
    // la Russia ha 14 vicini
    expect(TARGETS.filter((c) => bordersWith('ru', c))).toHaveLength(14);
  });

  it('il territorio principale prende le isole vicine ma non i territori lontani', () => {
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
