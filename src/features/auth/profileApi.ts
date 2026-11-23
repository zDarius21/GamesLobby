import { decode } from 'base64-arraybuffer';
import * as ImagePicker from 'expo-image-picker';
import type { ProfileRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

function client() {
  if (!supabase) throw new Error('Supabase non configurato');
  return supabase;
}

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

export function validateUsername(name: string): string | null {
  if (name.length < 3) return 'Almeno 3 caratteri';
  if (name.length > 20) return 'Al massimo 20 caratteri';
  if (!USERNAME_RE.test(name)) return 'Solo lettere minuscole, numeri e _';
  return null;
}

export async function fetchProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await client().from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function isUsernameAvailable(username: string, myId: string): Promise<boolean> {
  const { data, error } = await client()
    .from('profiles')
    .select('id')
    .eq('username', username)
    .neq('id', myId)
    .maybeSingle();
  if (error) throw error;
  return !data;
}

export async function updateUsername(userId: string, username: string) {
  const { error } = await client().from('profiles').update({ username }).eq('id', userId);
  if (error) {
    if (error.code === '23505') throw new Error('Questo username è già in uso');
    throw error;
  }
}

/** Apre la galleria, carica l'immagine nel bucket "avatars" e aggiorna il profilo. */
export async function pickAndUploadAvatar(userId: string): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error("Serve il permesso di accedere alle foto");
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.5,
    base64: true,
  });
  if (res.canceled || !res.assets[0]?.base64) return null;

  const asset = res.assets[0];
  const path = `${userId}/avatar-${Date.now()}.jpg`;
  const sb = client();
  const { error } = await sb.storage
    .from('avatars')
    .upload(path, decode(asset.base64!), { contentType: asset.mimeType ?? 'image/jpeg', upsert: true });
  if (error) throw error;

  const { data } = sb.storage.from('avatars').getPublicUrl(path);
  const { error: e2 } = await sb.from('profiles').update({ avatar_url: data.publicUrl }).eq('id', userId);
  if (e2) throw e2;
  return data.publicUrl;
}
