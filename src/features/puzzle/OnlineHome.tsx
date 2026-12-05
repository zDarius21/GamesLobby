import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { normalizeRoomCode } from '@/features/multiplayer/logic';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { AppText, Button, Card, Input, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import {
  createPuzzleRoom,
  dismissPuzzleInvite,
  joinPuzzleRoom,
  myPuzzleInvites,
  myPuzzleRooms,
  MyPuzzleRoom,
  PUZZLE_GAME_NAMES,
  PUZZLE_MAX_GUESSES,
  PUZZLE_ROUND_MINUTES,
  PUZZLE_ROUNDS,
  PUZZLE_SAME,
  PuzzleGameId,
  PuzzleInvite,
  puzzleErrorMessage,
} from './online';

/** Scheda Online di "Indovina la parola" / "Indovina la bandiera" / "Indovina l'angolo". */
export function PuzzleOnlineScreen({ game }: { game: PuzzleGameId }) {
  const { user, profile, configured } = useAuth();
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [invites, setInvites] = useState<PuzzleInvite[]>([]);
  const [rooms, setRooms] = useState<MyPuzzleRoom[]>([]);
  const name = PUZZLE_GAME_NAMES[game];

  const refresh = useCallback(async () => {
    if (!user) return;
    const [i, r] = await Promise.allSettled([myPuzzleInvites(), myPuzzleRooms(game)]);
    if (i.status === 'fulfilled') setInvites(i.value.filter((x) => x.game === game));
    if (r.status === 'fulfilled') setRooms(r.value);
  }, [user, game]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (!supabase || !user) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`puzzle-online:${game}:${user.id}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'puzzle_room_invites', filter: `to_user=eq.${user.id}` }, refresh)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [user, game, refresh]);

  const open = (id: string) => router.push({ pathname: '/puzzle-room/[id]', params: { id } });

  if (!configured || !user) {
    return (
      <Screen scroll>
        <View className="pb-4 pt-8">
          <AppText variant="title">Online</AppText>
        </View>
        <Card className="gap-3">
          <Ionicons name="people" size={36} color={colors.accent} />
          <AppText variant="heading">Sfida gli amici</AppText>
          <AppText variant="muted">
            Fino a 4 giocatori, {PUZZLE_ROUNDS} round con {PUZZLE_SAME[game]} per tutti: vince chi fa più punti. Serve un account.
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
      open(await createPuzzleRoom(game));
    } catch (e) {
      Alert.alert('Impossibile creare la stanza', puzzleErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const join = async (c = code) => {
    const norm = normalizeRoomCode(c);
    if (!norm) {
      Alert.alert('Codice non valido', 'Il codice ha 6 caratteri, lettere e numeri.');
      return;
    }
    setBusy('join');
    try {
      open(await joinPuzzleRoom(norm));
      setCode('');
    } catch (e) {
      Alert.alert('Impossibile entrare', puzzleErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Online</AppText>
        <AppText variant="caption">
          {name} · sfida fino a 4 giocatori in {PUZZLE_ROUNDS} round
        </AppText>
      </View>

      {needUsername && (
        <Card className="mb-4 gap-2 bg-amber-50 dark:bg-amber-950">
          <AppText className="font-semibold">Scegli uno username</AppText>
          <AppText variant="muted" className="text-sm">
            Serve per giocare online e farti trovare dagli amici.
          </AppText>
          <Button title="Scegli username" onPress={() => router.push('/setup-profile')} />
        </Card>
      )}

      {invites.length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Inviti</AppText>
          {invites.map((i) => (
            <View key={i.room_id} className="min-h-16 flex-row items-center gap-3 rounded-3xl bg-amber-50 px-4 py-3 dark:bg-amber-950">
              <View className="flex-1">
                <AppText className="font-semibold">@{i.from_username} ti sfida</AppText>
                <AppText variant="caption">Codice {i.code}</AppText>
              </View>
              <Button title="Accetta" onPress={() => join(i.code)} disabled={!!busy || needUsername} className="min-h-11 px-4" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Rifiuta l'invito di ${i.from_username}`}
                hitSlop={10}
                onPress={() => {
                  setInvites((l) => l.filter((x) => x.room_id !== i.room_id));
                  dismissPuzzleInvite(i.room_id).catch(refresh);
                }}
              >
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {rooms.length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Le tue sfide</AppText>
          {rooms.map((r) => (
            <Pressable
              key={r.room_id}
              accessibilityRole="button"
              onPress={() => open(r.room_id)}
              className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 active:opacity-70 dark:bg-neutral-900"
            >
              <Ionicons name={r.status === 'playing' ? 'play-circle' : 'hourglass-outline'} size={24} color={colors.accent} />
              <View className="flex-1">
                <AppText className="font-semibold">{r.status === 'playing' ? 'In corso' : 'In attesa'}</AppText>
                <AppText variant="caption">
                  Codice {r.code} · {r.players} {r.players === 1 ? 'giocatore' : 'giocatori'}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      )}

      <Card className="mb-4 gap-3">
        <AppText variant="heading">Crea una sfida</AppText>
        <AppText variant="muted" className="text-sm">
          {game === 'reflex'
            ? `${PUZZLE_ROUNDS} round: in ognuno tutti hanno ${PUZZLE_SAME[game]} e giocano quando vogliono. Ogni round vale 1000 punti meno i millisecondi del tuo tempo; partire prima vale 0. Vince chi fa più punti, a parità chi finisce prima.`
            : `${PUZZLE_ROUNDS} round: in ognuno tutti hanno ${PUZZLE_SAME[game]} e giocano ognuno per conto suo${PUZZLE_ROUND_MINUTES[game] ? `, con ${PUZZLE_ROUND_MINUTES[game]} minuti per ogni parola` : ''}. Più in fretta indovini, più punti prendi (${PUZZLE_MAX_GUESSES[game]} al primo tentativo, 1 all'ultimo); vince chi ne fa di più, a parità chi finisce prima. Vedi i progressi degli altri senza scoprire le loro risposte.`}
        </AppText>
        <Button title="Crea stanza" icon="add" onPress={create} loading={busy === 'create'} disabled={needUsername} />
      </Card>

      <Card className="gap-3">
        <AppText variant="heading">Entra con un codice</AppText>
        <Input
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          placeholder="ABC123"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          onSubmitEditing={() => join()}
        />
        <Button title="Entra" icon="enter-outline" variant="secondary" onPress={() => join()} loading={busy === 'join'} disabled={needUsername} />
      </Card>
    </Screen>
  );
}
