/** Azioni della chat usate da più schermate: aprire una chat 1 a 1 e creare un gruppo. */
import { createDirectChat, createGroupChat, findDirectChat } from './api';
import { prepareNewConversation } from './crypto';
import { useChat } from './store';

/** Chat 1 a 1 con un amico: quella esistente, oppure una nuova con la chiave v1. Ritorna l'id. */
export async function openDirectChat(myId: string, friendId: string): Promise<string> {
  const existing = await findDirectChat(friendId);
  if (existing) return existing;
  const prep = await prepareNewConversation(myId, [friendId]);
  // se l'altro l'ha creata nello stesso istante, il server ritorna la sua
  const id = await createDirectChat(prep.id, friendId, prep.keys);
  void useChat.getState().refresh();
  return id;
}

/** Nuovo gruppo con nome cifrato. Ritorna l'id. */
export async function createGroup(myId: string, memberIds: string[], name: string): Promise<string> {
  const prep = await prepareNewConversation(myId, memberIds, name.trim());
  if (!prep.nameCiphertext) throw new Error('name_required');
  const id = await createGroupChat(prep.id, prep.nameCiphertext, memberIds, prep.keys);
  void useChat.getState().refresh();
  return id;
}
