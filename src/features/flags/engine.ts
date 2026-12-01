/**
 * Bandiere: indovina lo stato dalla bandiera nascosta.
 *
 * La bandiera è coperta da una griglia di caselle. A ogni tentativo sbagliato:
 * - si scoprono le caselle in cui la bandiera provata ha lo stesso colore di quella nascosta (nello stesso punto);
 * - si scoprono anche un paio di caselle a caso, così si va sempre avanti;
 * - si vedono distanza e direzione dallo stato provato a quello da indovinare.
 */
import { hashString, mulberry32 } from '@/features/game/engine/rng';
import { COUNTRIES, Country, GRID_COLS, GRID_ROWS } from './countries';

export const MAX_GUESSES = 6;
export const CELLS = GRID_COLS * GRID_ROWS;
/** Caselle scoperte a caso a ogni tentativo sbagliato. */
export const RANDOM_REVEAL = 2;

export type FlagMode = 'daily' | 'free';

export interface FlagGame {
  mode: FlagMode;
  /** Sfida del giorno: data "AAAA-MM-GG". */
  day?: string;
  target: string;
  guesses: string[];
  /** Caselle scoperte (indici nella griglia, riga per riga). */
  revealed: number[];
  status: 'playing' | 'won' | 'lost';
  seed: number;
}

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));
export const countryOf = (code: string): Country => BY_CODE.get(code)!;

// ---------- Ricerca dei nomi ----------

/** Minuscolo, senza accenti né apostrofi diversi, spazi singoli. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[-–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SEARCH = COUNTRIES.map((c) => ({ c, keys: [c.name, ...c.aliases].map(normalize) }));

/** Stato con questo nome esatto (o un suo nome alternativo). */
export function findCountry(input: string): Country | null {
  const q = normalize(input);
  if (!q) return null;
  return SEARCH.find((x) => x.keys.includes(q))?.c ?? null;
}

/** Suggerimenti mentre si scrive: prima chi inizia così, poi chi contiene il testo. */
export function suggest(input: string, exclude: string[] = [], limit = 6): Country[] {
  const q = normalize(input);
  if (!q) return [];
  const starts: Country[] = [];
  const contains: Country[] = [];
  for (const { c, keys } of SEARCH) {
    if (exclude.includes(c.code)) continue;
    if (keys.some((k) => k.startsWith(q) || k.split(' ').some((w) => w.startsWith(q)))) starts.push(c);
    else if (keys.some((k) => k.includes(q))) contains.push(c);
  }
  return [...starts, ...contains].slice(0, limit);
}

// ---------- Distanza e direzione ----------

const rad = (d: number) => (d * Math.PI) / 180;

/** Distanza in km tra i centri dei due stati. */
export function distanceKm(a: Country, b: Country): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}

/** Direzione (gradi, 0 = nord, in senso orario) per andare da `a` a `b`. */
export function bearing(a: Country, b: Country): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

/** Vicinanza in percentuale (100 = stesso stato, 0 = dall'altra parte del mondo). */
export function proximity(a: Country, b: Country): number {
  return Math.max(0, Math.round(100 * (1 - distanceKm(a, b) / 20000)));
}

// ---------- Colori ----------

function rgb(hex: string): [number, number, number] | null {
  if (hex === '-') return null;
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

const cellsOf = (c: Country) => c.colors.split(' ').map(rgb);

/** Due colori "uguali" a occhio (stesso rosso anche se di una tonalità diversa). */
export function sameColor(a: [number, number, number] | null, b: [number, number, number] | null): boolean {
  if (!a || !b) return false;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  // distanza pesata come la vede l'occhio (più sensibile al verde)
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) < 130;
}

/** Caselle in cui la bandiera provata ha lo stesso colore di quella nascosta. */
export function colorMatches(target: Country, guess: Country): number[] {
  const t = cellsOf(target);
  const g = cellsOf(guess);
  const out: number[] = [];
  for (let i = 0; i < CELLS; i++) if (sameColor(t[i], g[i])) out.push(i);
  return out;
}

// ---------- Partita ----------

/** Data locale "AAAA-MM-GG". */
export function todayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Ordine fisso (mescolato una volta) degli stati per le sfide del giorno: non si ripetono per mesi. */
const DAILY_ORDER = (() => {
  const codes = COUNTRIES.map((c) => c.code).sort();
  const rng = mulberry32(0x5eed_f1a6);
  for (let i = codes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [codes[i], codes[j]] = [codes[j], codes[i]];
  }
  return codes;
})();

/** Stato della sfida del giorno (uguale per tutti nello stesso giorno). */
export function dailyTarget(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  return DAILY_ORDER[((days % DAILY_ORDER.length) + DAILY_ORDER.length) % DAILY_ORDER.length];
}

export function newFlagGame(mode: FlagMode, seed: number, opts: { day?: string; avoid?: string } = {}): FlagGame {
  let target: string;
  if (mode === 'daily') target = dailyTarget(opts.day ?? todayKey());
  else {
    const rng = mulberry32(seed);
    do target = COUNTRIES[Math.floor(rng() * COUNTRIES.length)].code;
    while (target === opts.avoid && COUNTRIES.length > 1);
  }
  return { mode, day: mode === 'daily' ? (opts.day ?? todayKey()) : undefined, target, guesses: [], revealed: [], status: 'playing', seed };
}

/** Prova uno stato. Restituisce la partita aggiornata oppure un messaggio d'errore. */
export function guessFlag(g: FlagGame, code: string): FlagGame | string {
  if (g.status !== 'playing') return 'La partita è finita';
  if (!BY_CODE.has(code)) return 'Stato sconosciuto';
  if (g.guesses.includes(code)) return "L'hai già provato";
  const guesses = [...g.guesses, code];
  if (code === g.target) {
    return { ...g, guesses, revealed: Array.from({ length: CELLS }, (_, i) => i), status: 'won' };
  }
  const target = countryOf(g.target);
  const revealed = new Set(g.revealed);
  for (const i of colorMatches(target, countryOf(code))) revealed.add(i);
  // qualche casella a caso tra quelle ancora coperte (sempre le stesse per la stessa partita)
  const rng = mulberry32((g.seed ^ hashString(`${g.target}:${guesses.length}`)) >>> 0);
  const covered = Array.from({ length: CELLS }, (_, i) => i).filter((i) => !revealed.has(i));
  for (let k = 0; k < RANDOM_REVEAL && covered.length; k++) {
    revealed.add(covered.splice(Math.floor(rng() * covered.length), 1)[0]);
  }
  const lost = guesses.length >= MAX_GUESSES;
  return {
    ...g,
    guesses,
    revealed: lost ? Array.from({ length: CELLS }, (_, i) => i) : [...revealed].sort((a, b) => a - b),
    status: lost ? 'lost' : 'playing',
  };
}

/** Arrendersi: si scopre la bandiera e la partita conta come persa. */
export function giveUpFlag(g: FlagGame): FlagGame {
  if (g.status !== 'playing') return g;
  return { ...g, revealed: Array.from({ length: CELLS }, (_, i) => i), status: 'lost' };
}

/** Risultato da condividere, con un quadratino per tentativo. */
export function shareText(g: FlagGame): string {
  const target = countryOf(g.target);
  const rows = g.guesses.map((code) => {
    if (code === g.target) return '🟩';
    const p = proximity(countryOf(code), target);
    return p >= 90 ? '🟨' : p >= 70 ? '🟧' : '⬛';
  });
  const head = g.mode === 'daily' ? `Bandiere del ${g.day}` : 'Bandiere';
  return `${head} · ${g.status === 'won' ? g.guesses.length : 'X'}/${MAX_GUESSES}\n${rows.join('')}`;
}
