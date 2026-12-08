/**
 * Online di "Indovina la parola", "Indovina la bandiera", "Indovina la nazione", "Indovina l'angolo", "Pixel Lettere"
 * e "Reflex tester"
 * (funzioni SQL in 20261205000001_puzzle_online.sql, 20261206000001_puzzle_rounds.sql e nelle migrazioni successive).
 * Sfida da 2 a 4 in 5 round: in ogni round la stessa soluzione per tutti e ognuno va avanti al suo ritmo;
 * più in fretta si indovina più punti si prendono, a parità vince chi finisce prima.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { AngleHint, MAX_ANGLE_GUESSES } from '@/features/angles/engine';
import { COUNTRY_TITLE, MAX_GUESSES as MAX_COUNTRY_GUESSES } from '@/features/country/engine';
import { countryOf, MAX_GUESSES } from '@/features/flags/engine';
import { mpErrorMessage, rpc } from '@/features/multiplayer/api';
import { MAX_PIXEL_GUESSES, PIXEL_TITLE } from '@/features/pixel/engine';
import { MAX_WORD_GUESSES } from '@/features/words/engine';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { PUZZLE_ROUNDS, PuzzleGameId, roundPoints, RoundResult } from './rounds';

export { PUZZLE_ROUNDS, puzzleRanking } from './rounds';
export type { PuzzleGameId, RoundResult } from './rounds';

export interface PuzzleRoomPlayer {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  /** Round in corso (da 1). */
  round: number;
  /** Tentativi nel round in corso. */
  attempts: number;
  /**
   * Progressi nel round in corso: parole = esiti per tentativo ("rpa.."), Pixel Lettere = lettere giuste per
   * tentativo ("ra..."), bandiere, nazioni e angoli = vicinanza in %.
   */
  pattern: (string | number)[];
  /** Esito del round in corso. */
  status: 'playing' | 'won' | 'lost';
  finished_at: string | null;
  /** Punti dei round finiti. */
  score: number;
  /** Un elemento per round finito. */
  results: RoundResult[];
  /** Ha finito tutti i round (o ha abbandonato). */
  done: boolean;
  done_at: string | null;
  left: boolean;
  /** Quando è iniziato il round in corso (migrazione 20261210000001). */
  round_started_at?: string | null;
}

/** Un mio tentativo: parola e Pixel Lettere {w, m} (m nel formato del gioco), bandiera e nazione {c, p}, angolo {v, h}. */
export type PuzzleGuess = { w: string; m: string } | { c: string; p: number } | { v: number; h: AngleHint } | { ms: number | null };

export interface PuzzleRoomState {
  room: {
    id: string;
    code: string;
    game: PuzzleGameId;
    host_id: string;
    status: 'lobby' | 'playing' | 'finished';
    rounds: number;
    started_at: string | null;
    finished_at: string | null;
    rematch_id: string | null;
    rematch_by: string | null;
  };
  players: PuzzleRoomPlayer[];
  /** I miei tentativi nel round in corso e le caselle scoperte della bandiera. */
  me: { guesses: PuzzleGuess[]; revealed: number[] };
  /** Soluzione del round in corso: bandiera, nazione e angolo sempre (servono per il disegno), parola a round finito. */
  target: string | null;
  /** Angolo: rotazione del disegno, in gradi. */
  rotation: number | null;
  /** Soluzioni dei round che ho già finito (tutte a sfida finita). */
  solutions: string[];
  /** Ora del server quando è stato letto lo stato (per il conto alla rovescia). */
  server_now?: string;
  /** Durata massima di un round in millisecondi (null = senza limite; parola: 3 minuti, Pixel Lettere: 4). */
  round_limit_ms?: number | null;
}

export interface PuzzleInvite {
  room_id: string;
  code: string;
  game: PuzzleGameId;
  from_username: string;
  created_at: string;
}

export interface MyPuzzleRoom {
  room_id: string;
  code: string;
  status: 'lobby' | 'playing';
  players: number;
}

export const PUZZLE_MAX_PLAYERS = 4;
export const PUZZLE_GAME_NAMES: Record<PuzzleGameId, string> = {
  flags: 'Indovina la bandiera',
  country: COUNTRY_TITLE,
  words: 'Indovina la parola',
  angles: "Indovina l'angolo",
  pixel: PIXEL_TITLE,
  reflex: 'Reflex tester',
};
export const PUZZLE_MAX_GUESSES: Record<PuzzleGameId, number> = {
  flags: MAX_GUESSES,
  country: MAX_COUNTRY_GUESSES,
  words: MAX_WORD_GUESSES,
  angles: MAX_ANGLE_GUESSES,
  pixel: MAX_PIXEL_GUESSES,
  reflex: 1,
};
/** "Tutti hanno …" */
export const PUZZLE_SAME: Record<PuzzleGameId, string> = {
  flags: 'la stessa bandiera',
  country: 'lo stesso stato',
  words: 'la stessa parola',
  angles: 'lo stesso angolo',
  pixel: 'la stessa parola',
  reflex: 'la stessa attesa prima del verde',
};
/** Minuti per ogni round, nei giochi che hanno un limite (lo stesso di private.puzzle_round_ms nel database). */
export const PUZZLE_ROUND_MINUTES: Partial<Record<PuzzleGameId, number>> = { words: 3, pixel: 4 };
/** Scheda Online di ogni gioco. */
export const PUZZLE_ONLINE_TAB = {
  flags: '/flags/online',
  country: '/country/online',
  words: '/words/online',
  angles: '/angles/online',
  pixel: '/pixel/online',
  reflex: '/reflex/online',
} as const satisfies Record<PuzzleGameId, string>;

/** Come si scrive una soluzione: "Italia", "CANTO", "137°". */
export function answerLabel(game: PuzzleGameId, target: string): string {
  if (game === 'flags' || game === 'country') return countryOf(target).name;
  if (game === 'angles') return `${target}°`;
  if (game === 'reflex') return `attesa ${(Number(target) / 1000).toFixed(1).replace('.', ',')} s`;
  return target.toUpperCase();
}

/** Regola "Online" per la pagina delle regole del gioco. */
export function puzzleOnlineRule(game: PuzzleGameId): { title: string; body: string } {
  if (game === 'reflex') {
    return {
      title: 'Online',
      body:
        `Sfida da 2 a ${PUZZLE_MAX_PLAYERS} amici in ${PUZZLE_ROUNDS} round. In ogni round tutti aspettano lo stesso tempo prima del verde, ` +
        'ognuno quando vuole. Ogni round vale 1000 punti meno i millisecondi del tuo tempo (250 ms = 750 punti); partire prima ' +
        'o metterci un secondo o più vale 0. Vince chi fa più punti; a parità, chi finisce prima. Vedi i tempi degli altri round per round.',
    };
  }
  const max = PUZZLE_MAX_GUESSES[game];
  const minutes = PUZZLE_ROUND_MINUTES[game];
  const timer = minutes ? `Per ogni parola hai ${minutes} minuti: allo scadere il round è perso. ` : '';
  return {
    title: 'Online',
    body:
      `Sfida da 2 a ${PUZZLE_MAX_PLAYERS} amici in ${PUZZLE_ROUNDS} round. In ogni round tutti hanno ${PUZZLE_SAME[game]} ` +
      'e giocano ognuno per conto suo; finito un round si passa al successivo. ' +
      timer +
      `Indovinare dà punti: ${roundPoints(max, 1, true)} al primo tentativo, uno in meno per ogni tentativo in più ` +
      `(${roundPoints(max, max, true)} all'ultimo). Vince chi fa più punti; a parità, chi finisce prima. ` +
      'Vedi i progressi degli altri senza scoprire le loro risposte.',
  };
}

const MIGRATION_NEEDED = "Per giocare online servono le ultime migrazioni del database (fino a 20261215000001_country_online.sql)";

const EXTRA: Record<string, string> = {
  unknown_word: 'Parola non presente nel dizionario',
  invalid_word: 'Servono 5 lettere',
  unknown_country: 'Stato sconosciuto',
  invalid_angle: 'Scrivi un numero da 0 a 360',
  invalid_time: 'Tempo non valido',
  already_tried: "L'hai già provato",
  round_in_progress: 'Il round è ancora in corso',
  room_not_finished: 'La partita non è ancora finita',
  puzzle_data_missing: 'Mancano parole e bandiere sul server: esegui la migrazione 20261205000002_puzzle_data.sql',
  // il server non conosce il gioco (l'angolo è arrivato con la migrazione dei round, Pixel Lettere e la nazione con la loro)
  invalid_game: MIGRATION_NEEDED,
  puzzle_rooms_game_check: MIGRATION_NEEDED,
};

export function puzzleErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  for (const k of Object.keys(EXTRA)) if (msg.includes(k)) return EXTRA[k];
  if (/could not find the function|puzzle_/i.test(msg) && /function|relation/i.test(msg)) return MIGRATION_NEEDED;
  return mpErrorMessage(e);
}

/** Valori predefiniti se il server non ha ancora la migrazione dei round (stanze di un round solo). */
function normalize(s: PuzzleRoomState): PuzzleRoomState {
  return {
    ...s,
    room: { ...s.room, rounds: s.room.rounds ?? 1 },
    players: s.players.map((p) => ({
      ...p,
      round: p.round ?? 1,
      score: p.score ?? 0,
      results: p.results ?? [],
      done: p.done ?? p.status !== 'playing',
      done_at: p.done_at ?? p.finished_at,
    })),
    rotation: s.rotation ?? null,
    solutions: s.solutions ?? (s.target && s.room.game === 'words' ? [s.target] : []),
  };
}

export const createPuzzleRoom = (game: PuzzleGameId) => rpc<string>('create_puzzle_room', { p_game: game });
export const joinPuzzleRoom = (code: string) => rpc<string>('join_puzzle_room', { p_code: code });
export const leavePuzzleRoom = (room: string) => rpc<void>('leave_puzzle_room', { p_room: room });
export const startPuzzleRoom = (room: string) => rpc<void>('start_puzzle_room', { p_room: room });
export const invitePuzzleFriend = (room: string, friend: string) =>
  rpc<void>('invite_to_puzzle_room', { p_room: room, p_friend: friend });
export const dismissPuzzleInvite = (room: string) => rpc<void>('dismiss_puzzle_invite', { p_room: room });
export const myPuzzleInvites = () => rpc<PuzzleInvite[]>('my_puzzle_invites');
export const myPuzzleRooms = (game: PuzzleGameId) => rpc<MyPuzzleRoom[]>('my_puzzle_rooms', { p_game: game });
export const puzzleGuess = (room: string, value: string) => rpc<void>('puzzle_guess', { p_room: room, p_value: value });
export const puzzleNextRound = (room: string) => rpc<void>('puzzle_next_round', { p_room: room });
/** Tempo del round scaduto: il round in corso è perso (il server controlla che sia davvero scaduto). */
export const puzzleTimeout = (room: string) => rpc<void>('puzzle_timeout', { p_room: room });
export const rematchPuzzleRoom = (room: string) => rpc<string>('rematch_puzzle_room', { p_room: room });
export const getPuzzleRoom = async (room: string) => normalize(await rpc<PuzzleRoomState>('get_puzzle_room', { p_room: room }));

/** Stato della stanza aggiornato in tempo reale (stanza e progressi dei giocatori). */
export function usePuzzleRoom(roomId: string) {
  const [state, setState] = useState<PuzzleRoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const loading = useRef(false);
  const again = useRef(false);

  const reload = useCallback(async () => {
    // una ricarica alla volta; se ne arriva un'altra nel frattempo, si rifà alla fine
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        again.current = false;
        setState(await getPuzzleRoom(roomId));
        setError(null);
      } while (again.current);
    } catch (e) {
      const msg = puzzleErrorMessage(e);
      if (/stanza chiusa|Non fai parte/.test(msg)) setClosed(true);
      else setError(msg);
    } finally {
      loading.current = false;
    }
  }, [roomId]);

  useEffect(() => {
    reload();
    if (!supabase) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`puzzle-room:${roomId}`))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'puzzle_rooms', filter: `id=eq.${roomId}` }, reload)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'puzzle_rooms' }, (p) => {
        if ((p.old as { id?: string }).id === roomId) setClosed(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'puzzle_room_players', filter: `room_id=eq.${roomId}` }, reload)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') reload();
      });
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') reload();
    });
    // rete di sicurezza se un evento in tempo reale va perso
    const poll = setInterval(reload, 10000);
    return () => {
      clearInterval(poll);
      appSub.remove();
      sb.removeChannel(ch);
    };
  }, [roomId, reload]);

  return { state, error, closed, reload };
}
