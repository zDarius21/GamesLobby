/** Cifratura della chat (contratto in docs/chat-e2e.md, "Interfaccia del modulo crypto"). */
export { CHAT_TEXT_MAX, GROUP_NAME_MAX, encryptText, decryptText, encryptGroupName, decryptGroupName } from './primitives';
export { ensureDevice, forgetDevice } from './device';
export {
  prepareNewConversation,
  getConversationKey,
  ensureCurrentKey,
  distributePendingKeys,
  clearKeyCache,
  invalidateConversationKeys,
} from './keyring';
export { useChatDevice } from './useChatDevice';
export { getConversation } from './keyApi';
export type { ConversationInfo, ConversationMemberInfo } from './keyApi';
