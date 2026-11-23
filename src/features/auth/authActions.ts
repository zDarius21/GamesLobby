import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

function client() {
  if (!supabase) throw new Error('Supabase non configurato: vedi README');
  return supabase;
}

/** Traduce gli errori più comuni di Supabase Auth. */
export function authErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/invalid login credentials/i.test(msg)) return 'Email o password non corretti';
  if (/user already registered/i.test(msg)) return 'Esiste già un account con questa email';
  if (/email not confirmed/i.test(msg)) return "Conferma prima l'email che ti abbiamo inviato";
  if (/password should be at least/i.test(msg)) return 'La password deve avere almeno 6 caratteri';
  if (/unable to validate email|invalid email/i.test(msg)) return 'Email non valida';
  if (/network|fetch/i.test(msg)) return 'Connessione assente. Riprova.';
  return msg;
}

export async function signInWithEmail(email: string, password: string) {
  const { error } = await client().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

/** Restituisce true se serve confermare l'email prima di accedere. */
export async function signUpWithEmail(email: string, password: string): Promise<boolean> {
  const { data, error } = await client().auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: Linking.createURL('auth/callback') },
  });
  if (error) throw error;
  return !data.session;
}

export async function resetPassword(email: string) {
  const { error } = await client().auth.resetPasswordForEmail(email.trim());
  if (error) throw error;
}

/**
 * Google tramite OAuth di Supabase nel browser di sistema (funziona anche in Expo Go).
 * L'URL di ritorno va aggiunto in Supabase → Authentication → URL Configuration.
 */
export async function signInWithGoogle() {
  const sb = client();
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return false;

  const { queryParams } = Linking.parse(result.url);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  const errDesc = queryParams?.error_description;
  if (errDesc) throw new Error(String(errDesc));
  if (!code) throw new Error('Accesso con Google non completato');
  const { error: e2 } = await sb.auth.exchangeCodeForSession(code);
  if (e2) throw e2;
  return true;
}

export async function isAppleAvailable() {
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Accesso con Apple nativo (solo iOS), poi scambio dell'identity token con Supabase. */
export async function signInWithApple() {
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
    if (!credential.identityToken) throw new Error('Token Apple mancante');
    const { error } = await client().auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
    });
    if (error) throw error;
    return true;
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return false;
    throw e;
  }
}
