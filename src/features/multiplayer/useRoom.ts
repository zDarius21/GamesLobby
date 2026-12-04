import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { getRoom, mpErrorMessage } from './api';
import type { Player, RoomInfo, RoomState, SharedCell } from './types';

/**
 * Stato di una stanza sincronizzato in tempo reale con Supabase Realtime:
 * stato della stanza, giocatori (percentuali) e celle condivise.
 */
export function useRoom(roomId: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const loadingRef = useRef(false);

  const reload = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      setState(await getRoom(roomId));
      setError(null);
    } catch (e) {
      const msg = mpErrorMessage(e);
      // La stanza non esiste più (l'host l'ha chiusa) oppure siamo stati rimossi.
      if (/stanza chiusa|Non fai parte/.test(msg)) setClosed(true);
      else setError(msg);
    } finally {
      loadingRef.current = false;
    }
  }, [roomId]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!supabase) return;
    const sb = supabase;
    const channel = sb
      .channel(uniqueTopic(`room:${roomId}`))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, (p) => {
        const next = p.new as Partial<RoomInfo>;
        setState((s) => {
          if (!s) return s;
          // Passaggio lobby → partita: serve ricaricare (griglia personale).
          if (s.room.status === 'lobby' && next.status === 'playing') {
            setTimeout(reload, 0);
          }
          return {
            ...s,
            room: {
              ...s.room,
              status: next.status ?? s.room.status,
              winner_id: next.winner_id ?? s.room.winner_id,
              started_at: next.started_at ?? s.room.started_at,
              finished_at: next.finished_at ?? s.room.finished_at,
            },
          };
        });
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'rooms' }, (p) => {
        if ((p.old as { id?: string }).id === roomId) setClosed(true);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_players', filter: `room_id=eq.${roomId}` }, () => {
        reload(); // serve username e avatar del nuovo arrivato
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_players' }, (p) => {
        if ((p.old as { room_id?: string }).room_id === roomId) reload();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'room_players', filter: `room_id=eq.${roomId}` }, (p) => {
        const u = p.new as Partial<Player> & { user_id: string };
        setState((s) =>
          s && {
            ...s,
            players: s.players.map((pl) =>
              pl.user_id === u.user_id
                ? {
                    ...pl,
                    progress: u.progress ?? pl.progress,
                    mistakes: u.mistakes ?? pl.mistakes,
                    finished_at: u.finished_at ?? pl.finished_at,
                    out_at: u.out_at ?? pl.out_at,
                    out_reason: u.out_reason ?? pl.out_reason,
                  }
                : pl,
            ),
          },
        );
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_cells', filter: `room_id=eq.${roomId}` }, (p) => {
        const c = p.new as SharedCell;
        setState((s) => (s && !s.cells.some((x) => x.idx === c.idx) ? { ...s, cells: [...s.cells, c] } : s));
      })
      .subscribe((status) => {
        // Dopo una riconnessione ricarichiamo per non perdere eventi.
        if (status === 'SUBSCRIBED') reload();
      });

    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') reload();
    });

    return () => {
      appSub.remove();
      sb.removeChannel(channel);
    };
  }, [roomId, reload]);

  return { state, setState, error, closed, reload };
}
