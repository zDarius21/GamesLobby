/**
 * Indovina la nazione: trova lo stato nascosto con il mappamondo.
 *
 * A ogni tentativo lo stato provato si colora sul mappamondo (più è vicino, più il colore è caldo) e si vedono
 * distanza, direzione, vicinanza e se confina con quello da indovinare. Ci sono anche gli stati più piccoli: sul
 * globo si trovano con lo zoom. Nomi, ricerca e distanze sono quelli di "Indovina la bandiera".
 */
import { COUNTRIES } from '@/features/flags/countries';
import { countryOf, proximity } from '@/features/flags/engine';
import { mulberry32 } from '@/features/game/engine/rng';
import { dayNumber, todayKey } from '@/features/puzzle/stats';
import { BORDER_PAIRS } from './borders';
import { countryFocus } from './orthographic';

export { todayKey };

export const MAX_GUESSES = 6;
/** Nome del gioco. */
export const COUNTRY_TITLE = 'Indovina la nazione';
export type CountryMode = 'daily' | 'free';

export interface CountryGame {
  mode: CountryMode;
  /** Sfida del giorno: data "AAAA-MM-GG". */
  day?: string;
  target: string;
  guesses: string[];
  status: 'playing' | 'won' | 'lost';
}

/** Stati che possono uscire da indovinare: tutti, anche i più piccoli (in ordine alfabetico di codice). */
export const TARGETS: string[] = COUNTRIES.map((c) => c.code).sort();

const focusCache = new Map<string, { lat: number; lng: number; radius: number }>();
/** Centro e raggio del territorio principale, dai confini (o dalle coordinate dello stato se mancano). */
function focusOf(code: string) {
  let f = focusCache.get(code);
  if (!f) {
    const c = countryOf(code);
    f = countryFocus(code) ?? { lat: c.lat, lng: c.lng, radius: 0.05 };
    focusCache.set(code, f);
  }
  return f;
}

/** Centro del territorio principale (latitudine, longitudine). */
export function mainCenter(code: string): { lat: number; lng: number } {
  const { lat, lng } = focusOf(code);
  return { lat, lng };
}

/** Raggio (in gradi d'arco) del territorio principale. */
export function mainRadius(code: string): number {
  return focusOf(code).radius;
}

const BORDERS = new Set(BORDER_PAIRS);
/** I due stati hanno un confine di terra in comune? */
export function bordersWith(a: string, b: string): boolean {
  return a !== b && BORDERS.has(a < b ? `${a}-${b}` : `${b}-${a}`);
}

/** Ordine fisso (mescolato una volta) degli stati per le sfide del giorno. */
const DAILY_ORDER = (() => {
  const codes = TARGETS.slice();
  const rng = mulberry32(0x6a7e_0b1e);
  for (let i = codes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [codes[i], codes[j]] = [codes[j], codes[i]];
  }
  return codes;
})();

/** Stato della sfida del giorno (uguale per tutti nello stesso giorno). */
export function dailyTarget(day: string): string {
  const n = DAILY_ORDER.length;
  return DAILY_ORDER[((dayNumber(day) % n) + n) % n];
}

export function newCountryGame(mode: CountryMode, seed: number, opts: { day?: string; avoid?: string } = {}): CountryGame {
  if (mode === 'daily') {
    const day = opts.day ?? todayKey();
    return { mode, day, target: dailyTarget(day), guesses: [], status: 'playing' };
  }
  const rng = mulberry32(seed);
  let target: string;
  do target = TARGETS[Math.floor(rng() * TARGETS.length)];
  while (target === opts.avoid && TARGETS.length > 1);
  return { mode, target, guesses: [], status: 'playing' };
}

const KNOWN = new Set(COUNTRIES.map((c) => c.code));

/** Prova uno stato (si può provare qualunque stato, anche quelli piccoli). Restituisce la partita o un errore. */
export function guessCountry(g: CountryGame, code: string): CountryGame | string {
  if (g.status !== 'playing') return 'La partita è finita';
  if (!KNOWN.has(code)) return 'Stato sconosciuto';
  if (g.guesses.includes(code)) return "L'hai già provato";
  const guesses = [...g.guesses, code];
  if (code === g.target) return { ...g, guesses, status: 'won' };
  return { ...g, guesses, status: guesses.length >= MAX_GUESSES ? 'lost' : 'playing' };
}

/** Arrendersi: la partita conta come persa. */
export function giveUpCountry(g: CountryGame): CountryGame {
  return g.status === 'playing' ? { ...g, status: 'lost' } : g;
}

/** Colore di uno stato provato sul mappamondo: più è vicino, più è caldo. */
export function heatColor(p: number): string {
  if (p >= 95) return '#b91c1c';
  if (p >= 90) return '#dc2626';
  if (p >= 80) return '#f97316';
  if (p >= 70) return '#fb923c';
  if (p >= 55) return '#fcd34d';
  return '#fef3c7';
}

export const RIGHT_COLOR = '#16a34a';

/** Colore sul mappamondo di uno stato provato in questa partita. */
export function guessColor(code: string, target: string): string {
  return code === target ? RIGHT_COLOR : heatColor(proximity(countryOf(code), countryOf(target)));
}

/** Risultato da condividere, con un quadratino per tentativo. */
export function shareText(g: CountryGame): string {
  const target = countryOf(g.target);
  const rows = g.guesses.map((code) => {
    if (code === g.target) return '🟩';
    const p = proximity(countryOf(code), target);
    return p >= 90 ? '🟥' : p >= 70 ? '🟧' : p >= 55 ? '🟨' : '⬜';
  });
  const head = g.mode === 'daily' ? `${COUNTRY_TITLE} del ${g.day}` : COUNTRY_TITLE;
  return `${head} · ${g.status === 'won' ? g.guesses.length : 'X'}/${MAX_GUESSES}\n${rows.join('')}`;
}
