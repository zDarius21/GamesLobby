import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { createGroup, openDirectChat } from '@/features/messages/actions';
import { chatErrorText } from '@/features/messages/api';
import { GROUP_NAME_MAX } from '@/features/messages/crypto';
import { codePointLength } from '@/features/messages/format';
import { listFriendships } from '@/features/multiplayer/api';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import type { FriendshipListItem } from '@/lib/database.types';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Input, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Un gruppo ha al massimo 20 membri: io più 19 amici. */
const MAX_FRIENDS_IN_GROUP = 19;

/** Nuova chat 1 a 1 (?mode=direct) o nuovo gruppo (?mode=group), scegliendo tra gli amici. */
export default function NewChatScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const group = mode === 'group';
  const { user } = useAuth();
  const { colors } = useTheme();
  const onlineUsers = useOnlineUsers();
  const [friends, setFriends] = useState<FriendshipListItem[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    listFriendships()
      .then((l) => setFriends(l.filter((f) => f.status === 'accepted')))
      .catch(() => setFriends([]));
  }, []);

  const openWith = async (f: FriendshipListItem) => {
    if (!user || busy) return;
    setBusy(f.user_id);
    try {
      const id = await openDirectChat(user.id, f.user_id);
      router.replace({ pathname: '/chat/[id]', params: { id } });
    } catch (e) {
      Alert.alert('Impossibile aprire la chat', chatErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  const toggle = (id: string) =>
    setSelected((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (cur.length >= MAX_FRIENDS_IN_GROUP) {
        Alert.alert('Gruppo pieno', `Puoi scegliere al massimo ${MAX_FRIENDS_IN_GROUP} amici (20 membri con te).`);
        return cur;
      }
      return [...cur, id];
    });

  const trimmed = name.trim();
  const nameLength = codePointLength(trimmed);
  const canCreate = nameLength >= 1 && nameLength <= GROUP_NAME_MAX && selected.length >= 1 && !busy;

  const create = async () => {
    if (!user || !canCreate) return;
    setBusy('group');
    try {
      const id = await createGroup(user.id, selected, trimmed);
      router.replace({ pathname: '/chat/[id]', params: { id } });
    } catch (e) {
      Alert.alert('Impossibile creare il gruppo', chatErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: group ? 'Nuovo gruppo' : 'Nuova chat' }} />
      {group && (
        <View className="gap-1 pt-4">
          <Input
            label="Nome del gruppo"
            value={name}
            onChangeText={setName}
            placeholder="Es. Briscola del giovedì"
            maxLength={GROUP_NAME_MAX * 2}
            returnKeyType="done"
          />
          <AppText variant="caption" className={`ml-1 ${nameLength > GROUP_NAME_MAX ? 'text-red-600 dark:text-red-400' : ''}`}>
            {nameLength}/{GROUP_NAME_MAX} · {selected.length} {selected.length === 1 ? 'amico scelto' : 'amici scelti'}
          </AppText>
        </View>
      )}

      <AppText variant="heading" className="pb-2 pt-5">
        {group ? 'Scegli gli amici' : 'A chi vuoi scrivere?'}
      </AppText>

      {friends === null ? (
        <ActivityIndicator className="mt-6" color={colors.accent} />
      ) : friends.length === 0 ? (
        <View className="items-center gap-2 py-6">
          <Ionicons name="people-outline" size={40} color={colors.muted} />
          <AppText variant="muted" className="text-center">
            Non hai ancora amici. Aggiungili dalla scheda Amici, poi torna qui.
          </AppText>
        </View>
      ) : (
        <View className="gap-2">
          {friends.map((f) => {
            const checked = selected.includes(f.user_id);
            return (
              <Pressable
                key={f.id}
                accessibilityRole={group ? 'checkbox' : 'button'}
                accessibilityState={group ? { checked } : undefined}
                accessibilityLabel={group ? `@${f.username}` : `Scrivi a @${f.username}`}
                onPress={() => (group ? toggle(f.user_id) : openWith(f))}
                className="min-h-16 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 active:opacity-70 dark:bg-neutral-900"
              >
                <Avatar url={f.avatar_url} name={f.username} size={40} online={onlineUsers.has(f.user_id)} />
                <AppText className="flex-1 font-semibold" numberOfLines={1}>
                  @{f.username}
                </AppText>
                {group ? (
                  <Ionicons
                    name={checked ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={checked ? colors.accent : colors.muted}
                  />
                ) : busy === f.user_id ? (
                  <ActivityIndicator color={colors.accent} />
                ) : (
                  <Ionicons name="chatbubble-outline" size={20} color={colors.muted} />
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      {group && (
        <Button title="Crea gruppo" icon="people" className="mt-6" onPress={create} disabled={!canCreate} loading={busy === 'group'} />
      )}
    </Screen>
  );
}
