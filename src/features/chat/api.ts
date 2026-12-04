/**
 * Chat delle stanze online (migrazione 20261207000001_room_chat.sql): carte, scacchi, giochi del giorno e Sudoku.
 * I messaggi arrivano in tempo reale; si leggono solo le chat delle proprie stanze.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { rpc } from '@/features/multiplayer/api';
import { supabase, uniqueTopic } from '@/lib/supabase';

export type ChatKind = 'card' | 'chess' | 'puzzle' | 'sudoku';

export interface ChatMessage {
  id: number;
  user_id: string;
  username: string | null;
  body: string;
  created_at: string;
}

export const CHAT_MAX_LENGTH = 300;

/** Frasi pronte, per scrivere al volo durante la partita. */
export const QUICK_MESSAGES = ['Ciao! 👋', 'Bella! 👏', 'Dai! 💪', 'Ops 😅', 'Che fortuna! 🍀', 'Rivincita? 🔁', 'GG 🤝'];

const ERRORS: Record<string, string> = {
  chat_too_fast: 'Stai scrivendo troppo in fretta, aspetta un attimo',
  message_too_long: `Massimo ${CHAT_MAX_LENGTH} caratteri`,
  empty_message: 'Scrivi qualcosa',
  not_member: 'Non fai parte di questa stanza',
};

export function chatErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  for (const k of Object.keys(ERRORS)) if (msg.includes(k)) return ERRORS[k];
  if (/could not find the function|room_messages/i.test(msg)) return 'Per la chat serve la migrazione 20261207000001_room_chat.sql';
  if (/network|fetch/i.test(msg)) return 'Connessione assente. Riprova.';
  return msg;
}

export const sendRoomMessage = (kind: ChatKind, room: string, body: string) =>
  rpc<void>('send_room_message', { p_kind: kind, p_room: room, p_body: body });
export const getRoomMessages = (kind: ChatKind, room: string) =>
  rpc<ChatMessage[]>('get_room_messages', { p_kind: kind, p_room: room });

/** Messaggi della stanza, aggiornati in tempo reale (con una ricarica di sicurezza ogni tanto). */
export function useRoomChat(kind: ChatKind, roomId: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((cur) => {
      const byId = new Map(cur.map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, m);
      return [...byId.values()].sort((a, b) => a.id - b.id).slice(-150);
    });
  }, []);

  const reload = useCallback(() => {
    getRoomMessages(kind, roomId)
      .then((list) => {
        if (!alive.current) return;
        merge(list);
        setError(null);
      })
      .catch((e) => alive.current && setError(chatErrorMessage(e)))
      .finally(() => alive.current && setLoaded(true));
  }, [kind, roomId, merge]);

  useEffect(() => {
    alive.current = true;
    reload();
    if (!supabase) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`chat:${roomId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` }, (p) => {
        const m = p.new as ChatMessage & { kind?: string };
        if (m && m.kind === kind) merge([m]);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') reload();
      });
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') reload();
    });
    const poll = setInterval(reload, 20000);
    return () => {
      alive.current = false;
      clearInterval(poll);
      appSub.remove();
      sb.removeChannel(ch);
    };
  }, [kind, roomId, reload, merge]);

  const send = useCallback(
    async (body: string) => {
      await sendRoomMessage(kind, roomId, body);
      reload();
    },
    [kind, roomId, reload],
  );

  return { messages, loaded, error, send };
}
