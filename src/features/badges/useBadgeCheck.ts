import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { refreshBadges } from '@/features/daily/api';
import { flushQueue } from '@/features/sync/syncQueue';
import { BADGE_BY_ID } from './catalog';

/**
 * Chiede al server di controllare i traguardi e mostra quelli appena sbloccati.
 * Prima invia le partite in coda, così i badge tengono conto anche dell'ultima vittoria.
 */
export function useBadgeCheck() {
  const { user } = useAuth();
  return useCallback(async () => {
    if (!user) return;
    try {
      await flushQueue();
      const fresh = await refreshBadges();
      const defs = fresh.map((id) => BADGE_BY_ID[id]).filter(Boolean);
      if (defs.length) {
        Alert.alert(
          defs.length === 1 ? 'Nuovo badge sbloccato!' : `${defs.length} nuovi badge sbloccati!`,
          defs.map((b) => `🏅 ${b.title} – ${b.description}`).join('\n'),
        );
      }
    } catch {
      // Migrazione non ancora eseguita o rete assente: riproveremo più tardi.
    }
  }, [user]);
}
