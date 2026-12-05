import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, KeyboardAvoidingView, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { chatErrorText, InvitePayload, isNotMemberError, markConversationRead, sendMessage } from '@/features/messages/api';
import { ChatHeader } from '@/features/messages/components/ChatHeader';
import { InviteMessage } from '@/features/messages/components/InviteMessage';
import { GamePicker } from '@/features/messages/invites/GamePicker';
import { DaySeparator, MessageBubble, SystemLine } from '@/features/messages/components/MessageBubble';
import {
  CHAT_TEXT_MAX,
  ConversationInfo,
  decryptGroupName,
  distributePendingKeys,
  encryptText,
  ensureCurrentKey,
  ensureDevice,
  getConversation,
  getConversationKey,
  invalidateConversationKeys,
} from '@/features/messages/crypto';
import { codePointLength, DayItem, dayKey, groupByDay } from '@/features/messages/format';
import { ChatMessage, setPendingCiphertext, useChat } from '@/features/messages/store';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { AppText, Button, IconButton } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Da quanti caratteri si mostra il contatore. */
const COUNTER_FROM = 900;
/** Ogni quanto, a schermata aperta, si distribuiscono le chiavi ai dispositivi che non le hanno. */
const DISTRIBUTE_EVERY_MS = 60_000;

type KeyState = 'checking' | 'preparing' | 'ready' | 'waiting';

const emptyItems: ChatMessage[] = [];

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, profile } = useAuth();
  const me = user?.id ?? null;
  const { colors, isDark } = useTheme();
  const onlineUsers = useOnlineUsers();

  const [info, setInfo] = useState<ConversationInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [groupName, setGroupName] = useState<string | null>(null);
  const [keyState, setKeyState] = useState<KeyState>('checking');
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const deviceId = useRef<string | null>(null);
  const focused = useRef(false);

  const items = useChat((s) => s.threads[id]?.items ?? emptyItems);
  const loaded = useChat((s) => s.threads[id]?.loaded ?? false);
  const hasMore = useChat((s) => s.threads[id]?.hasMore ?? true);
  const loadingOlder = useChat((s) => s.threads[id]?.loadingOlder ?? false);
  const keyEpoch = useChat((s) => s.keyEpoch[id] ?? 0);
  const [loadError, setLoadError] = useState(false);

  // --- non più membro (tolto dal gruppo, o gruppo cancellato): avviso, via dalla lista, ritorno alla scheda Chat.
  // Una volta sola, anche se falliscono insieme più chiamate.
  const gone = useRef(false);
  const leaveIfGone = useCallback(
    (e: unknown): boolean => {
      if (!isNotMemberError(e)) return false;
      if (gone.current || !id) return true;
      gone.current = true;
      Alert.alert('Non fai più parte di questa chat');
      useChat.getState().removeConversation(id);
      router.dismissTo('/chat');
      return true;
    },
    [id],
  );

  // --- conversazione e chiave corrente
  const loadInfo = useCallback(async () => {
    if (!me || !id || gone.current) return;
    try {
      const c = await getConversation(id);
      setInfo(c);
      setInfoError(null);
      if (c.kind === 'group' && c.name_ciphertext && c.name_key_version) {
        const k = await getConversationKey(me, id, c.name_key_version);
        setGroupName(k ? decryptGroupName(id, c.name_key_version, k, c.name_ciphertext) : null);
      }
      // senza chiave per la versione corrente: la prepara questo telefono (rotate_conversation_key)
      setKeyState(c.has_key ? 'checking' : 'preparing');
      const r = await ensureCurrentKey(me, id);
      setKeyState(r ? 'ready' : 'waiting');
    } catch (e) {
      if (leaveIfGone(e)) return;
      setInfoError(chatErrorText(e));
    }
  }, [me, id, leaveIfGone]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo, keyEpoch]);

  const markRead = useCallback(() => {
    if (!id || gone.current) return;
    useChat.getState().markReadLocal(id);
    markConversationRead(id).catch(leaveIfGone);
  }, [id, leaveIfGone]);

  const loadLatest = useCallback(async () => {
    if (!id || gone.current) return;
    try {
      await useChat.getState().loadLatest(id);
      setLoadError(false);
      if (focused.current) markRead();
    } catch (e) {
      if (!leaveIfGone(e)) setLoadError(true);
    }
  }, [id, markRead, leaveIfGone]);

  // --- apertura: messaggi, dispositivo, distribuzione delle chiavi
  useEffect(() => {
    if (!me || !id) return;
    void loadLatest();
    ensureDevice(me)
      .then((d) => {
        deviceId.current = d.deviceId;
      })
      .catch(() => undefined);
    void distributePendingKeys(me);
    const timer = setInterval(() => void distributePendingKeys(me), DISTRIBUTE_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void loadLatest();
        void distributePendingKeys(me);
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [me, id, loadLatest]);

  // --- tempo reale: messaggi di questa conversazione e cambi della sua riga (es. key_version)
  useEffect(() => {
    if (!supabase || !me || !id) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`chat-conv:${id}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, (p) => {
        void useChat.getState().onMessageRow(p.new as Parameters<ReturnType<typeof useChat.getState>['onMessageRow']>[0]);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${id}` }, () => {
        void loadInfo();
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [me, id, loadInfo]);

  // --- conversazione aperta: niente avvisi per lei, letta all'apertura e all'uscita
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      focused.current = true;
      useChat.getState().setActive(id);
      markRead();
      return () => {
        focused.current = false;
        if (useChat.getState().activeId === id) useChat.getState().setActive(null);
        markRead();
      };
    }, [id, markRead]),
  );

  // --- ogni messaggio nuovo degli altri con la schermata in primo piano: letto
  const lastOtherId = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) if (items[i].id !== null && items[i].user_id !== me) return items[i].id;
    return null;
  }, [items, me]);
  useEffect(() => {
    if (lastOtherId !== null && focused.current && AppState.currentState === 'active') markRead();
  }, [lastOtherId, markRead]);

  // --- invio: chiave corrente, cifratura, send_message (una sola ripresa su stale_key)
  const deliver = useCallback(
    async (localKey: string, body: string) => {
      if (!me || !id) return;
      const store = useChat.getState();
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const k = await ensureCurrentKey(me, id);
          if (!k) throw new Error('key_not_ready');
          const ciphertext = encryptText(id, k.version, me, k.key, body);
          setPendingCiphertext(id, localKey, ciphertext);
          const dev = deviceId.current ?? (deviceId.current = (await ensureDevice(me)).deviceId);
          const messageId = await sendMessage(id, k.version, ciphertext, dev);
          store.markSent(id, localKey, messageId, ciphertext, k.version);
          return;
        } catch (e) {
          if (attempt === 0 && e instanceof Error && e.message.includes('stale_key')) {
            // la chiave è cambiata (membri cambiati): si ricarica la conversazione e si riprova una volta
            invalidateConversationKeys(id);
            await loadInfo();
            continue;
          }
          if (leaveIfGone(e)) return;
          store.markFailed(id, localKey, chatErrorText(e));
          // ensureCurrentKey non lancia: se la chiave non c'è si controlla se si è ancora membri
          if (e instanceof Error && e.message === 'key_not_ready') void loadInfo();
          return;
        }
      }
    },
    [me, id, loadInfo, leaveIfGone],
  );

  const length = codePointLength(text.trim());
  const canSend = keyState === 'ready' && length >= 1 && length <= CHAT_TEXT_MAX;

  const submit = () => {
    if (!canSend || !id) return;
    const body = text.trim();
    setText('');
    const localKey = useChat.getState().addPending(id, body, profile?.username ?? null);
    void deliver(localKey, body);
  };

  const retry = (m: ChatMessage) => {
    if (!id || m.text === null) return;
    useChat.getState().removeLocal(id, m.key);
    const localKey = useChat.getState().addPending(id, m.text, profile?.username ?? null);
    void deliver(localKey, m.text);
  };

  // --- intestazione
  const other = info?.kind === 'direct' ? info.members.find((m) => m.user_id !== me) ?? null : null;
  const otherOnline = other ? onlineUsers.has(other.user_id) : false;
  const title =
    info?.kind === 'group' ? groupName ?? 'Gruppo' : other ? `@${other.username ?? 'utente'}` : info ? 'Chat' : '';
  const subtitle =
    info?.kind === 'group'
      ? `${info.members.length} membri`
      : other
        ? otherOnline
          ? 'Online'
          : 'Offline'
        : undefined;

  // --- lista: dal più recente (FlatList invertita), con i separatori dei giorni
  const isGroup = info?.kind === 'group';
  const listData = useMemo(() => groupByDay(items, (m) => m.key).reverse(), [items]);
  const showNameFor = useMemo(() => {
    const set = new Set<string>();
    if (!isGroup) return set;
    for (let i = 0; i < items.length; i++) {
      const m = items[i];
      const prev = items[i - 1];
      if (m.user_id === me || m.kind === 'system') continue;
      if (!prev || prev.user_id !== m.user_id || prev.kind === 'system' || dayKey(prev.created_at) !== dayKey(m.created_at)) {
        set.add(m.key);
      }
    }
    return set;
  }, [items, isGroup, me]);

  const renderItem = ({ item }: { item: DayItem<ChatMessage> }) => {
    if (item.type === 'day') return <DaySeparator label={item.label} />;
    const m = item.message;
    if (m.kind === 'system') return <SystemLine text={m.text ?? ''} />;
    const mine = m.user_id === me;
    if (m.kind === 'invite') {
      return (
        <InviteMessage
          payload={m.payload as InvitePayload | null}
          mine={mine}
          username={m.username}
          createdAt={m.created_at}
        />
      );
    }
    return <MessageBubble message={m} mine={mine} showName={showNameFor.has(m.key)} onRetry={() => retry(m)} />;
  };

  const otherBubble = isDark ? '#262626' : '#f1f5f9';
  const inputEnabled = keyState === 'ready';

  if (infoError && !info) {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} className="flex-1 bg-white dark:bg-black">
        <ChatHeader title="Chat" kind="direct" />
        <View className="flex-1 items-center justify-center gap-4 px-6">
          <AppText variant="muted" className="text-center">
            {infoError}
          </AppText>
          <Button title="Riprova" variant="secondary" onPress={() => void loadInfo()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} className="flex-1 bg-white dark:bg-black">
      <ChatHeader
        title={title}
        subtitle={subtitle}
        subtitleTone={other && otherOnline ? 'online' : 'muted'}
        kind={info?.kind ?? 'direct'}
        avatarUrl={other?.avatar_url ?? null}
        online={other ? otherOnline : undefined}
        onInfo={info ? () => router.push({ pathname: '/chat/info/[id]', params: { id } }) : undefined}
        right={
          info ? (
            <IconButton icon="game-controller-outline" label="Gioca: invita la chat in una stanza" onPress={() => setPicking(true)} />
          ) : undefined
        }
      />
      {info && (
        <GamePicker
          visible={picking}
          onClose={() => setPicking(false)}
          conversationId={id}
          conversationName={title}
        />
      )}
      {/* come RoomChat: "padding" anche su Android, che con React Native 0.88 è edge-to-edge e non ridimensiona la
          finestra. Niente keyboardVerticalOffset: il SafeAreaView parte dal bordo alto dello schermo e la sua
          intestazione è dentro, quindi la posizione del KeyboardAvoidingView nel genitore è già quella sullo schermo */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {keyState === 'preparing' && (
          <Banner icon="key-outline" text="Preparazione della chiave…" />
        )}
        {keyState === 'waiting' && (
          <Banner
            icon="hourglass-outline"
            text="In attesa della chiave: i messaggi si leggeranno appena un altro membro apre l'app"
          />
        )}

        <FlatList
          inverted
          data={listData}
          keyExtractor={(it) => it.key}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.3}
          onEndReached={() => {
            if (id && loaded && hasMore) useChat.getState().loadOlder(id).catch(leaveIfGone);
          }}
          ListFooterComponent={
            loadingOlder || !loaded ? (
              <ActivityIndicator style={{ marginVertical: 12 }} color={colors.accent} />
            ) : !hasMore ? (
              <View style={{ alignItems: 'center', paddingVertical: 14, paddingHorizontal: 24 }}>
                <View
                  style={{ flexDirection: 'row', gap: 6, alignItems: 'center', borderRadius: 12, padding: 10, backgroundColor: otherBubble }}
                >
                  <Ionicons name="lock-closed" size={14} color={colors.muted} />
                  <Text style={{ color: colors.muted, fontSize: 12, flexShrink: 1 }}>
                    🔒 I messaggi sono cifrati end-to-end: nemmeno il server li può leggere.
                  </Text>
                </View>
              </View>
            ) : undefined
          }
        />

        {loadError && (
          <Pressable accessibilityRole="button" onPress={() => void loadLatest()} style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
            <Text style={{ color: colors.danger, fontSize: 12 }}>Messaggi non aggiornati · Riprova</Text>
          </Pressable>
        )}
        {length > COUNTER_FROM && (
          <Text
            style={{
              color: length > CHAT_TEXT_MAX ? colors.danger : colors.muted,
              fontSize: 12,
              alignSelf: 'flex-end',
              paddingHorizontal: 20,
              paddingBottom: 2,
            }}
          >
            {length}/{CHAT_TEXT_MAX}
          </Text>
        )}
        <View className="flex-row items-end gap-2 px-3 pb-2 pt-1">
          <TextInput
            value={text}
            onChangeText={setText}
            editable={inputEnabled}
            multiline
            placeholder={inputEnabled ? 'Scrivi un messaggio…' : 'In attesa della chiave…'}
            placeholderTextColor={colors.muted}
            accessibilityLabel="Messaggio"
            style={{
              flex: 1,
              minHeight: 46,
              maxHeight: 140,
              borderRadius: 23,
              paddingHorizontal: 16,
              paddingTop: 12,
              paddingBottom: 12,
              fontSize: 15,
              color: colors.text,
              backgroundColor: otherBubble,
              opacity: inputEnabled ? 1 : 0.6,
            }}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Invia" accessibilityState={{ disabled: !canSend }} onPress={submit} disabled={!canSend}>
            {({ pressed }) => (
              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#4f46e5',
                  opacity: !canSend ? 0.4 : pressed ? 0.7 : 1,
                }}
              >
                <Ionicons name="send" size={20} color="#fff" />
              </View>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Banner({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-2 bg-amber-50 px-4 py-2.5 dark:bg-amber-950">
      <Ionicons name={icon} size={16} color={colors.muted} />
      <AppText variant="caption" className="flex-1">
        {text}
      </AppText>
    </View>
  );
}
