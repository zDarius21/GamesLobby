import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as aesjs from 'aes-js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import type { Database } from './database.types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** False finché non hai creato .env con i dati del tuo progetto: l'app funziona in modalità ospite. */
export const isSupabaseConfigured =
  url.startsWith('https://') && !url.includes('xxxx') && anonKey.length > 20;

/**
 * SecureStore accetta valori fino a ~2 KB, ma una sessione Supabase è più grande.
 * Soluzione consigliata da Supabase: la sessione viene cifrata con AES-256 e salvata
 * in AsyncStorage; la chiave (casuale, rigenerata a ogni scrittura) sta in SecureStore
 * (Keychain su iOS, Keystore su Android).
 */
class LargeSecureStore {
  private async encrypt(key: string, value: string) {
    const encryptionKey = Crypto.getRandomBytes(32);
    const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
    const encrypted = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
    await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(encryptionKey));
    return aesjs.utils.hex.fromBytes(encrypted);
  }

  private async decrypt(key: string, value: string) {
    const hexKey = await SecureStore.getItemAsync(key);
    if (!hexKey) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(hexKey), new aesjs.Counter(1));
    return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(value)));
  }

  async getItem(key: string) {
    const encrypted = await AsyncStorage.getItem(key);
    if (!encrypted) return null;
    try {
      return await this.decrypt(key, encrypted);
    } catch {
      return null;
    }
  }

  async setItem(key: string, value: string) {
    const encrypted = await this.encrypt(key, value);
    await AsyncStorage.setItem(key, encrypted);
  }

  async removeItem(key: string) {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  }
}

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(url, anonKey, {
      auth: {
        storage: Platform.OS === 'web' ? AsyncStorage : new LargeSecureStore(),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

let channelSeq = 0;

/**
 * Nome unico per un canale in tempo reale: `supabase.channel(nome)` restituisce il canale già aperto con lo
 * stesso nome. Se la stessa schermata è montata due volte (es. la scheda Online riaperta sopra quella vecchia),
 * aggiungere `.on(...)` a un canale già sottoscritto lancia un'eccezione e l'app si chiude; inoltre chiudendo
 * una delle due schermate si chiuderebbe il canale anche all'altra.
 * Per `postgres_changes` il nome non deve coincidere tra i giocatori. Fa eccezione il canale di presenza
 * (`PresenceProvider`), che deve avere lo stesso nome per tutti ed è aperto una volta sola.
 */
export const uniqueTopic = (name: string): string => `${name}:${++channelSeq}`;

// Aggiorna il token solo quando l'app è in primo piano (consigliato da Supabase per React Native).
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
