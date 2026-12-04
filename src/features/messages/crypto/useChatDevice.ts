/**
 * Prepara la chat cifrata per l'utente collegato: registra il dispositivo all'avvio e distribuisce le chiavi
 * ai dispositivi che non le hanno, anche quando l'app torna in primo piano.
 * Tutto in silenzio: se il server non ha la migrazione della chat, o è offline, l'utente non vede niente.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { isSupabaseConfigured } from '@/lib/supabase';
import { ensureDevice } from './device';
import { distributePendingKeys } from './keyring';

export function useChatDevice(userId: string | undefined): void {
  // nel render non si fa niente; l'effetto è tutto in try/catch: un errore qui non deve mai fermare l'app
  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return;
    let active = true;
    let sub: { remove: () => void } | undefined;
    try {
      ensureDevice(userId)
        .then(() => (active ? distributePendingKeys(userId) : undefined))
        .catch(() => undefined);

      sub = AppState.addEventListener('change', (state) => {
        // distributePendingKeys non lancia mai; se il dispositivo non era registrato lo registra ora
        if (state === 'active' && active) distributePendingKeys(userId).catch(() => undefined);
      });
    } catch {
      // es. SecureStore o AppState non disponibili: la chat resterà semplicemente non pronta
    }
    return () => {
      active = false;
      try {
        sub?.remove();
      } catch {
        // niente da fare
      }
    };
  }, [userId]);
}
