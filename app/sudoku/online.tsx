import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { DIFFICULTIES, DIFFICULTY_LABELS, Difficulty } from '@/features/game/engine/types';
import {
  createRoom,
  dismissInvite,
  joinRoom,
  listFriendships,
  mpErrorMessage,
  myActiveRooms,
  myInvites,
} from '@/features/multiplayer/api';
import { normalizeRoomCode } from '@/features/multiplayer/logic';
import { ActiveRoom, Invite, MODE_LABELS, RoomMode } from '@/features/multiplayer/types';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { AppText, Button, Card, Input, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function OnlineScreen() {
  const { user, profile, configured } = useAuth();
  const { colors } = useTheme();
  const [mode, setMode] = useState<RoomMode>('race');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [active, setActive] = useState<ActiveRoom[]>([]);
  const [pendingFriends, setPendingFriends] = useState(0);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [i, a, f] = await Promise.all([myInvites(), myActiveRooms(), listFriendships()]);
      setInvites(i);
      setActive(a);
      setPendingFriends(f.filter((x) => x.status === 'pending' && x.direction === 'incoming').length);
    } catch (e) {
      console.warn('Online non disponibile', e);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // Inviti e richieste di amicizia in tempo reale.
  useEffect(() => {
    if (!supabase || !user) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`online:${user.id}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_invites', filter: `to_user=eq.${user.id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `addressee_id=eq.${user.id}` }, refresh)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [user, refresh]);

  if (!configured || !user) {
    return (
      <Screen scroll>
        <View className="pb-4 pt-8">
          <AppText variant="title">Online</AppText>
        </View>
        <Card className="gap-3">
          <Ionicons name="people" size={36} color={colors.accent} />
          <AppText variant="heading">Gioca con gli amici</AppText>
          <AppText variant="muted">
            Sfida i tuoi amici in Gara o risolvete insieme lo stesso sudoku in Cooperativa. Serve un account.
          </AppText>
          {configured && <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />}
        </Card>
      </Screen>
    );
  }

  const needUsername = !profile?.username;

  const create = async () => {
    setBusy('create');
    try {
      const id = await createRoom(mode, difficulty);
      router.push({ pathname: '/room/[id]', params: { id: id } });
    } catch (e) {
      Alert.alert('Impossibile creare la stanza', mpErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const join = async (raw: string) => {
    const c = normalizeRoomCode(raw);
    if (!c) return Alert.alert('Codice non valido', 'Il codice ha 6 caratteri, es. K7PQ2M');
    setBusy('join');
    try {
      const id = await joinRoom(c);
      setCode('');
      router.push({ pathname: '/room/[id]', params: { id: id } });
    } catch (e) {
      Alert.alert('Impossibile entrare', mpErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Online</AppText>
        <AppText variant="muted">Sfida i tuoi amici o giocate insieme.</AppText>
      </View>

      {needUsername && (
        <Card className="mb-4 gap-2 bg-amber-50 dark:bg-amber-950">
          <AppText className="font-semibold">Scegli uno username per giocare online</AppText>
          <Button title="Imposta username" variant="secondary" onPress={() => router.push('/setup-profile')} />
        </Card>
      )}

      {/* Amici */}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/friends')}
        className="mb-4 min-h-16 flex-row items-center gap-3 rounded-3xl bg-slate-100 px-4 active:opacity-70 dark:bg-neutral-900"
      >
        <Ionicons name="people-outline" size={24} color={colors.text} />
        <AppText className="flex-1 font-semibold">Amici</AppText>
        {pendingFriends > 0 && (
          <View className="min-w-6 items-center rounded-full bg-red-500 px-2 py-0.5">
            <AppText className="text-xs font-bold text-white">{pendingFriends}</AppText>
          </View>
        )}
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </Pressable>

      {/* Inviti */}
      {invites.length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Inviti</AppText>
          {invites.map((inv) => (
            <Card key={inv.room_id} className="gap-3 bg-indigo-50 dark:bg-neutral-900">
              <View className="flex-row items-center gap-3">
                <Ionicons name="mail-unread-outline" size={24} color={colors.accent} />
                <View className="flex-1">
                  <AppText className="font-semibold">@{inv.from_username} ti invita</AppText>
                  <AppText variant="caption">
                    {MODE_LABELS[inv.mode]} · {DIFFICULTY_LABELS[inv.difficulty]}
                  </AppText>
                </View>
              </View>
              <View className="flex-row gap-2">
                <Button title="Entra" className="flex-1" loading={busy === 'join'} onPress={() => join(inv.code)} />
                <Button
                  title="Ignora"
                  variant="secondary"
                  className="flex-1"
                  onPress={() => dismissInvite(inv.room_id).then(refresh).catch(() => {})}
                />
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* Stanze attive */}
      {active.length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Le tue stanze</AppText>
          {active.map((r) => (
            <Pressable
              key={r.room_id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/room/[id]', params: { id: r.room_id } })}
              className="min-h-16 flex-row items-center gap-3 rounded-3xl bg-slate-100 px-4 active:opacity-70 dark:bg-neutral-900"
            >
              <View className={`h-3 w-3 rounded-full ${r.status === 'playing' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <View className="flex-1">
                <AppText className="font-semibold">
                  {MODE_LABELS[r.mode]} · {DIFFICULTY_LABELS[r.difficulty]}
                </AppText>
                <AppText variant="caption">
                  {r.status === 'playing' ? 'In corso' : 'In attesa'} · {r.players} giocatori · {r.code}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      )}

      {/* Crea */}
      <Card className="mb-4 gap-3">
        <AppText variant="heading">Crea una stanza</AppText>
        <SegmentedControl<RoomMode>
          options={[
            { value: 'race', label: 'Gara' },
            { value: 'coop', label: 'Cooperativa' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <AppText variant="caption">
          {mode === 'race'
            ? 'Stesso sudoku per tutti: vince chi finisce per primo. Vedi solo la percentuale degli avversari.'
            : 'Un’unica griglia condivisa: ogni giocatore ha il suo colore.'}
        </AppText>
        <SegmentedControl<Difficulty>
          options={DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))}
          value={difficulty}
          onChange={setDifficulty}
        />
        <Button title="Crea stanza" icon="add" loading={busy === 'create'} disabled={needUsername} onPress={create} />
      </Card>

      {/* Entra con codice */}
      <Card className="gap-3">
        <AppText variant="heading">Entra con un codice</AppText>
        <Input
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          placeholder="es. K7PQ2M"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={8}
          onSubmitEditing={() => join(code)}
        />
        <Button
          title="Entra"
          variant="secondary"
          icon="enter-outline"
          loading={busy === 'join'}
          disabled={needUsername || code.trim().length < 6}
          onPress={() => join(code)}
        />
      </Card>
    </Screen>
  );
}
