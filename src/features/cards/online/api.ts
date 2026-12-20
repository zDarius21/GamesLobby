/** Stanze online dei giochi di carte: funzioni SQL (attesa, inviti) ed Edge Function "card-game" (partita). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { mpErrorMessage, rpc } from '@/features/multiplayer/api';
import { supabase, uniqueTopic } from '@/lib/supabase';
import type { CardMove, CardState } from '../engine/auto';
import type { AiLevel, CardGameId } from '../engine/deck';
import type { PokerOptions } from '../engine/poker';

export interface CardRoomPlayer {
  user_id: string;
  seat: number;
  left: boolean;
  username: string | null;
  avatar_url: string | null;
}

export interface CardRoom {
  id: string;
  code: string;
  game: CardGameId;
  host_id: string;
  bot_level: AiLevel;
  seats: number;
  /** Quante persone possono sedersi (chi ha creato la stanza compreso); null = tutti i posti. */
  humans?: number | null;
  status: 'lobby' | 'playing' | 'finished';
  players: CardRoomPlayer[];
}

export interface CardInvite {
  room_id: string;
  code: string;
  game: CardGameId;
  from_username: string;
  created_at: string;
}

export interface MyCardRoom {
  room_id: string;
  code: string;
  game: CardGameId;
  status: 'lobby' | 'playing';
  players: number;
  seats: number;
}

/** Vista della partita per questo giocatore (lui è sempre il posto 0). */
export interface CardViewRow {
  seat: number;
  view: CardState;
  meta: { names: string[]; bots: number[]; ready: number[]; game: CardGameId };
  version: number;
}

const EXTRA: Record<string, string> = {
  // prima di p_goal e p_options: il messaggio del server elenca tutti i parametri
  p_humans: "Per scegliere quanti amici aspettare serve l'ultima migrazione del database (20261218000001_card_humans.sql)",
  invalid_humans: 'Numero di amici non valido',
  room_full: 'La stanza è al completo: non aspetta altri giocatori',
  seat_taken: 'Posto già occupato',
  invalid_seat: 'Posto non valido',
  invalid_seats: "Numero di giocatori non valido per questo gioco (hai eseguito l'ultima migrazione del database?)",
  // il server non conosce ancora il gioco (manca la migrazione)
  card_rooms_game_check:
    "Per giocare online a questo gioco serve l'ultima migrazione del database (20261213000001_burraco_online.sql per il Burraco, 20261217000001_uno_online.sql per l'UNO)",
  invalid_goal: "Lunghezza della partita non valida per questo gioco (hai eseguito l'ultima migrazione del database?)",
  invalid_options: 'Impostazioni della partita non valide',
  p_options: "Per scegliere i bui del poker serve l'ultima migrazione del database (20261211000001_poker_options.sql)",
  p_goal: "Per scegliere la lunghezza della partita serve l'ultima migrazione del database (20261203000001_card_goal.sql)",
  conflict: 'Mossa arrivata in ritardo, riprova',
  unknown_op: 'Operazione non valida',
  left_room: 'Hai abbandonato questa partita: al tuo posto gioca il computer',
};

export function cardErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  for (const k of Object.keys(EXTRA)) if (msg.includes(k)) return EXTRA[k];
  if (/Failed to send a request|FunctionsFetchError|not found/i.test(msg) && /function/i.test(msg)) {
    return 'Server delle carte non pubblicato: segui il README (Edge Function "card-game")';
  }
  return mpErrorMessage(e);
}

/**
 * `seats`: solo per i giochi che si possono fare in 2 o in 4 (serve la migrazione 20261201000001).
 * `goal`: lunghezza della partita per Briscola, Tresette, Burraco e Blackjack, fiches iniziali per il Poker
 * (serve la migrazione 20261203000001; per il Poker la 20261211000001, per il Burraco la 20261213000001).
 * `poker`: bui iniziali, aumento e ogni quante mani salgono (migrazione 20261211000001).
 * `humans`: quante persone aspettare, chi crea compreso (migrazione 20261218000001); senza, tutti i posti.
 */
export const createCardRoom = (
  game: CardGameId,
  level: AiLevel,
  seats?: number,
  goal?: number,
  poker?: PokerOptions,
  humans?: number,
) =>
  rpc<string>('create_card_room', {
    p_game: game,
    p_level: level,
    ...(seats ? { p_seats: seats } : {}),
    ...(goal !== undefined ? { p_goal: goal } : {}),
    ...(poker ? { p_options: poker } : {}),
    ...(humans ? { p_humans: humans } : {}),
  });
export const joinCardRoom = (code: string) => rpc<string>('join_card_room', { p_code: code });
export const leaveCardRoom = (room: string) => rpc<void>('leave_card_room', { p_room: room });
export const chooseCardSeat = (room: string, seat: number) => rpc<void>('choose_card_seat', { p_room: room, p_seat: seat });
export const inviteToCardRoom = (room: string, friend: string) =>
  rpc<void>('invite_to_card_room', { p_room: room, p_friend: friend });
export const dismissCardInvite = (room: string) => rpc<void>('dismiss_card_invite', { p_room: room });
export const getCardRoom = (room: string) => rpc<CardRoom>('get_card_room', { p_room: room });
export const myCardInvites = () => rpc<CardInvite[]>('my_card_invites');
export const myCardRooms = () => rpc<MyCardRoom[]>('my_card_rooms');
/** Rigioca: crea la nuova stanza (stesso gioco, livello e posti) o entra in quella già proposta. */
/** "Sono ancora qui" (migrazione 20261207000001): chi smette di mandarlo viene sostituito dal computer. */
export const pingCardRoom = (room: string) => rpc<void>('ping_card_room', { p_room: room });
export const rematchCardRoom = (room: string) => rpc<string>('rematch_card_room', { p_room: room });

/**
 * Chiama l'arbitro della partita sul server. Se la partita è cambiata restituisce la nuova vista di chi chiama
 * (dalla versione della funzione che la manda): passala a `applyView` di useCardRoom per mostrarla subito,
 * senza aspettare l'evento in tempo reale.
 */
export async function cardGameOp(
  roomId: string,
  op: 'start' | 'move' | 'step' | 'ready' | 'leave' | 'idle',
  extra: { move?: CardMove; version?: number } = {},
): Promise<CardViewRow | undefined> {
  if (!supabase) throw new Error('Supabase non configurato');
  const { data, error } = await supabase.functions.invoke('card-game', { body: { room_id: roomId, op, ...extra } });
  if (error) {
    // Il corpo della risposta contiene il codice d'errore del server.
    let detail = error.message;
    try {
      const ctx = (error as any).context;
      if (ctx?.json) detail = (await ctx.json())?.error ?? detail;
    } catch {
      // ignora
    }
    throw new Error(detail);
  }
  if (data?.error) throw new Error(data.error);
  return data?.view ?? undefined;
}

/** Stanza + vista della partita, aggiornate in tempo reale. */
export function useCardRoom(roomId: string, userId: string | undefined) {
  const [room, setRoom] = useState<CardRoom | null>(null);
  const [view, setView] = useState<CardViewRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const versionRef = useRef(0);

  const refreshRoom = useCallback(() => {
    getCardRoom(roomId)
      .then(setRoom)
      .catch((e) => setError(cardErrorMessage(e)));
  }, [roomId]);

  /** Mostra una vista se non è più vecchia di quella che c'è (arrivano dal server, dal tempo reale e dal controllo). */
  const applyView = useCallback((row: CardViewRow | null | undefined) => {
    if (!row || row.version < versionRef.current) return;
    versionRef.current = row.version;
    setView({ seat: row.seat, view: row.view, meta: row.meta, version: row.version });
  }, []);

  const refreshView = useCallback(async () => {
    if (!supabase || !userId) return;
    const { data } = await (supabase as any)
      .from('card_views')
      .select('seat, view, meta, version')
      .eq('room_id', roomId)
      .eq('user_id', userId)
      .maybeSingle();
    applyView(data as CardViewRow | null);
  }, [roomId, userId, applyView]);

  useEffect(() => {
    refreshRoom();
    refreshView();
    if (!supabase || !userId) return;
    const ch = supabase
      .channel(uniqueTopic(`card-room-${roomId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'card_rooms', filter: `id=eq.${roomId}` }, refreshRoom)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'card_room_players', filter: `room_id=eq.${roomId}` },
        refreshRoom,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'card_views', filter: `user_id=eq.${userId}` },
        (payload: any) => {
          const row = payload.new as (CardViewRow & { room_id: string }) | undefined;
          if (!row || row.room_id !== roomId) return;
          applyView(row);
        },
      )
      .subscribe();
    // Rete di sicurezza se un evento in tempo reale va perso.
    const poll = setInterval(() => {
      refreshView();
      refreshRoom();
    }, 8000);
    return () => {
      clearInterval(poll);
      supabase?.removeChannel(ch);
    };
  }, [roomId, userId, refreshRoom, refreshView, applyView]);

  return { room, view, error, refreshRoom, refreshView, applyView };
}
