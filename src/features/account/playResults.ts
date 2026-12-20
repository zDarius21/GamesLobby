/**
 * Statistiche dell'account: invio al server dei risultati salvati sul telefono e riepilogo.
 * Ogni partita ha un id calcolato dai suoi dati: inviarla di nuovo non crea doppioni.
 * Il Sudoku e gli scacchi online il server li conosce già, quindi qui non si inviano.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CARD_GAMES } from '@/features/cards/catalog';
import { useCardStore } from '@/features/cards/store';
import { useCheckersStore } from '@/features/checkers/store';
import { useChessStore } from '@/features/chess/store';
import { useMinesStore } from '@/features/minesweeper/store';
import { rpc } from '@/features/multiplayer/api';
import { FREECELL_TITLE } from '@/features/solitaire/freecell';
import { ITALIAN_TITLE } from '@/features/solitaire/italian';
import { ITALIAN_PYRAMID_TITLE, PYRAMID_TITLE } from '@/features/solitaire/pyramid';
import { useFreecellStore, useItalianPyramidStore, useItalianStore, usePyramidStore } from '@/features/solitaire/store';
import { supabase } from '@/lib/supabase';

export type PlayMode = 'solo' | 'cpu' | 'online';
export type PlayOutcome = 'won' | 'lost' | 'draw';

export interface PlayResult {
  id: string;
  game: string;
  mode: PlayMode;
  outcome: PlayOutcome;
  duration_ms: number;
  opponents: string[];
  played_at: string;
}

/** Nome da mostrare per l'id del gioco salvato nel database. */
export function gameTitle(game: string): string {
  if (game in CARD_GAMES) return CARD_GAMES[game as keyof typeof CARD_GAMES].name;
  const names: Record<string, string> = {
    sudoku: 'Sudoku',
    chess: 'Scacchi',
    checkers: 'Dama',
    minesweeper: 'Campo minato',
    pyramid: PYRAMID_TITLE,
    'italian-pyramid': ITALIAN_PYRAMID_TITLE,
    freecell: FREECELL_TITLE,
    'italian-solitaire': ITALIAN_TITLE,
  };
  return names[game] ?? game;
}

/** "3 h 20 min", "45 min", "meno di un minuto". */
export function formatPlayTime(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return ms > 0 ? '< 1 min' : '0 min';
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} h ${min % 60} min` : `${min} min`;
}

/** Hash a 128 bit (cyrb128) scritto come UUID: stessa partita, stesso id. */
export function stableUuid(key: string): string {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < key.length; i++) {
    const k = key.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const hex = [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
  // versione 4 e variante RFC 4122, così l'id è un UUID valido ovunque
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const DAY_MS = 86_400_000;
const duration = (ms: number | undefined) => Math.min(Math.max(Math.round(ms ?? 0), 0), DAY_MS);
const iso = (t: number) => new Date(t).toISOString();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Risultati salvati sul telefono che il server non conosce già, giocati da `userId`.
 * Le partite da ospite non si inviano; quelle registrate prima di questa versione (senza `uid`)
 * vanno al primo account che le invia.
 */
export function collectPlayResults(userId: string): PlayResult[] {
  const out: PlayResult[] = [];
  const mine = (h: { uid?: string | null }) => h.uid === undefined || h.uid === userId;
  const add = (key: string, r: Omit<PlayResult, 'id'>) => out.push({ id: stableUuid(key), ...r });

  for (const h of useCardStore.getState().history) {
    if (!mine(h)) continue;
    const online = h.level === 'online';
    add(`card|${h.game}|${h.level}|${h.endedAt}`, {
      game: h.game,
      mode: online ? 'online' : 'cpu',
      outcome: h.outcome,
      duration_ms: duration(h.ms),
      opponents: online ? (h.opponents ?? []).filter((u) => UUID.test(u)).slice(0, 7) : [],
      played_at: iso(h.endedAt),
    });
  }
  for (const h of useChessStore.getState().history) {
    if (h.level === 'online' || !mine(h)) continue; // le partite online sono già nel database
    add(`chess|${h.level}|${h.endedAt}`, { game: 'chess', mode: 'cpu', outcome: h.outcome, duration_ms: duration(h.ms), opponents: [], played_at: iso(h.endedAt) });
  }
  for (const h of useCheckersStore.getState().history) {
    if (!mine(h)) continue;
    add(`checkers|${h.level}|${h.endedAt}`, { game: 'checkers', mode: 'cpu', outcome: h.outcome, duration_ms: duration(h.ms), opponents: [], played_at: iso(h.endedAt) });
  }
  for (const h of useMinesStore.getState().history) {
    if (!mine(h)) continue;
    add(`minesweeper|${h.difficulty}|${h.endedAt}`, {
      game: 'minesweeper',
      mode: 'solo',
      outcome: h.won ? 'won' : 'lost',
      duration_ms: duration(h.ms),
      opponents: [],
      played_at: iso(h.endedAt),
    });
  }
  const solitaires = [
    ['pyramid', usePyramidStore],
    ['italian-pyramid', useItalianPyramidStore],
    ['freecell', useFreecellStore],
    ['italian-solitaire', useItalianStore],
  ] as const;
  for (const [game, store] of solitaires) {
    for (const h of (store.getState() as { history: { mode: string; won: boolean; ms: number; endedAt: number; uid?: string | null }[] }).history) {
      if (!mine(h)) continue;
      add(`${game}|${h.mode}|${h.endedAt}`, { game, mode: 'solo', outcome: h.won ? 'won' : 'lost', duration_ms: duration(h.ms), opponents: [], played_at: iso(h.endedAt) });
    }
  }
  return out;
}

const SENT_KEY = 'playresults.sent.v1';
let running: Promise<void> | null = null;

/** Invia i risultati nuovi (se c'è un utente collegato). Non fallisce mai: ci si riprova la volta dopo. */
export function uploadPlayResults(): Promise<void> {
  running ??= doUpload().finally(() => {
    running = null;
  });
  return running;
}

async function doUpload() {
  if (!supabase) return;
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return;
    const raw = await AsyncStorage.getItem(SENT_KEY);
    const sent = new Set<string>(raw ? JSON.parse(raw) : []);
    const all = collectPlayResults(userId);
    const todo = all.filter((r) => !sent.has(r.id));
    if (todo.length === 0) return;
    for (let i = 0; i < todo.length; i += 100) {
      const chunk = todo.slice(i, i + 100).map((r) => ({ ...r, user_id: userId }));
      // tabella non tipizzata in database.types: client senza tipi
      const { error } = await (supabase as unknown as { from: (t: string) => any })
        .from('game_results')
        .upsert(chunk, { onConflict: 'id', ignoreDuplicates: true });
      if (error) return; // tabella mancante (migrazione non eseguita) o rete: si riprova dopo
      for (const r of chunk) sent.add(r.id);
    }
    // si tengono solo gli id ancora presenti sul telefono
    const present = new Set(all.map((r) => r.id));
    await AsyncStorage.setItem(SENT_KEY, JSON.stringify([...sent].filter((id) => present.has(id))));
  } catch {
    // nessuna connessione: si riprova alla prossima occasione
  }
}

export interface PlayStats {
  played: number;
  won: number;
  lost: number;
  draw: number;
  ms: number;
  online: number;
  days: number;
  first_at: string | null;
  best_streak: number;
  current_streak: number;
  longest_ms: number;
  games: { game: string; played: number; won: number; lost: number; draw: number; online: number; ms: number; last_at: string }[];
  rivals: {
    user_id: string;
    username: string | null;
    avatar_url: string | null;
    friend: boolean;
    played: number;
    won: number;
    lost: number;
    draw: number;
    last_at: string;
  }[];
}

/** Riepilogo dal server, dopo aver inviato i risultati nuovi. */
export async function loadPlayStats(): Promise<PlayStats> {
  await uploadPlayResults();
  return rpc<PlayStats>('my_play_stats');
}
