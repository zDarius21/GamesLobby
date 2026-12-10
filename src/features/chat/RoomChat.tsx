import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, ScrollViewInstance, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { CHAT_MAX_LENGTH, ChatKind, chatErrorMessage, useRoomChat } from './api';
import { sortQuickMessages, useQuickMessageStats } from './quickMessages';

const time = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * Tasto della chat della stanza (da mettere nell'intestazione), con il numero di messaggi non letti.
 * `tone`: `table` sul tappeto verde o scuro dei giochi di carte, `screen` sulle schermate normali.
 */
export function RoomChat({ kind, roomId, userId, tone = 'screen' }: { kind: ChatKind; roomId: string; userId: string; tone?: 'table' | 'screen' }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { messages, loaded, error, send } = useRoomChat(kind, roomId);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const recordSent = useQuickMessageStats((s) => s.recordSent);
  // i più mandati per primi; l'ordine si calcola all'apertura e resta fermo finché la chat è aperta
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const quick = useMemo(() => sortQuickMessages(useQuickMessageStats.getState().counts), [open]);

  // i messaggi già presenti quando si entra non contano come nuovi
  const [lastRead, setLastRead] = useState<number | null>(null);
  const maxId = messages.length ? messages[messages.length - 1].id : 0;
  useEffect(() => {
    if (loaded && lastRead === null) setLastRead(maxId);
  }, [loaded, lastRead, maxId]);
  useEffect(() => {
    if (open) setLastRead(maxId);
  }, [open, maxId]);
  const unread = lastRead === null ? 0 : messages.filter((m) => m.id > lastRead && m.user_id !== userId).length;

  const submit = async (body: string) => {
    const b = body.trim();
    if (!b || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await send(b);
      recordSent(b);
      setText('');
    } catch (e) {
      setSendError(chatErrorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const onTable = tone === 'table';
  const sheetBg = isDark ? '#171717' : '#ffffff';
  const otherBubble = isDark ? '#262626' : '#f1f5f9';

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? `Chat della stanza, ${unread} messaggi nuovi` : 'Chat della stanza'}
        onPress={() => setOpen(true)}
        hitSlop={8}
      >
        {({ pressed }) => (
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: onTable ? 'rgba(0,0,0,0.2)' : isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
              opacity: pressed ? 0.6 : 1,
            }}
          >
            <Ionicons name="chatbubbles-outline" size={21} color={onTable ? '#fff' : colors.text} />
            {unread > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: -3,
                  right: -3,
                  minWidth: 18,
                  height: 18,
                  borderRadius: 9,
                  paddingHorizontal: 4,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#ef4444',
                }}
              >
                <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            )}
          </View>
        )}
      </Pressable>

      <Modal visible={open} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Pressable accessibilityLabel="Chiudi la chat" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
          <View
            style={{
              height: '68%',
              backgroundColor: sheetBg,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              paddingBottom: Math.max(insets.bottom, 10),
            }}
          >
            <View className="flex-row items-center px-4 pb-2 pt-3">
              <Ionicons name="chatbubbles" size={20} color={colors.accent} />
              <AppText className="ml-2 flex-1 text-base font-bold">Chat della stanza</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>

            <ScrollView
              ref={scroll}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 8, gap: 6, flexGrow: 1 }}
              onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
              keyboardShouldPersistTaps="handled"
            >
              {messages.length === 0 ? (
                <View className="flex-1 items-center justify-center">
                  <AppText variant="muted" className="text-center">
                    {error ?? (loaded ? 'Nessun messaggio. Scrivi tu per primo!' : 'Caricamento…')}
                  </AppText>
                </View>
              ) : (
                messages.map((m, i) => {
                  const mine = m.user_id === userId;
                  const sameAuthor = i > 0 && messages[i - 1].user_id === m.user_id;
                  return (
                    <View key={m.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: sameAuthor ? 0 : 4 }}>
                      {!mine && !sameAuthor && (
                        <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginLeft: 6, marginBottom: 2 }}>
                          @{m.username ?? 'giocatore'}
                        </Text>
                      )}
                      <View
                        style={{
                          maxWidth: '82%',
                          borderRadius: 16,
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          backgroundColor: mine ? '#4f46e5' : otherBubble,
                        }}
                      >
                        <Text style={{ color: mine ? '#fff' : colors.text, fontSize: 15 }}>{m.body}</Text>
                        <Text style={{ color: mine ? 'rgba(255,255,255,0.7)' : colors.muted, fontSize: 10, alignSelf: 'flex-end', marginTop: 2 }}>
                          {time(m.created_at)}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingVertical: 6 }}>
              {quick.map((q) => (
                <Pressable key={q} accessibilityRole="button" accessibilityLabel={`Invia: ${q}`} onPress={() => submit(q)} disabled={sending}>
                  {({ pressed }) => (
                    <View style={{ borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: otherBubble, opacity: pressed ? 0.6 : 1 }}>
                      <Text style={{ color: colors.text, fontSize: 13 }}>{q}</Text>
                    </View>
                  )}
                </Pressable>
              ))}
            </ScrollView>

            {sendError && <Text style={{ color: colors.danger, fontSize: 12, paddingHorizontal: 16, paddingBottom: 4 }}>{sendError}</Text>}
            <View className="flex-row items-center gap-2 px-3">
              <TextInput
                value={text}
                onChangeText={setText}
                onSubmitEditing={() => submit(text)}
                placeholder="Scrivi un messaggio…"
                placeholderTextColor={colors.muted}
                maxLength={CHAT_MAX_LENGTH}
                returnKeyType="send"
                submitBehavior="submit"
                accessibilityLabel="Messaggio"
                style={{
                  flex: 1,
                  height: 46,
                  borderRadius: 23,
                  paddingHorizontal: 16,
                  fontSize: 15,
                  color: colors.text,
                  backgroundColor: otherBubble,
                }}
              />
              <Pressable accessibilityRole="button" accessibilityLabel="Invia" onPress={() => submit(text)} disabled={!text.trim() || sending}>
                {({ pressed }) => (
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 23,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: '#4f46e5',
                      opacity: !text.trim() || sending ? 0.4 : pressed ? 0.7 : 1,
                    }}
                  >
                    <Ionicons name="send" size={20} color="#fff" />
                  </View>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
