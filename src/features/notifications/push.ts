/**
 * Notifiche push (inviti a giocare e richieste di amicizia).
 *
 * Il server (Supabase, vedi la migrazione delle notifiche) le manda al servizio push di Expo ai token
 * registrati qui. Per ricevere i token servono:
 * - un progetto EAS (projectId in app.json `extra.eas.projectId` o nella variabile EAS_PROJECT_ID del .env);
 * - su Android, Firebase (google-services.json) con la chiave FCM caricata su expo.dev.
 * Se manca qualcosa l'app funziona lo stesso, semplicemente senza notifiche.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

// Con l'app aperta le notifiche non si mostrano: inviti e richieste d'amicizia si vedono già nell'app,
// in tempo reale. Arrivano solo quando l'app è chiusa o in background.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let currentToken: string | null = null;

function projectId(): string | undefined {
  return (
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
    (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId
  );
}

/**
 * Chiede il permesso (la prima volta), ottiene il token di questo telefono e lo associa all'utente.
 * Restituisce il motivo se non è stato possibile.
 */
export async function registerForPush(): Promise<'ok' | 'denied' | 'unsupported' | 'not_configured' | 'error'> {
  if (!supabase) return 'not_configured';
  if (!Device.isDevice) return 'unsupported'; // emulatore: niente push
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Inviti e amici',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 200, 120, 200],
        lightColor: '#5b45e9',
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return 'denied';

    const id = projectId();
    if (!id) {
      console.warn('Notifiche push: manca il projectId di EAS (vedi README, "Notifiche push")');
      return 'not_configured';
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const { error } = await (supabase.rpc as any)('register_push_token', { p_token: token });
    if (error) throw new Error(error.message);
    currentToken = token;
    return 'ok';
  } catch (e) {
    // es. su Android senza Firebase configurato
    console.warn('Notifiche push non disponibili', e);
    return 'error';
  }
}

/** Da chiamare prima di uscire dall'account: questo telefono non riceve più le notifiche dell'utente. */
export async function unregisterPush(): Promise<void> {
  if (!supabase || !currentToken) return;
  const token = currentToken;
  currentToken = null;
  try {
    await (supabase.rpc as any)('unregister_push_token', { p_token: token });
  } catch {
    // senza rete: il token resterà associato finché un altro account non lo registra
  }
}

/** Apre la schermata indicata dalla notifica (campo `url` dei dati). */
function openFrom(response: Notifications.NotificationResponse | null | undefined) {
  const url = response?.notification.request.content.data?.url;
  if (typeof url === 'string' && url.startsWith('/')) {
    // lascia montare la navigazione se l'app si sta avviando proprio ora
    setTimeout(() => router.push(url as never), 50);
  }
}

/**
 * Registra il telefono quando c'è un utente collegato e gestisce il tocco sulle notifiche
 * (anche quella che ha aperto l'app).
 */
export function usePushNotifications(userId: string | undefined) {
  useEffect(() => {
    if (userId) registerForPush();
  }, [userId]);

  const handled = useRef<string | null>(null);
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!last) return;
    const id = last.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    openFrom(last);
  }, [last]);
}
