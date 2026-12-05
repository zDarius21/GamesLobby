import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Edge } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  listFriendships,
  mpErrorMessage,
  removeFriendship,
  respondFriendRequest,
  searchUsers,
  sendFriendRequest,
} from '@/features/multiplayer/api';
import { openDirectChat } from '@/features/messages/actions';
import { chatErrorText } from '@/features/messages/api';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import type { FriendshipListItem } from '@/lib/database.types';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card, Input, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

function SmallButton({ title, onPress, variant = 'primary' }: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`min-h-11 justify-center rounded-xl px-4 active:opacity-70 ${
        variant === 'primary' ? 'bg-indigo-600 dark:bg-blue-600' : 'bg-slate-200 dark:bg-neutral-800'
      }`}
    >
      <AppText className={`text-sm font-semibold ${variant === 'primary' ? 'text-white' : ''}`}>{title}</AppText>
    </Pressable>
  );
}

function Row({
  name,
  avatar,
  online,
  children,
}: {
  name: string;
  avatar: string | null;
  /** solo per gli amici: mostra il pallino e la scritta Online / Offline */
  online?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <View className="min-h-16 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-neutral-900">
      <Avatar url={avatar} name={name} size={40} online={online} />
      <View className="flex-1">
        <AppText className="font-semibold" numberOfLines={1}>
          @{name}
        </AppText>
        {online !== undefined && (
          <AppText variant="caption" className={online ? 'text-green-600 dark:text-green-400' : ''}>
            {online ? 'Online' : 'Offline'}
          </AppText>
        )}
      </View>
      {children}
    </View>
  );
}

/**
 * Amici: ricerca per username, richieste ricevute e inviate, elenco degli amici.
 * Usata dalla scheda "Amici" della lobby (con titolo) e dalla pagina /friends aperta dai giochi.
 */
export function FriendsView({ title, edges = ['bottom', 'left', 'right'] }: { title?: string; edges?: Edge[] }) {
  const { user, profile, configured } = useAuth();
  const { colors } = useTheme();
  const onlineUsers = useOnlineUsers();
  const [list, setList] = useState<FriendshipListItem[] | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ id: string; username: string; avatar_url: string | null }[]>([]);
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(() => {
    listFriendships()
      .then(setList)
      .catch((e) => {
        setList([]);
        Alert.alert('Errore', mpErrorMessage(e));
      });
  }, []);

  useEffect(() => {
    refresh();
    if (!supabase || !user) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`friends:${user.id}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `addressee_id=eq.${user.id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `requester_id=eq.${user.id}` }, refresh)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [refresh, user]);

  // Ricerca con ritardo di 300 ms mentre si scrive.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!user || query.trim().length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(() => {
      searchUsers(query, user.id)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 300);
  }, [query, user]);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      refresh();
    } catch (e) {
      Alert.alert('Errore', mpErrorMessage(e));
    }
  };

  const add = (username: string) =>
    act(async () => {
      const r = await sendFriendRequest(username);
      if (r === 'accepted') Alert.alert('Ora siete amici!', `Anche @${username} ti aveva mandato una richiesta.`);
    });

  const confirmRemove = (f: FriendshipListItem) =>
    Alert.alert('Rimuovere amico?', `@${f.username} non sarà più tra i tuoi amici.`, [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Rimuovi', style: 'destructive', onPress: () => act(() => removeFriendship(f.id)) },
    ]);

  const heading = title ? (
    <View className="pb-2 pt-8">
      <AppText variant="title">{title}</AppText>
      <AppText variant="muted">Trova i tuoi amici e invitali a giocare.</AppText>
    </View>
  ) : null;

  if (!configured || !user) {
    return (
      <Screen scroll edges={edges}>
        {heading}
        <Card className="mt-4 gap-3">
          <Ionicons name="people" size={36} color={colors.accent} />
          <AppText variant="heading">Gioca con gli amici</AppText>
          <AppText variant="muted">
            {configured
              ? 'Accedi per cercare i tuoi amici, aggiungerli e invitarli nelle partite online.'
              : 'Gli amici e le partite online non sono disponibili in questa versione: serve la configurazione del server.'}
          </AppText>
          {configured && <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />}
        </Card>
      </Screen>
    );
  }

  const byUser = new Map((list ?? []).map((f) => [f.user_id, f]));
  const incoming = (list ?? []).filter((f) => f.status === 'pending' && f.direction === 'incoming');
  const outgoing = (list ?? []).filter((f) => f.status === 'pending' && f.direction === 'outgoing');
  // prima gli amici online, poi gli altri (ognuno dei due gruppi nell'ordine del server)
  const friends = (list ?? [])
    .filter((f) => f.status === 'accepted')
    .sort((a, b) => Number(onlineUsers.has(b.user_id)) - Number(onlineUsers.has(a.user_id)));
  const onlineCount = friends.filter((f) => onlineUsers.has(f.user_id)).length;

  return (
    <Screen scroll edges={edges}>
      {heading}
      {!profile?.username && (
        <Card className="mt-2 gap-2 bg-amber-50 dark:bg-amber-950">
          <AppText className="font-semibold">Scegli uno username per farti trovare dagli amici</AppText>
          <Button title="Imposta username" variant="secondary" onPress={() => router.push('/setup-profile')} />
        </Card>
      )}
      <View className="gap-3 pt-4">
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="Cerca per username"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {searching && <ActivityIndicator color={colors.accent} />}
        {results.map((r) => {
          const rel = byUser.get(r.id);
          return (
            <Row key={r.id} name={r.username} avatar={r.avatar_url}>
              {!rel ? (
                <SmallButton title="Aggiungi" onPress={() => add(r.username)} />
              ) : rel.status === 'accepted' ? (
                <AppText variant="caption">Amici</AppText>
              ) : rel.direction === 'outgoing' ? (
                <AppText variant="caption">Richiesta inviata</AppText>
              ) : (
                <SmallButton title="Accetta" onPress={() => act(() => respondFriendRequest(rel.id, true))} />
              )}
            </Row>
          );
        })}
        {query.trim().length >= 2 && !searching && results.length === 0 && (
          <AppText variant="muted" className="text-sm">
            Nessun giocatore trovato
          </AppText>
        )}
      </View>

      {list === null ? (
        <ActivityIndicator className="mt-8" color={colors.accent} />
      ) : (
        <View className="gap-6 pt-6">
          {incoming.length > 0 && (
            <View className="gap-2">
              <AppText variant="heading">Richieste ricevute</AppText>
              {incoming.map((f) => (
                <Row key={f.id} name={f.username} avatar={f.avatar_url}>
                  <SmallButton title="Accetta" onPress={() => act(() => respondFriendRequest(f.id, true))} />
                  <SmallButton title="Rifiuta" variant="secondary" onPress={() => act(() => respondFriendRequest(f.id, false))} />
                </Row>
              ))}
            </View>
          )}

          <View className="gap-2">
            <AppText variant="heading">
              Amici ({friends.length}){onlineCount > 0 ? ` · ${onlineCount} online` : ''}
            </AppText>
            {friends.length === 0 ? (
              <View className="items-center gap-2 py-6">
                <Ionicons name="people-outline" size={40} color={colors.muted} />
                <AppText variant="muted" className="text-center">
                  Cerca i tuoi amici per username e mandagli una richiesta.
                </AppText>
              </View>
            ) : (
              friends.map((f) => (
                <Row key={f.id} name={f.username} avatar={f.avatar_url} online={onlineUsers.has(f.user_id)}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Scrivi a @${f.username}`}
                    hitSlop={8}
                    onPress={() => {
                      if (!user) return;
                      openDirectChat(user.id, f.user_id)
                        .then((id) => router.push({ pathname: '/chat/[id]', params: { id } }))
                        .catch((e) => Alert.alert('Impossibile aprire la chat', chatErrorText(e)));
                    }}
                    className="p-2"
                  >
                    <Ionicons name="chatbubble-outline" size={20} color={colors.muted} />
                  </Pressable>
                  <Pressable accessibilityLabel={`Rimuovi @${f.username}`} hitSlop={8} onPress={() => confirmRemove(f)} className="p-2">
                    <Ionicons name="person-remove-outline" size={20} color={colors.muted} />
                  </Pressable>
                </Row>
              ))
            )}
          </View>

          {outgoing.length > 0 && (
            <View className="gap-2">
              <AppText variant="heading">Richieste inviate</AppText>
              {outgoing.map((f) => (
                <Row key={f.id} name={f.username} avatar={f.avatar_url}>
                  <SmallButton title="Annulla" variant="secondary" onPress={() => act(() => removeFriendship(f.id))} />
                </Row>
              ))}
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}
