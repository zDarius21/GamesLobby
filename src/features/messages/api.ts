/**
 * Chat private e di gruppo (migrazione 20261211000001_chat.sql, contratto in docs/chat-e2e.md): chiamate al server,
 * tipi delle righe e messaggi d'errore. Le chiavi e la cifratura sono nel modulo ./crypto.
 */
import { rpc } from '@/features/multiplayer/api';
import { CHAT_TEXT_MAX, GROUP_NAME_MAX } from './crypto';

export type ConversationKind = 'direct' | 'group';
export type MessageKind = 'text' | 'invite' | 'system';

export interface WrappedKey {
  device_id: string;
  wrapped_key: string;
}

/** Invito a giocare (payload in chiaro). */
export interface InvitePayload {
  kind: 'card' | 'chess' | 'puzzle' | 'sudoku';
  room_id: string;
  code: string;
  game: string;
  label: string;
}

export type SystemEvent = 'created' | 'added' | 'removed' | 'left' | 'renamed' | 'admin';

export interface ChatUserRef {
  user_id: string;
  username: string | null;
}

/** Messaggio di sistema (payload in chiaro). */
export interface SystemPayload {
  event: SystemEvent;
  actor: ChatUserRef;
  targets: ChatUserRef[];
}

/** Riga di get_messages (e dei messaggi in tempo reale). */
export interface MessageRow {
  id: number;
  conversation_id?: string;
  user_id: string | null;
  username: string | null;
  kind: MessageKind;
  key_version: number | null;
  ciphertext: string | null;
  sender_device?: string | null;
  payload: InvitePayload | SystemPayload | null;
  created_at: string;
}

/** Riga di list_conversations. */
export interface ConversationListRow {
  id: string;
  kind: ConversationKind;
  name_ciphertext: string | null;
  name_key_version: number | null;
  key_version: number;
  has_key: boolean;
  role: 'admin' | 'member';
  muted: boolean;
  member_count: number;
  other: { user_id: string; username: string | null; avatar_url: string | null } | null;
  last: Omit<MessageRow, 'sender_device' | 'conversation_id'> | null;
  unread: number;
  last_message_at: string;
}

export const findDirectChat = (userId: string) => rpc<string | null>('find_direct_chat', { p_user: userId });

export const createDirectChat = (id: string, userId: string, keys: WrappedKey[]) =>
  rpc<string>('create_direct_chat', { p_id: id, p_user: userId, p_keys: keys });

export const createGroupChat = (id: string, nameCiphertext: string, members: string[], keys: WrappedKey[]) =>
  rpc<string>('create_group_chat', { p_id: id, p_name_ciphertext: nameCiphertext, p_members: members, p_keys: keys });

export const addGroupMembers = (conversationId: string, members: string[]) =>
  rpc<void>('add_group_members', { p_conv: conversationId, p_members: members });

export const removeGroupMember = (conversationId: string, userId: string) =>
  rpc<void>('remove_group_member', { p_conv: conversationId, p_user: userId });

export const leaveGroup = (conversationId: string) => rpc<void>('leave_group', { p_conv: conversationId });

export const renameGroup = (conversationId: string, nameCiphertext: string, keyVersion: number) =>
  rpc<void>('rename_group', { p_conv: conversationId, p_name_ciphertext: nameCiphertext, p_key_version: keyVersion });

export const sendMessage = (conversationId: string, keyVersion: number, ciphertext: string, deviceId: string) =>
  rpc<number>('send_message', {
    p_conv: conversationId,
    p_key_version: keyVersion,
    p_ciphertext: ciphertext,
    p_device: deviceId,
  });

export const getMessages = async (conversationId: string, before: number | null = null, limit = 50) =>
  (await rpc<MessageRow[] | null>('get_messages', { p_conv: conversationId, p_before: before, p_limit: limit })) ?? [];

export const listConversations = async () => (await rpc<ConversationListRow[] | null>('list_conversations')) ?? [];

export const markConversationRead = (conversationId: string) =>
  rpc<void>('mark_conversation_read', { p_conv: conversationId });

export const setConversationMuted = (conversationId: string, muted: boolean) =>
  rpc<void>('set_conversation_muted', { p_conv: conversationId, p_muted: muted });

/** Messaggi in italiano per i codici d'errore del server e del modulo crypto. */
const ERRORS: Record<string, string> = {
  not_authenticated: 'Accedi per usare la chat',
  not_member: 'Non fai parte di questa chat',
  not_friends: 'Potete scrivervi solo se siete amici',
  cannot_chat_self: 'Non puoi aprire una chat con te stesso',
  username_required: 'Scegli prima uno username',
  group_needs_members: 'Scegli almeno un amico per il gruppo',
  group_too_big: 'Un gruppo può avere al massimo 20 membri',
  not_admin: 'Solo un admin del gruppo può farlo',
  not_group: 'Questa non è una chat di gruppo',
  cannot_remove_self: 'Per uscire dal gruppo usa «Esci dal gruppo»',
  name_required: 'Scrivi il nome del gruppo',
  invalid_name: `Il nome del gruppo può avere al massimo ${GROUP_NAME_MAX} caratteri`,
  empty_message: 'Scrivi qualcosa',
  message_too_long: `Il messaggio può avere al massimo ${CHAT_TEXT_MAX} caratteri`,
  invalid_message: 'Messaggio non valido',
  chat_too_fast: 'Stai scrivendo troppo in fretta, aspetta un attimo',
  stale_key: 'La chiave della chat è cambiata: riprova',
  key_already_set: 'La chiave della chat è appena cambiata: riprova',
  key_not_set: 'La chiave della chat non è ancora pronta: riprova tra poco',
  key_not_ready: 'La chiave della chat non è ancora arrivata su questo telefono',
  keys_missing: 'Questo telefono non è pronto per la chat cifrata: riapri l’app e riprova',
  invalid_key: 'Chiave non valida: riapri l’app e riprova',
  invalid_device: 'Questo telefono non è registrato per la chat: riapri l’app e riprova',
  device_taken: 'Questo telefono non è registrato per la chat: riapri l’app e riprova',
  invalid_kind: 'Invito non valido',
  not_in_room: 'Puoi invitare solo in una stanza in cui sei',
  room_not_open: 'La partita è già iniziata o finita',
};

/** La migrazione della chat non c'è sul server (funzione o tabella inesistente). */
export function isChatMissingOnServer(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /could not find the function|PGRST202|PGRST205|schema cache|relation .*(conversations|messages).* does not exist/i.test(
    msg,
  );
}

/** L'utente non fa più parte della conversazione (tolto dal gruppo, o conversazione cancellata). */
export function isNotMemberError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.includes('not_member');
}

export function chatErrorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  // codice esatto prima, poi contenuto (alcuni errori arrivano con altro testo intorno)
  if (ERRORS[msg]) return ERRORS[msg];
  for (const k of Object.keys(ERRORS)) if (msg.includes(k)) return ERRORS[k];
  if (isChatMissingOnServer(e)) return 'Per la chat serve l’aggiornamento del server (migrazione 20261211000001_chat.sql)';
  if (/network|fetch/i.test(msg)) return 'Connessione assente. Riprova.';
  return 'Qualcosa è andato storto. Riprova.';
}
