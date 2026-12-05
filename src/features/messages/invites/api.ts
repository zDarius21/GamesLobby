/**
 * Invito a giocare in una chat (send_game_invite). Gli inviti non sono cifrati, per scelta: il server controlla che
 * chi invita sia nella stanza e legge da lì codice, gioco e nome.
 */
import { rpc } from '@/features/multiplayer/api';
import { chatErrorText, isChatMissingOnServer } from '../api';
import type { InviteKind } from './games';

export const sendGameInvite = (conversationId: string, kind: InviteKind, roomId: string) =>
  rpc<number>('send_game_invite', { p_conv: conversationId, p_kind: kind, p_room: roomId });

const INVITE_ERRORS: Record<string, string> = {
  not_in_room: 'Puoi invitare solo in una stanza in cui sei',
  room_not_open: 'La partita è già iniziata o la stanza è chiusa',
  chat_too_fast: 'Hai mandato troppi messaggi di fila: aspetta qualche secondo',
  not_member: 'Non fai più parte di questa chat',
  not_friends: 'Non siete più amici: non puoi mandargli inviti',
  invalid_kind: 'Questo gioco non si può condividere in chat',
};

/** Messaggio in italiano per gli errori di send_game_invite. */
export function inviteErrorText(e: unknown): string {
  if (isChatMissingOnServer(e)) return 'Per gli inviti in chat serve l’aggiornamento del server (migrazione 20261212000001_chat.sql)';
  const msg = e instanceof Error ? e.message : String(e);
  for (const k of Object.keys(INVITE_ERRORS)) if (msg.includes(k)) return INVITE_ERRORS[k];
  return chatErrorText(e);
}
