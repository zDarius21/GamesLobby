import type { RealtimeChannel } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { supabase } from '@/lib/supabase';

/**
 * Chi è online adesso: ogni utente collegato con l'app in primo piano entra nel canale Realtime Presence
 * condiviso `presence:online` (chiave = il suo id). Quando l'app va in background, si chiude o perde la rete
 * esce dal canale (con la rete persa Supabase se ne accorge entro una trentina di secondi).
 * Il nome del canale deve essere lo stesso per tutti, quindi qui NON si usa `uniqueTopic`: il provider è
 * montato una volta sola nel layout principale.
 */
const ONLINE_TOPIC = 'presence:online';

const PresenceContext = createContext<ReadonlySet<string>>(new Set());

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());
  const [active, setActive] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!supabase || !userId || !active) {
      setOnline(new Set());
      return;
    }
    const sb = supabase;
    const ch: RealtimeChannel = sb.channel(ONLINE_TOPIC, { config: { presence: { key: userId } } });
    ch.on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(ch.presenceState()))))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') ch.track({ at: Date.now() }).catch(() => {});
      });
    return () => {
      sb.removeChannel(ch);
    };
  }, [userId, active]);

  return <PresenceContext.Provider value={online}>{children}</PresenceContext.Provider>;
}

/** Id degli utenti online in questo momento (vuoto se non hai fatto l'accesso o l'app è in background). */
export function useOnlineUsers(): ReadonlySet<string> {
  return useContext(PresenceContext);
}
