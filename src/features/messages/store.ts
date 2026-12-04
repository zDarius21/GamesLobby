/**
 * Stato della chat cifrata: lista delle conversazioni (nome e anteprima già decifrati), non letti, messaggi
 * decifrati per conversazione e avviso dei messaggi nuovi. Tutto solo in memoria: il testo in chiaro non si salva.
 * Gli aggiornamenti in tempo reale li collega useChatSync (montato da MessagePopup nel layout principale).
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { isSupabaseConfigured, supabase, uniqueTopic } from '@/lib/supabase';
import {
  ConversationListRow,
  InvitePayload,
  isChatMissingOnServer,
  listConversations,
  getMessages,
  MessageKind,
  MessageRow,
  SystemPayload,
} from './api';
import { decryptGroupName, decryptText, getConversationKey, invalidateConversationKeys } from './crypto';
import { previewText, systemText, totalUnread } from './format';
import { usePendingShare } from './invites/pendingShare';

/** Messaggi per pagina (get_messages). */
export const PAGE_SIZE = 50;

export interface ChatSummary {
  id: string;
  kind: 'direct' | 'group';
  /** «@luca» o il nome del gruppo decifrato */
  title: string;
  avatarUrl: string | null;
  otherUserId: string | null;
  preview: string;
  lastAt: string;
  lastId: number | null;
  unread: number;
  muted: boolean;
  role: 'admin' | 'member';
  memberCount: number;
  /** nome o anteprima non leggibili: si ricaricano quando arriva una chiave */
  hasUnreadable: boolean;
}

export interface ChatMessage {
  /** `m<id>` per i messaggi del server, `l<n>` per quelli in invio */
  key: string;
  id: number | null;
  conversation_id: string;
  user_id: string | null;
  username: string | null;
  kind: MessageKind;
  key_version: number | null;
  ciphertext: string | null;
  payload: InvitePayload | SystemPayload | null;
  created_at: string;
  /** testo decifrato (o del messaggio di sistema); null se non si decifra */
  text: string | null;
  status: 'sent' | 'pending' | 'failed';
  error?: string;
}

interface Thread {
  /** dal più vecchio al più recente; quelli in invio in fondo */
  items: ChatMessage[];
  loaded: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
}

export interface ChatPopup {
  key: string;
  conversationId: string;
  title: string;
  preview: string;
  avatarUrl: string | null;
  kind: 'direct' | 'group';
}

interface ChatState {
  userId: string | null;
  /** null finché non è arrivata la prima lista */
  list: ChatSummary[] | null;
  /** errore della lista (mai mostrato in popup) */
  error: boolean;
  /** il server non ha la migrazione della chat */
  serverMissing: boolean;
  threads: Record<string, Thread>;
  /** conversazione aperta a schermo (niente avvisi e niente non letti per lei) */
  activeId: string | null;
  /** cresce quando arrivano chiavi nuove per una conversazione: la schermata ricontrolla la chiave */
  keyEpoch: Record<string, number>;
  popup: ChatPopup | null;

  setUser: (userId: string | null) => void;
  refresh: () => Promise<void>;
  setActive: (conversationId: string | null) => void;
  loadLatest: (conversationId: string) => Promise<void>;
  loadOlder: (conversationId: string) => Promise<void>;
  onMessageRow: (row: MessageRow & { conversation_id: string }) => Promise<void>;
  onKeysArrived: (conversationId: string) => Promise<void>;
  addPending: (conversationId: string, text: string, username: string | null) => string;
  markSent: (conversationId: string, key: string, id: number, ciphertext: string, keyVersion: number) => void;
  markFailed: (conversationId: string, key: string, error: string) => void;
  removeLocal: (conversationId: string, key: string) => void;
  markReadLocal: (conversationId: string) => void;
  setMutedLocal: (conversationId: string, muted: boolean) => void;
  hidePopup: () => void;
  /** Toglie una conversazione dalla lista e dalla memoria (non se ne fa più parte). */
  removeConversation: (conversationId: string) => void;
}

const emptyThread = (): Thread => ({ items: [], loaded: false, hasMore: true, loadingOlder: false });

let localSeq = 0;
let popupSeq = 0;

/** Decifra un messaggio del server per questo utente. */
async function decryptRow(userId: string, conversationId: string, row: MessageRow): Promise<ChatMessage> {
  let text: string | null = null;
  if (row.kind === 'system') text = systemText(row.payload as SystemPayload | null);
  else if (row.kind === 'invite') text = null;
  else if (row.ciphertext && row.key_version !== null) {
    try {
      const key = await getConversationKey(userId, conversationId, row.key_version);
      if (key) text = decryptText(conversationId, row.key_version, row.user_id ?? '', key, row.ciphertext);
    } catch {
      text = null;
    }
  }
  return {
    key: `m${row.id}`,
    id: row.id,
    conversation_id: conversationId,
    user_id: row.user_id,
    username: row.username,
    kind: row.kind,
    key_version: row.key_version,
    ciphertext: row.ciphertext,
    payload: row.payload,
    created_at: row.created_at,
    text,
    status: 'sent',
  };
}

/** Anteprima per la lista, con il mittente nei gruppi («Tu: …», «@luca: …»). */
function summaryPreview(userId: string, kind: 'direct' | 'group', m: ChatMessage): string {
  const base = previewText(m);
  if (m.kind !== 'text') return base;
  if (m.user_id === userId) return `Tu: ${base}`;
  return kind === 'group' ? `@${m.username ?? 'qualcuno'}: ${base}` : base;
}

async function toSummary(userId: string, row: ConversationListRow): Promise<ChatSummary> {
  let title = row.other ? `@${row.other.username ?? 'utente'}` : 'Gruppo';
  let hasUnreadable = false;
  if (row.kind === 'group') {
    let name: string | null = null;
    if (row.name_ciphertext && row.name_key_version) {
      const key = await getConversationKey(userId, row.id, row.name_key_version).catch(() => null);
      if (key) name = decryptGroupName(row.id, row.name_key_version, key, row.name_ciphertext);
    }
    if (name) title = name;
    else hasUnreadable = true;
  }
  let preview = 'Nessun messaggio';
  if (row.last) {
    const m = await decryptRow(userId, row.id, { ...row.last, sender_device: null });
    preview = summaryPreview(userId, row.kind, m);
    if (m.kind === 'text' && m.text === null) hasUnreadable = true;
  }
  return {
    id: row.id,
    kind: row.kind,
    title,
    avatarUrl: row.other?.avatar_url ?? null,
    otherUserId: row.other?.user_id ?? null,
    preview,
    lastAt: row.last?.created_at ?? row.last_message_at,
    lastId: row.last?.id ?? null,
    unread: row.unread,
    muted: row.muted,
    role: row.role,
    memberCount: row.member_count,
    hasUnreadable,
  };
}

/** Unisce messaggi del server (per id) e tiene in fondo quelli ancora in invio o non riusciti. */
function mergeItems(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const m of current) if (m.id !== null) byId.set(m.id, m);
  for (const m of incoming) if (m.id !== null) byId.set(m.id, m);
  const sent = [...byId.values()].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  const local = current.filter((m) => m.id === null);
  return [...sent, ...local];
}

let refreshing: Promise<void> | null = null;

export const useChat = create<ChatState>((set, get) => {
  const updateThread = (conversationId: string, fn: (t: Thread) => Thread) =>
    set((s) => ({ threads: { ...s.threads, [conversationId]: fn(s.threads[conversationId] ?? emptyThread()) } }));

  return {
    userId: null,
    list: null,
    error: false,
    serverMissing: false,
    threads: {},
    activeId: null,
    keyEpoch: {},
    popup: null,

    setUser: (userId) => {
      if (get().userId === userId) return;
      refreshing = null;
      // l'invito a giocare in sospeso era dell'utente di prima
      usePendingShare.getState().clear();
      set({
        userId,
        list: null,
        error: false,
        serverMissing: false,
        threads: {},
        activeId: null,
        keyEpoch: {},
        popup: null,
      });
    },

    refresh: () => {
      if (refreshing) return refreshing;
      const userId = get().userId;
      if (!userId || !isSupabaseConfigured) return Promise.resolve();
      const p = (async () => {
        try {
          const rows = await listConversations();
          const list = await Promise.all(rows.map((r) => toSummary(userId, r)));
          if (get().userId !== userId) return;
          set({ list, error: false, serverMissing: false });
        } catch (e) {
          if (get().userId !== userId) return;
          if (isChatMissingOnServer(e)) set({ list: [], serverMissing: true, error: false });
          else set((s) => ({ error: true, list: s.list ?? [] }));
        }
      })().finally(() => {
        if (refreshing === p) refreshing = null;
      });
      refreshing = p;
      return p;
    },

    setActive: (conversationId) => set({ activeId: conversationId }),

    loadLatest: async (conversationId) => {
      const userId = get().userId;
      if (!userId) return;
      const rows = await getMessages(conversationId, null, PAGE_SIZE);
      const items = await Promise.all(rows.map((r) => decryptRow(userId, conversationId, r)));
      if (get().userId !== userId) return;
      updateThread(conversationId, (t) => ({
        ...t,
        items: mergeItems(t.items, items),
        loaded: true,
        hasMore: t.loaded ? t.hasMore : rows.length >= PAGE_SIZE,
      }));
    },

    loadOlder: async (conversationId) => {
      const userId = get().userId;
      const t = get().threads[conversationId];
      if (!userId || !t || !t.loaded || !t.hasMore || t.loadingOlder) return;
      const oldest = t.items.find((m) => m.id !== null)?.id ?? null;
      if (oldest === null) {
        updateThread(conversationId, (x) => ({ ...x, hasMore: false }));
        return;
      }
      updateThread(conversationId, (x) => ({ ...x, loadingOlder: true }));
      try {
        const rows = await getMessages(conversationId, oldest, PAGE_SIZE);
        const items = await Promise.all(rows.map((r) => decryptRow(userId, conversationId, r)));
        if (get().userId !== userId) return;
        updateThread(conversationId, (x) => ({
          ...x,
          items: mergeItems(x.items, items),
          hasMore: rows.length >= PAGE_SIZE,
          loadingOlder: false,
        }));
      } catch (e) {
        updateThread(conversationId, (x) => ({ ...x, loadingOlder: false }));
        // chi chiama decide (es. not_member: la conversazione si chiude)
        throw e;
      }
    },

    onMessageRow: async (row) => {
      const userId = get().userId;
      if (!userId || !row?.conversation_id) return;
      const conversationId = row.conversation_id;
      const msg = await decryptRow(userId, conversationId, row);
      if (get().userId !== userId) return;
      const mine = row.user_id === userId;

      const thread = get().threads[conversationId];
      if (thread?.loaded) {
        updateThread(conversationId, (t) => {
          if (t.items.some((m) => m.id === row.id)) return t;
          // il mio messaggio arrivato in tempo reale prima della risposta di send_message: sostituisce quello in invio
          const pendingIdx = mine ? t.items.findIndex((m) => m.id === null && m.ciphertext === row.ciphertext) : -1;
          const rest = pendingIdx >= 0 ? t.items.filter((_, i) => i !== pendingIdx) : t.items;
          return { ...t, items: mergeItems(rest, [msg]) };
        });
      }

      const list = get().list;
      const summary = list?.find((c) => c.id === conversationId);
      if (!list || !summary) {
        // conversazione nuova (es. mi hanno aggiunto a un gruppo): si ricarica la lista
        void get().refresh();
        return;
      }
      // già visto (lo stesso messaggio arriva sia dal canale globale sia da quello della conversazione aperta)
      if (summary.lastId !== null && row.id <= summary.lastId) return;
      const active = get().activeId === conversationId;
      const updated: ChatSummary = {
        ...summary,
        preview: summaryPreview(userId, summary.kind, msg),
        lastAt: row.created_at,
        lastId: row.id,
        unread: !mine && !active ? summary.unread + 1 : summary.unread,
        hasUnreadable: summary.hasUnreadable || (msg.kind === 'text' && msg.text === null),
      };
      set({ list: [updated, ...list.filter((c) => c.id !== conversationId)] });

      if (!mine && !active && !summary.muted && row.kind !== 'system') {
        set({
          popup: {
            key: `p${++popupSeq}`,
            conversationId,
            title: summary.title,
            preview: summary.kind === 'group' ? `@${row.username ?? 'qualcuno'}: ${previewText(msg)}` : previewText(msg),
            avatarUrl: summary.avatarUrl,
            kind: summary.kind,
          },
        });
      }
    },

    onKeysArrived: async (conversationId) => {
      const userId = get().userId;
      if (!userId) return;
      invalidateConversationKeys(conversationId);
      set((s) => ({ keyEpoch: { ...s.keyEpoch, [conversationId]: (s.keyEpoch[conversationId] ?? 0) + 1 } }));
      // ridecifra i messaggi che non si leggevano
      const t = get().threads[conversationId];
      const unreadable = t?.items.filter((m) => m.kind === 'text' && m.text === null && m.id !== null) ?? [];
      if (unreadable.length) {
        const fixed = await Promise.all(
          unreadable.map((m) =>
            decryptRow(userId, conversationId, {
              id: m.id!,
              user_id: m.user_id,
              username: m.username,
              kind: m.kind,
              key_version: m.key_version,
              ciphertext: m.ciphertext,
              payload: m.payload,
              created_at: m.created_at,
            }),
          ),
        );
        if (get().userId !== userId) return;
        updateThread(conversationId, (x) => ({ ...x, items: mergeItems(x.items, fixed) }));
      }
      if (get().list?.find((c) => c.id === conversationId)?.hasUnreadable) void get().refresh();
    },

    addPending: (conversationId, text, username) => {
      const key = `l${++localSeq}`;
      const userId = get().userId;
      updateThread(conversationId, (t) => ({
        ...t,
        items: [
          ...t.items,
          {
            key,
            id: null,
            conversation_id: conversationId,
            user_id: userId,
            username,
            kind: 'text',
            key_version: null,
            ciphertext: null,
            payload: null,
            created_at: new Date().toISOString(),
            text,
            status: 'pending',
          },
        ],
      }));
      return key;
    },

    markSent: (conversationId, key, id, ciphertext, keyVersion) => {
      updateThread(conversationId, (t) => {
        const local = t.items.find((m) => m.key === key);
        if (!local) return t;
        const rest = t.items.filter((m) => m.key !== key);
        // già arrivato in tempo reale: basta togliere quello in invio
        if (rest.some((m) => m.id === id)) return { ...t, items: rest };
        const sent: ChatMessage = { ...local, key: `m${id}`, id, ciphertext, key_version: keyVersion, status: 'sent' };
        return { ...t, items: mergeItems(rest, [sent]) };
      });
    },

    markFailed: (conversationId, key, error) =>
      updateThread(conversationId, (t) => ({
        ...t,
        items: t.items.map((m) => (m.key === key ? { ...m, status: 'failed', error } : m)),
      })),

    removeLocal: (conversationId, key) =>
      updateThread(conversationId, (t) => ({ ...t, items: t.items.filter((m) => m.key !== key) })),

    markReadLocal: (conversationId) =>
      set((s) => ({ list: s.list?.map((c) => (c.id === conversationId ? { ...c, unread: 0 } : c)) ?? null })),

    setMutedLocal: (conversationId, muted) =>
      set((s) => ({ list: s.list?.map((c) => (c.id === conversationId ? { ...c, muted } : c)) ?? null })),

    hidePopup: () => set({ popup: null }),

    removeConversation: (conversationId) =>
      set((s) => {
        const threads = { ...s.threads };
        delete threads[conversationId];
        return {
          list: s.list ? s.list.filter((c) => c.id !== conversationId) : s.list,
          threads,
          activeId: s.activeId === conversationId ? null : s.activeId,
          popup: s.popup?.conversationId === conversationId ? null : s.popup,
        };
      }),
  };
});

/** Imposta il ciphertext di un messaggio in invio (per riconoscerlo se arriva prima in tempo reale). */
export function setPendingCiphertext(conversationId: string, key: string, ciphertext: string) {
  useChat.setState((s) => {
    const t = s.threads[conversationId];
    if (!t) return s;
    return {
      threads: {
        ...s.threads,
        [conversationId]: { ...t, items: t.items.map((m) => (m.key === key ? { ...m, ciphertext } : m)) },
      },
    };
  });
}

/** Totale dei non letti (per il badge della scheda Chat). */
export const useChatUnreadTotal = () => useChat((s) => (s.list ? totalUnread(s.list) : 0));

/**
 * Collega la chat al server per l'utente collegato: prima lista, tempo reale, ricarica al ritorno in primo piano.
 * Da montare una volta sola (lo fa MessagePopup). Silenzioso: senza la migrazione imposta solo serverMissing.
 */
export function useChatSync(userId: string | null) {
  const ready = useChat((s) => s.list !== null && !s.serverMissing);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const { setUser, refresh } = useChat.getState();
    setUser(isSupabaseConfigured ? userId : null);
    if (!isSupabaseConfigured || !userId) return;
    void refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void useChat.getState().refresh();
    });
    return () => sub.remove();
  }, [userId]);

  // tempo reale solo dopo una prima risposta buona: senza la migrazione le tabelle non esistono
  useEffect(() => {
    if (!supabase || !userId || !ready) return;
    const sb = supabase;
    const refreshSoon = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void useChat.getState().refresh(), 300);
    };
    const ch = sb
      .channel(uniqueTopic(`chat:${userId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => {
        void useChat.getState().onMessageRow(p.new as MessageRow & { conversation_id: string });
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${userId}` },
        refreshSoon,
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, refreshSoon)
      // le policy fanno arrivare solo le righe dei miei dispositivi
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_keys' }, (p) => {
        const conv = (p.new as { conversation_id?: string }).conversation_id;
        if (conv) void useChat.getState().onKeysArrived(conv);
      })
      .subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      sb.removeChannel(ch);
    };
  }, [userId, ready]);
}
