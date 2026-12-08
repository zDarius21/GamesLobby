/**
 * Indovina la nazione: indovina lo stato dalla sua sagoma.
 *
 * Si vede solo la forma del territorio principale dello stato. A ogni tentativo lo stato provato si colora sul
 * mappamondo (più è vicino, più il colore è caldo) e si vedono distanza, direzione e vicinanza.
 * Nomi, ricerca e distanze sono quelli di "Indovina la bandiera".
 */
import { COUNTRY_BOXES } from '@/features/flags/countryBoxes';
import { COUNTRIES } from '@/features/flags/countries';
import { countryOf, proximity } from '@/features/flags/engine';
import { mulberry32 } from '@/features/game/engine/rng';
import { dayNumber, todayKey } from '@/features/puzzle/stats';

export { todayKey };

export const MAX_GUESSES = 6;
/** Nome del gioco. */
export const COUNTRY_TITLE = 'Indovina la nazione';
/** Gli stati più piccoli di così (in gradi quadrati, circa 5000 km²) non escono da indovinare: non si vedono. */
export const MIN_TARGET_AREA = 0.4;

export type CountryMode = 'daily' | 'free';

export interface CountryGame {
  mode: CountryMode;
  /** Sfida del giorno: data "AAAA-MM-GG". */
  day?: string;
  target: string;
  guesses: string[];
  status: 'playing' | 'won' | 'lost';
}

/** Area approssimativa (gradi quadrati) del territorio principale di uno stato. */
export function mainArea(code: string): number {
  const b = COUNTRY_BOXES[code];
  if (!b) return 0;
  const [w, s, e, n] = b;
  return (e - w) * (n - s) * Math.cos((((s + n) / 2) * Math.PI) / 180);
}

/** Stati che possono uscire da indovinare (in ordine alfabetico di codice). */
export const TARGETS: string[] = COUNTRIES.map((c) => c.code)
  .filter((c) => mainArea(c) >= MIN_TARGET_AREA)
  .sort();

/** Centro del territorio principale (latitudine, longitudine). */
export function mainCenter(code: string): { lat: number; lng: number } {
  const b = COUNTRY_BOXES[code];
  if (!b) {
    const c = countryOf(code);
    return { lat: c.lat, lng: c.lng };
  }
  return { lat: (b[1] + b[3]) / 2, lng: (b[0] + b[2]) / 2 };
}

/** Raggio (in gradi d'arco) del territorio principale: dal centro a un angolo del riquadro. */
export function mainRadius(code: string): number {
  const b = COUNTRY_BOXES[code];
  if (!b) return 1;
  const r = Math.PI / 180;
  const { lat, lng } = mainCenter(code);
  const h =
    Math.sin(((b[3] - lat) * r) / 2) ** 2 + Math.cos(lat * r) * Math.cos(b[3] * r) * Math.sin(((b[2] - lng) * r) / 2) ** 2;
  return Math.max(0.3, (2 * Math.asin(Math.sqrt(h))) / r);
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
