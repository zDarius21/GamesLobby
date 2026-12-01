/**
 * Online di "Indovina la parola" e "Indovina la bandiera" (funzioni SQL in 20261205000001_puzzle_online.sql).
 * Sfida da 2 a 4: stessa parola o bandiera per tutti; vince chi indovina con meno tentativi, poi chi fa prima.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { mpErrorMessage, rpc } from '@/features/multiplayer/api';
import { supabase } from '@/lib/supabase';

export type PuzzleGameId = 'flags' | 'words';

export interface PuzzleRoomPlayer {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  attempts: number;
  /** Parole: esiti per tentativo ("rpa.." r = giusta, p = presente, a = assente); bandiere: vicinanza in %. */
  pattern: (string | number)[];
  status: 'playing' | 'won' | 'lost';
  finished_at: string | null;
  left: boolean;
}

export interface PuzzleRoomState {
  room: {
    id: string;
    code: string;
    game: PuzzleGameId;
    host_id: string;
    status: 'lobby' | 'playing' | 'finished';
    started_at: string | null;
    finished_at: string | null;
    rematch_id: string | null;
    rematch_by: string | null;
  };
  players: PuzzleRoomPlayer[];
  /** I miei tentativi: parole {w, m}, bandiere {c, p}; caselle scoperte della bandiera. */
  me: { guesses: ({ w: string; m: string } | { c: string; p: number })[]; revealed: number[] };
  /** Bandiere: lo stato da indovinare (serve per l'immagine); parole: la soluzione a partita finita. */
  target: string | null;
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
  words: 'Indovina la parola',
};

const EXTRA: Record<string, string> = {
  unknown_word: 'Parola non presente nel dizionario',
  invalid_word: 'Servono 5 lettere',
  unknown_country: 'Stato sconosciuto',
  already_tried: "L'hai già provato",
  room_not_finished: 'La partita non è ancora finita',
  puzzle_data_missing: 'Mancano parole e bandiere sul server: esegui la migrazione 20261205000002_puzzle_data.sql',
  invalid_game: 'Gioco non valido',
};

export function puzzleErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  for (const k of Object.keys(EXTRA)) if (msg.includes(k)) return EXTRA[k];
  if (/could not find the function|puzzle_/i.test(msg) && /function|relation/i.test(msg)) {
    return "Per giocare online serve l'ultima migrazione del database (20261205000001_puzzle_online.sql)";
  }
  return mpErrorMessage(e);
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
export const rematchPuzzleRoom = (room: string) => rpc<string>('rematch_puzzle_room', { p_room: room });
export const getPuzzleRoom = (room: string) => rpc<PuzzleRoomState>('get_puzzle_room', { p_room: room });

/** Classifica: prima chi ha indovinato (meno tentativi, poi chi ha fatto prima), poi gli altri. */
export function puzzleRanking(players: PuzzleRoomPlayer[]): PuzzleRoomPlayer[] {
  const t = (p: PuzzleRoomPlayer) => (p.finished_at ? Date.parse(p.finished_at) : Infinity);
  return [...players].sort((a, b) => {
    const wa = a.status === 'won' ? 0 : 1;
    const wb = b.status === 'won' ? 0 : 1;
    if (wa !== wb) return wa - wb;
    if (a.status === 'won') return a.attempts - b.attempts || t(a) - t(b);
    return b.attempts - a.attempts;
  });
}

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
      .channel(`puzzle-room:${roomId}`)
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
