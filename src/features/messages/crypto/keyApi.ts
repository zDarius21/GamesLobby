/**
 * RPC delle chiavi della chat cifrata (migrazione 20261211000001_chat.sql). Gli errori arrivano come Error con
 * il codice del server nel messaggio (es. "key_already_set"), come le altre chiamate di `rpc`.
 */
import { rpc } from '@/features/multiplayer/api';

/** Chiave cifrata per un dispositivo, come la vogliono le RPC (`p_keys`). */
export interface WrappedKeyInput {
  device_id: string;
  wrapped_key: string;
}

export interface DeviceKeyRow {
  user_id: string;
  device_id: string;
  public_key: string;
}

export interface ConversationKeyRow {
  key_version: number;
  wrapped_key: string;
}

export interface PendingKeyRow {
  conversation_id: string;
  key_version: number;
  user_id: string;
  device_id: string;
  public_key: string;
}

export interface ConversationMemberInfo {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  role: 'admin' | 'member';
  joined_at: string;
}

export interface ConversationInfo {
  id: string;
  kind: 'direct' | 'group';
  name_ciphertext: string | null;
  name_key_version: number | null;
  key_version: number;
  has_key: boolean;
  created_by: string | null;
  my_role: 'admin' | 'member';
  muted: boolean;
  members: ConversationMemberInfo[];
}

export const registerDeviceKey = (deviceId: string, publicKey: string) =>
  rpc<void>('register_device_key', { p_device: deviceId, p_public_key: publicKey });

export const removeDeviceKey = (deviceId: string) => rpc<void>('remove_device_key', { p_device: deviceId });

export const getDeviceKeys = async (userIds: string[]) =>
  (await rpc<DeviceKeyRow[] | null>('get_device_keys', { p_users: userIds })) ?? [];

export const getConversationKeys = async (conversationId: string, deviceId: string) =>
  (await rpc<ConversationKeyRow[] | null>('get_conversation_keys', { p_conv: conversationId, p_device: deviceId })) ??
  [];

export const getConversation = (conversationId: string) =>
  rpc<ConversationInfo>('get_conversation', { p_conv: conversationId });

export const rotateConversationKey = (
  conversationId: string,
  version: number,
  keys: WrappedKeyInput[],
  nameCiphertext: string | null,
) =>
  rpc<void>('rotate_conversation_key', {
    p_conv: conversationId,
    p_version: version,
    p_keys: keys,
    p_name_ciphertext: nameCiphertext,
  });

export const pendingConversationKeys = async () =>
  (await rpc<PendingKeyRow[] | null>('pending_conversation_keys')) ?? [];

export const shareConversationKeys = (conversationId: string, version: number, keys: WrappedKeyInput[]) =>
  rpc<void>('share_conversation_keys', { p_conv: conversationId, p_version: version, p_keys: keys });

/** Codice d'errore del server (il messaggio dell'Error), o stringa vuota. */
export const errorCode = (e: unknown): string => (e instanceof Error ? e.message : '');

/** La funzione non esiste sul server: manca la migrazione della chat (PostgREST PGRST202). */
export const isMissingFunction = (e: unknown): boolean => /could not find the function|PGRST202/i.test(errorCode(e));
