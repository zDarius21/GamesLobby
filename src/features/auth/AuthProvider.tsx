import type { Session, User } from '@supabase/supabase-js';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ProfileRow } from '@/lib/database.types';
import { setPlayUser } from '@/lib/playTime';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { unregisterPush } from '@/features/notifications/push';
import { clearKeyCache, forgetDevice } from '@/features/messages/crypto';
import { fetchProfile } from './profileApi';

interface AuthCtx {
  /** False se manca il file .env: l'app funziona solo in modalità ospite. */
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    try {
      setProfile(await fetchProfile(userId));
    } catch (e) {
      console.warn('Profilo non disponibile', e);
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setPlayUser(data.session?.user.id ?? null);
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setPlayUser(s?.user.id ?? null);
      setSession(s);
      // Evita chiamate a Supabase dentro la callback (può causare deadlock): rimanda al prossimo tick.
      setTimeout(() => loadProfile(s?.user.id), 0);
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value = useMemo<AuthCtx>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      profile,
      refreshProfile: () => loadProfile(session?.user.id),
      signOut: async () => {
        // prima di uscire: questo telefono non deve più ricevere le notifiche dell'account
        await unregisterPush();
        // chat cifrata: via il dispositivo dal server e la chiave dal telefono; mai più di 3 secondi, errori ignorati
        try {
          const userId = session?.user.id;
          let timer: ReturnType<typeof setTimeout> | undefined;
          if (userId) {
            await Promise.race([
              forgetDevice(userId),
              new Promise<void>((resolve) => {
                timer = setTimeout(resolve, 3000);
              }),
            ]);
          }
          clearTimeout(timer);
          clearKeyCache();
        } catch {
          // il logout continua comunque
        }
        await supabase?.auth.signOut();
        setProfile(null);
      },
    }),
    [loading, session, profile, loadProfile],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth fuori da AuthProvider');
  return ctx;
}
