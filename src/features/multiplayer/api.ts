import type { Difficulty } from '@/features/game/engine/types';
import type { FriendshipListItem, RoomMode } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import type { ActiveRoom, Invite, MoveResult, RoomState } from './types';

function client() {
  if (!supabase) throw new Error('Supabase non configurato');
  return supabase;
}

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Accedi per giocare online',
  username_required: 'Scegli prima uno username nel profilo',
  user_not_found: 'Nessun giocatore con questo username',
  cannot_add_self: 'Non puoi aggiungere te stesso',
  request_not_found: 'Richiesta non più valida',
  room_not_found: 'Codice non valido o stanza chiusa',
  room_full: 'La stanza è piena (massimo 4 giocatori)',
  room_already_started: 'La partita è già iniziata',
  not_enough_players: 'Servono almeno 2 giocatori',
  not_host: "Solo chi ha creato la stanza può avviarla",
  not_friends: 'Puoi invitare solo i tuoi amici',
  not_member: 'Non fai parte di questa stanza',
  room_not_playing: 'La partita non è in corso',
  player_out: 'Sei fuori da questa partita',
  race_only: 'Disponibile solo in Gara',
  daily_finished: 'Hai già completato la sfida di oggi',
  daily_not_started: 'Sfida non avviata',
  given_cell: 'Questa cella fa parte del puzzle',
  no_puzzles: 'Puzzle non disponibili: esegui le migrazioni SQL',
  room_not_finished: 'La partita non è ancora finita',
  'rematch_room': "Per rigiocare serve l'ultima migrazione del database (20261202000001_rematch.sql)",
  'rematch_card_room': "Per rigiocare serve l'ultima migrazione del database (20261202000001_rematch.sql)",
};

/** Messaggio leggibile per gli errori delle funzioni del server. */
export function mpErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as any).message) : String(e);
  for (const key of Object.keys(MESSAGES)) if (msg.includes(key)) return MESSAGES[key];
  if (/network|fetch/i.test(msg)) return 'Connessione assente. Riprova.';
  if (/could not find the function/i.test(msg)) return 'Funzioni online mancanti: esegui le migrazioni della Fase 2';
  return msg;
}

/** Rigioca: crea la nuova stanza o entra in quella già proposta da un altro giocatore. */
export const rematchRoom = (room: string) => rpc<string>('rematch_room', { p_room: room });

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (client().rpc as any)(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// --- Amici
export const listFriendships = () => rpc<FriendshipListItem[]>('list_friendships');
export const sendFriendRequest = (username: string) =>
  rpc<'sent' | 'accepted' | 'already_friends' | 'already_sent'>('send_friend_request', { p_username: username });
export const respondFriendRequest = (id: string, accept: boolean) =>
  rpc<void>('respond_friend_request', { p_id: id, p_accept: accept });
export const removeFriendship = (id: string) => rpc<void>('remove_friendship', { p_id: id });

export async function searchUsers(query: string, myId: string) {
  const q = query.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (q.length < 2) return [];
  const { data, error } = await client()
    .from('profiles')
    .select('id, username, avatar_url')
    .ilike('username', `${q}%`)
    .neq('id', myId)
    .not('username', 'is', null)
    .order('username')
    .limit(20);
  if (error) throw error;
  return data as { id: string; username: string; avatar_url: string | null }[];
}

// --- Stanze
export const createRoom = (mode: RoomMode, difficulty: Difficulty) =>
  rpc<string>('create_room', { p_mode: mode, p_difficulty: difficulty });
export const joinRoom = (code: string) => rpc<string>('join_room', { p_code: code });
export const leaveRoom = (roomId: string) => rpc<void>('leave_room', { p_room: roomId });
export const startRoom = (roomId: string) => rpc<void>('start_room', { p_room: roomId });
export const inviteToRoom = (roomId: string, friendId: string) =>
  rpc<void>('invite_to_room', { p_room: roomId, p_friend: friendId });
export const dismissInvite = (roomId: string) => rpc<void>('dismiss_invite', { p_room: roomId });
export const getRoom = (roomId: string) => rpc<RoomState>('get_room', { p_room: roomId });
export const submitMove = (roomId: string, idx: number, value: number) =>
  rpc<MoveResult>('submit_move', { p_room: roomId, p_idx: idx, p_value: value });
export const surrender = (roomId: string) => rpc<void>('surrender', { p_room: roomId });
export const myOnlineStats = () =>
  rpc<import('@/features/stats/OnlineStatsView').OnlineStats>('my_online_stats');
export const myInvites = () => rpc<Invite[]>('my_invites');
export const myActiveRooms = () => rpc<ActiveRoom[]>('my_active_rooms');
