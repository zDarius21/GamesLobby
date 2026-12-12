import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCardGameId } from '@/features/cards/GameContext';
import { CARD_GAMES, goalCaption, isCardGameId } from '@/features/cards/catalog';
import { defaultGoal, hasOnline, onlineGoalOptions, onlinePlayerOptions } from '@/features/cards/engine/auto';
import { AI_LEVEL_LABELS, AI_LEVELS, AiLevel, CardGameId } from '@/features/cards/engine/deck';
import {
  CardInvite,
  cardErrorMessage,
  createCardRoom,
  dismissCardInvite,
  joinCardRoom,
  myCardInvites,
  myCardRooms,
  MyCardRoom,
} from '@/features/cards/online/api';
import { normalizeRoomCode } from '@/features/multiplayer/logic';
import { pokerOptionsFor, PokerSetup } from '@/features/cards/components/PokerSetup';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { AppText, Button, Card, Input, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function CardOnlineScreen() {
  const game = useCardGameId();
  if (!isCardGameId(game)) return null;
  return <Online game={game} />;
}

function Online({ game }: { game: CardGameId }) {
  const info = CARD_GAMES[game];
  const { user, profile, configured } = useAuth();
  const onlineOk = hasOnline(game);
  const { colors } = useTheme();
  const [level, setLevel] = useState<AiLevel>('medium');
  const options = onlinePlayerOptions(game);
  const [seats, setSeats] = useState(options[0]);
  // quanti amici aspettare: gli altri posti li occupa subito il computer (con 2 posti c'è solo un amico)
  const [friends, setFriends] = useState(options[0] - 1);
  const tableSeats = options.length > 1 ? seats : options[0];
  const maxFriends = Math.max(1, tableSeats - 1);
  const friendCount = Math.min(friends, maxFriends);
  // tante scelte di posti (Arcobaleno, fino a 8): solo i numeri, in ordine
  const many = options.length > 4;
  const goals = onlineGoalOptions(game);
  const [goal, setGoal] = useState(defaultGoal(goals, game));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [invites, setInvites] = useState<CardInvite[]>([]);
  const [rooms, setRooms] = useState<MyCardRoom[]>([]);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [i, r] = await Promise.all([myCardInvites(), myCardRooms()]);
      setInvites(i);
      setRooms(r);
    } catch (e) {
      console.warn('Online carte non disponibile', e);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (!supabase || !user) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`card-invites:${user.id}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'card_room_invites', filter: `to_user=eq.${user.id}` }, refresh)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [user, refresh]);

  const open = (id: string) => router.push({ pathname: '/card-room/[id]', params: { id } });

  if (!onlineOk) {
    return (
      <Screen scroll>
        <View className="pb-4 pt-8">
          <AppText variant="title">Online</AppText>
          <AppText variant="muted">{info.name} si gioca contro il banco, senza partite online.</AppText>
        </View>
      </Screen>
    );
  }

  if (!configured || !user) {
    return (
      <Screen scroll>
        <View className="pb-4 pt-8">
          <AppText variant="title">Online</AppText>
        </View>
        <Card className="gap-3">
          <Ionicons name="people" size={36} color={colors.accent} />
          <AppText variant="heading">Gioca a {info.name} con gli amici</AppText>
          <AppText variant="muted">Crea una stanza e invita gli amici: i posti liberi li occupa il computer. Serve un account.</AppText>
          {configured && <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />}
        </Card>
      </Screen>
    );
  }

  const create = async () => {
    setBusy('create');
    try {
      open(
        await createCardRoom(
          game,
          level,
          options.length > 1 ? seats : undefined,
          goals.length > 0 ? goal : undefined,
          game === 'texas' && goal ? pokerOptionsFor(goal) : undefined,
          // tutti i posti per persone: nessun limite (va bene anche senza l'ultima migrazione)
          friendCount < maxFriends ? friendCount + 1 : undefined,
        ),
      );
    } catch (e) {
      Alert.alert('Impossibile creare la stanza', cardErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const join = async (raw: string) => {
    const c = normalizeRoomCode(raw);
    if (!c) return Alert.alert('Codice non valido', 'Il codice ha 6 caratteri, es. K7PQ2M');
    setBusy('join');
    try {
      const id = await joinCardRoom(c);
      setCode('');
      open(id);
    } catch (e) {
      Alert.alert('Impossibile entrare', cardErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const gameInvites = invites.filter((i) => i.game === game);
  const otherInvites = invites.filter((i) => i.game !== game);
  const myRooms = rooms.filter((r) => r.game === game);

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Online</AppText>
        <AppText variant="muted">
          {info.name} con gli amici ·{' '}
          {options.length > 2 ? `da ${Math.min(...options)} a ${Math.max(...options)}` : options.join(' o ')} posti
        </AppText>
      </View>

      {!profile?.username && (
        <Card className="mb-4 gap-2 bg-amber-50 dark:bg-amber-950">
          <AppText className="font-semibold">Scegli uno username per giocare online</AppText>
          <Button title="Imposta username" variant="secondary" onPress={() => router.push('/setup-profile')} />
        </Card>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/friends')}
        className="mb-4 min-h-16 flex-row items-center gap-3 rounded-3xl bg-slate-100 px-4 active:opacity-70 dark:bg-neutral-900"
      >
        <Ionicons name="people-outline" size={24} color={colors.text} />
        <AppText className="flex-1 font-semibold">Amici</AppText>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </Pressable>

      {[...gameInvites, ...otherInvites].length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Inviti</AppText>
          {[...gameInvites, ...otherInvites].map((i) => (
            <Card key={i.room_id} className="flex-row items-center gap-3">
              <View className="flex-1">
                <AppText className="font-semibold">@{i.from_username}</AppText>
                <AppText variant="caption">
                  {CARD_GAMES[i.game].name} · codice {i.code}
                </AppText>
              </View>
              <Button title="Entra" onPress={() => join(i.code)} className="min-h-11 px-4" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Rifiuta invito"
                onPress={() => dismissCardInvite(i.room_id).then(refresh)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Card>
          ))}
        </View>
      )}

      {myRooms.length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Le tue stanze</AppText>
          {myRooms.map((r) => (
            <Pressable
              key={r.room_id}
              accessibilityRole="button"
              onPress={() => open(r.room_id)}
              className="min-h-16 flex-row items-center gap-3 rounded-3xl bg-indigo-50 px-4 active:opacity-70 dark:bg-neutral-900"
            >
              <Ionicons name={r.status === 'playing' ? 'play-circle' : 'hourglass-outline'} size={24} color={colors.accent} />
              <View className="flex-1">
                <AppText className="font-semibold">{r.status === 'playing' ? 'Partita in corso' : 'In attesa'}</AppText>
                <AppText variant="caption">
                  Codice {r.code} · {r.players}/{r.seats} giocatori
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      )}

      <Card className="mb-4 gap-3">
        <AppText variant="heading">Crea una stanza</AppText>
        {options.length > 1 && (
          <>
            <AppText variant="caption" className="text-sm">
              {many ? `Giocatori · in ${seats}, tu compreso` : 'Giocatori'}
            </AppText>
            <SegmentedControl
              options={(many ? [...options].sort((a, b) => a - b) : options).map((n) => ({
                value: String(n),
                label: many
                  ? String(n)
                  : game === 'blackjack'
                    ? `${n} posti`
                    : n === 2
                      ? 'In 2'
                      : n === 3
                        ? 'In 3'
                        : game === 'tresette-perdere' || game === 'arcobaleno'
                          ? 'In 4'
                          : 'In 4 a coppie',
              }))}
              value={String(seats)}
              onChange={(v) => {
                setSeats(Number(v));
                setFriends(Number(v) - 1);
              }}
            />
          </>
        )}
        {maxFriends > 1 && (
          <>
            <AppText variant="caption" className="text-sm">
              Contro quanti amici{maxFriends > 3 ? ` (${friendCount})` : ''} · {tableSeats - 1 - friendCount === 0 ? 'nessun posto al computer' : `${tableSeats - 1 - friendCount} ${tableSeats - 1 - friendCount === 1 ? 'posto' : 'posti'} al computer`}
            </AppText>
            <SegmentedControl
              options={Array.from({ length: maxFriends }, (_, i) => i + 1).map((k) => ({
                value: String(k),
                // con tanti posti bastano i numeri
                label: maxFriends > 3 ? String(k) : k === 1 ? '1 amico' : `${k} amici`,
              }))}
              value={String(friendCount)}
              onChange={(v) => setFriends(Number(v))}
            />
          </>
        )}
        {goals.length > 0 && (
          <>
            <AppText variant="caption" className="text-sm">
              Partita · {goalCaption(game, goal)}
            </AppText>
            <SegmentedControl
              options={goals.map((g) => ({ value: String(g.value), label: g.label }))}
              value={String(goal)}
              onChange={(v) => setGoal(Number(v))}
            />
          </>
        )}
        {game === 'texas' && goal && <PokerSetup startChips={goal} />}
        <AppText variant="caption" className="text-sm">
          Livello del computer per i posti liberi
        </AppText>
        <SegmentedControl
          options={AI_LEVELS.map((l) => ({ value: l, label: AI_LEVEL_LABELS[l] }))}
          value={level}
          onChange={setLevel}
        />
        <Button title="Crea stanza" icon="add" onPress={create} loading={busy === 'create'} disabled={!profile?.username} />
      </Card>

      <Card className="gap-3">
        <AppText variant="heading">Entra con un codice</AppText>
        <Input
          value={code}
          onChangeText={setCode}
          placeholder="Es. K7PQ2M"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
        />
        <Button
          title="Entra"
          variant="secondary"
          icon="enter-outline"
          onPress={() => join(code)}
          loading={busy === 'join'}
          disabled={!profile?.username}
        />
      </Card>
    </Screen>
  );
}
