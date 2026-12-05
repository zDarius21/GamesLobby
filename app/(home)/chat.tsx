import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { ConversationRow } from '@/features/messages/components/ConversationRow';
import { useChat } from '@/features/messages/store';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import { AppText, Button, Card } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Scheda "Chat" del menu in basso della lobby: chat private e di gruppo, cifrate end-to-end. */
export default function ChatTab() {
  const { user, configured } = useAuth();
  const { colors } = useTheme();
  const onlineUsers = useOnlineUsers();
  const list = useChat((s) => s.list);
  const serverMissing = useChat((s) => s.serverMissing);
  const error = useChat((s) => s.error);
  const [pulling, setPulling] = useState(false);

  // ricarica ogni volta che si apre la scheda (es. dopo essere stati tolti da un gruppo)
  useFocusEffect(
    useCallback(() => {
      if (configured && user) void useChat.getState().refresh();
    }, [configured, user]),
  );

  const heading = (
    <View className="pb-2 pt-8">
      <AppText variant="title">Chat</AppText>
      <AppText variant="muted">Scrivi ai tuoi amici, da soli o in gruppo.</AppText>
    </View>
  );

  if (!configured || !user) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-white px-4 dark:bg-black">
        {heading}
        <Card className="mt-4 gap-3">
          <Ionicons name="chatbubbles" size={36} color={colors.accent} />
          <AppText variant="heading">Chatta con gli amici</AppText>
          <AppText variant="muted">
            {configured
              ? 'Accedi per scrivere ai tuoi amici e creare chat di gruppo, cifrate end-to-end.'
              : 'La chat non è disponibile in questa versione: serve la configurazione del server.'}
          </AppText>
          {configured && <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />}
        </Card>
      </SafeAreaView>
    );
  }

  if (serverMissing) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-white px-4 dark:bg-black">
        {heading}
        <Card className="mt-4 gap-3">
          <Ionicons name="cloud-offline-outline" size={36} color={colors.muted} />
          <AppText variant="muted">
            Per la chat serve l&apos;aggiornamento del server (migrazione 20261212000001_chat.sql)
          </AppText>
        </Card>
      </SafeAreaView>
    );
  }

  const onRefresh = async () => {
    setPulling(true);
    await useChat.getState().refresh();
    setPulling(false);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-white dark:bg-black">
      <FlatList
        data={list ?? []}
        keyExtractor={(c) => c.id}
        contentContainerClassName="gap-2 px-4 pb-10"
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.accent} />}
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            {heading}
            <View className="flex-row gap-2">
              <Button
                title="Nuova chat"
                icon="chatbubble-outline"
                className="min-h-12 flex-1"
                onPress={() => router.push({ pathname: '/chat/new', params: { mode: 'direct' } })}
              />
              <Button
                title="Nuovo gruppo"
                icon="people-outline"
                variant="secondary"
                className="min-h-12 flex-1"
                onPress={() => router.push({ pathname: '/chat/new', params: { mode: 'group' } })}
              />
            </View>
            {error && (
              <AppText variant="caption" className="text-red-600 dark:text-red-400">
                Impossibile aggiornare le chat. Tira giù per riprovare.
              </AppText>
            )}
          </View>
        }
        ListEmptyComponent={
          list === null ? (
            <ActivityIndicator className="mt-8" color={colors.accent} />
          ) : (
            <View className="items-center gap-2 py-10">
              <Ionicons name="chatbubbles-outline" size={40} color={colors.muted} />
              <AppText variant="muted" className="text-center">
                Nessuna chat. Apri una chat dagli Amici, con il tasto a forma di fumetto, oppure tocca «Nuova chat».
              </AppText>
            </View>
          )
        }
        renderItem={({ item }) => (
          <ConversationRow
            chat={item}
            online={item.otherUserId ? onlineUsers.has(item.otherUserId) : undefined}
            onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
          />
        )}
        ListFooterComponent={
          (list?.length ?? 0) > 0 ? (
            <View className="flex-row items-center justify-center gap-1.5 pt-4">
              <Ionicons name="lock-closed" size={12} color={colors.muted} />
              <AppText variant="caption">I messaggi sono cifrati end-to-end</AppText>
            </View>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}
