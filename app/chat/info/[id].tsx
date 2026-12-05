import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Switch, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  addGroupMembers,
  chatErrorText,
  leaveGroup,
  removeGroupMember,
  renameGroup,
  setConversationMuted,
} from '@/features/messages/api';
import { GroupAvatar } from '@/features/messages/components/ChatHeader';
import {
  ConversationInfo,
  decryptGroupName,
  encryptGroupName,
  ensureCurrentKey,
  getConversation,
  getConversationKey,
  GROUP_NAME_MAX,
} from '@/features/messages/crypto';
import { codePointLength } from '@/features/messages/format';
import { useChat } from '@/features/messages/store';
import { listFriendships } from '@/features/multiplayer/api';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import type { FriendshipListItem } from '@/lib/database.types';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card, Input, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Un gruppo ha al massimo 20 membri. */
const MAX_GROUP_MEMBERS = 20;

/** Info della conversazione: membri, nome del gruppo, notifiche, uscita. */
export default function ChatInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const me = user?.id ?? null;
  const { colors } = useTheme();
  const onlineUsers = useOnlineUsers();

  const [info, setInfo] = useState<ConversationInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [groupName, setGroupName] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [friends, setFriends] = useState<FriendshipListItem[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!me || !id) return;
    try {
      const c = await getConversation(id);
      setInfo(c);
      setError(null);
      if (c.kind === 'group' && c.name_ciphertext && c.name_key_version) {
        const k = await getConversationKey(me, id, c.name_key_version);
        setGroupName(k ? decryptGroupName(id, c.name_key_version, k, c.name_ciphertext) : null);
      }
    } catch (e) {
      setError(chatErrorText(e));
    }
  }, [me, id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /** Dopo un'aggiunta o un'uscita il server alza la versione della chiave: questo telefono prepara la nuova. */
  const afterMembersChanged = async () => {
    if (me && id) await ensureCurrentKey(me, id).catch(() => null);
    await load();
    void useChat.getState().refresh();
  };

  const isGroup = info?.kind === 'group';
  const isAdmin = info?.my_role === 'admin';
  const other = info?.kind === 'direct' ? info.members.find((m) => m.user_id !== me) ?? null : null;

  const toggleMuted = async (muted: boolean) => {
    if (!id || !info) return;
    setInfo({ ...info, muted });
    useChat.getState().setMutedLocal(id, muted);
    try {
      await setConversationMuted(id, muted);
    } catch (e) {
      setInfo({ ...info, muted: !muted });
      useChat.getState().setMutedLocal(id, !muted);
      Alert.alert('Impossibile cambiare le notifiche', chatErrorText(e));
    }
  };

  const draftLength = codePointLength(draft.trim());
  const canRename = draftLength >= 1 && draftLength <= GROUP_NAME_MAX && busy === null;

  const saveName = async () => {
    if (!me || !id || !canRename) return;
    const name = draft.trim();
    setBusy('rename');
    try {
      const k = await ensureCurrentKey(me, id);
      if (!k) throw new Error('key_not_ready');
      await renameGroup(id, encryptGroupName(id, k.version, k.key, name), k.version);
      setEditing(false);
      await load();
      void useChat.getState().refresh();
    } catch (e) {
      Alert.alert('Impossibile rinominare il gruppo', chatErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  const openAdd = async () => {
    setAdding(true);
    setPicked([]);
    try {
      const l = await listFriendships();
      setFriends(l.filter((f) => f.status === 'accepted'));
    } catch {
      setFriends([]);
    }
  };

  const memberIds = new Set(info?.members.map((m) => m.user_id) ?? []);
  const candidates = (friends ?? []).filter((f) => !memberIds.has(f.user_id));
  const room = MAX_GROUP_MEMBERS - (info?.members.length ?? 0);

  const togglePick = (uid: string) =>
    setPicked((cur) => {
      if (cur.includes(uid)) return cur.filter((x) => x !== uid);
      if (cur.length >= room) {
        Alert.alert('Gruppo pieno', `Un gruppo ha al massimo ${MAX_GROUP_MEMBERS} membri.`);
        return cur;
      }
      return [...cur, uid];
    });

  const confirmAdd = async () => {
    if (!id || picked.length === 0) return;
    setBusy('add');
    try {
      await addGroupMembers(id, picked);
      setAdding(false);
      setPicked([]);
      await afterMembersChanged();
    } catch (e) {
      Alert.alert('Impossibile aggiungere i membri', chatErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  const confirmRemove = (uid: string, username: string | null) =>
    Alert.alert('Togliere dal gruppo?', `@${username ?? 'utente'} non potrà più leggere i messaggi nuovi.`, [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Togli',
        style: 'destructive',
        onPress: async () => {
          if (!id) return;
          setBusy(uid);
          try {
            await removeGroupMember(id, uid);
            await afterMembersChanged();
          } catch (e) {
            Alert.alert('Impossibile togliere il membro', chatErrorText(e));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  const confirmLeave = () =>
    Alert.alert('Uscire dal gruppo?', 'Non riceverai più i messaggi di questo gruppo.', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Esci',
        style: 'destructive',
        onPress: async () => {
          if (!id) return;
          setBusy('leave');
          try {
            await leaveGroup(id);
            await useChat.getState().refresh();
            router.dismissTo('/chat');
          } catch (e) {
            Alert.alert('Impossibile uscire dal gruppo', chatErrorText(e));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  if (!info) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <View className="flex-1 items-center justify-center gap-4">
          {error ? (
            <>
              <AppText variant="muted" className="text-center">
                {error}
              </AppText>
              <Button title="Riprova" variant="secondary" onPress={() => void load()} />
            </>
          ) : (
            <ActivityIndicator color={colors.accent} />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      {/* intestazione: avatar e nome */}
      <View className="items-center gap-2 pb-2 pt-6">
        {isGroup ? (
          <GroupAvatar size={84} />
        ) : (
          <Avatar url={other?.avatar_url ?? null} name={other?.username ?? '?'} size={84} online={other ? onlineUsers.has(other.user_id) : undefined} />
        )}
        {isGroup && editing ? (
          <View className="w-full gap-1">
            <Input
              label="Nome del gruppo"
              value={draft}
              onChangeText={setDraft}
              maxLength={GROUP_NAME_MAX * 2}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={saveName}
            />
            <AppText variant="caption" className={`ml-1 ${draftLength > GROUP_NAME_MAX ? 'text-red-600 dark:text-red-400' : ''}`}>
              {draftLength}/{GROUP_NAME_MAX}
            </AppText>
            <View className="flex-row gap-2 pt-1">
              <Button title="Annulla" variant="secondary" className="flex-1" onPress={() => setEditing(false)} />
              <Button title="Salva" className="flex-1" onPress={saveName} disabled={!canRename} loading={busy === 'rename'} />
            </View>
          </View>
        ) : (
          <View className="flex-row items-center gap-2">
            <AppText variant="title" numberOfLines={2} className="text-center">
              {isGroup ? groupName ?? 'Gruppo' : `@${other?.username ?? 'utente'}`}
            </AppText>
            {isGroup && isAdmin && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Rinomina il gruppo"
                hitSlop={10}
                onPress={() => {
                  setDraft(groupName ?? '');
                  setEditing(true);
                }}
              >
                <Ionicons name="pencil" size={20} color={colors.muted} />
              </Pressable>
            )}
          </View>
        )}
        {isGroup && (
          <AppText variant="muted">
            {info.members.length} membri
          </AppText>
        )}
      </View>

      {/* notifiche */}
      <Card className="mt-4 flex-row items-center gap-3">
        <Ionicons name={info.muted ? 'notifications-off-outline' : 'notifications-outline'} size={22} color={colors.text} />
        <AppText className="flex-1 font-semibold">Silenzia notifiche</AppText>
        <Switch value={info.muted} onValueChange={toggleMuted} accessibilityLabel="Silenzia notifiche" />
      </Card>

      {/* membri del gruppo */}
      {isGroup && (
        <>
          <View className="flex-row items-center justify-between pb-2 pt-6">
            <AppText variant="heading">Membri</AppText>
            {isAdmin && !adding && room > 0 && (
              <Button title="Aggiungi membri" icon="person-add-outline" variant="secondary" className="min-h-10 px-3" onPress={openAdd} />
            )}
          </View>

          {adding && (
            <Card className="mb-3 gap-2">
              <AppText className="font-semibold">Scegli gli amici da aggiungere</AppText>
              {friends === null ? (
                <ActivityIndicator color={colors.accent} />
              ) : candidates.length === 0 ? (
                <AppText variant="muted">Tutti i tuoi amici sono già nel gruppo.</AppText>
              ) : (
                candidates.map((f) => {
                  const checked = picked.includes(f.user_id);
                  return (
                    <Pressable
                      key={f.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      accessibilityLabel={`@${f.username}`}
                      onPress={() => togglePick(f.user_id)}
                      className="min-h-12 flex-row items-center gap-3 active:opacity-70"
                    >
                      <Avatar url={f.avatar_url} name={f.username} size={36} online={onlineUsers.has(f.user_id)} />
                      <AppText className="flex-1" numberOfLines={1}>
                        @{f.username}
                      </AppText>
                      <Ionicons
                        name={checked ? 'checkmark-circle' : 'ellipse-outline'}
                        size={24}
                        color={checked ? colors.accent : colors.muted}
                      />
                    </Pressable>
                  );
                })
              )}
              <View className="flex-row gap-2 pt-1">
                <Button title="Annulla" variant="secondary" className="flex-1" onPress={() => setAdding(false)} />
                <Button
                  title="Aggiungi"
                  className="flex-1"
                  onPress={confirmAdd}
                  disabled={picked.length === 0}
                  loading={busy === 'add'}
                />
              </View>
            </Card>
          )}

          <View className="gap-2">
            {info.members.map((m) => (
              <View key={m.user_id} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-neutral-900">
                <Avatar url={m.avatar_url} name={m.username ?? '?'} size={36} online={onlineUsers.has(m.user_id)} />
                <AppText className="flex-1 font-semibold" numberOfLines={1}>
                  @{m.username ?? 'utente'}
                  {m.user_id === me ? ' (tu)' : ''}
                </AppText>
                {m.role === 'admin' && (
                  <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-indigo-950">
                    <AppText variant="caption" className="font-semibold text-indigo-700 dark:text-indigo-300">
                      Admin
                    </AppText>
                  </View>
                )}
                {isAdmin && m.user_id !== me && (
                  busy === m.user_id ? (
                    <ActivityIndicator color={colors.accent} />
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Togli @${m.username ?? 'utente'} dal gruppo`}
                      hitSlop={8}
                      onPress={() => confirmRemove(m.user_id, m.username)}
                      className="rounded-full px-3 py-1.5 active:opacity-60"
                    >
                      <AppText className="font-semibold text-red-600 dark:text-red-400">Togli</AppText>
                    </Pressable>
                  )
                )}
              </View>
            ))}
          </View>

          <Button
            title="Esci dal gruppo"
            icon="exit-outline"
            variant="danger"
            className="mt-6"
            onPress={confirmLeave}
            loading={busy === 'leave'}
          />
        </>
      )}

      <View className="flex-row items-start gap-2 pb-6 pt-6">
        <Ionicons name="lock-closed" size={14} color={colors.muted} style={{ marginTop: 2 }} />
        <AppText variant="caption" className="flex-1">
          I messaggi sono cifrati end-to-end. Se reinstalli l&apos;app o cambi telefono non potrai leggere i messaggi vecchi.
        </AppText>
      </View>
    </Screen>
  );
}
