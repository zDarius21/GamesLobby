import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import type { Color } from '@/features/chess/engine/game';
import {
  ChessInvite,
  ChessLeaderRow,
  chessErrorMessage,
  chessLeaderboard,
  ChessRating,
  createChessGame,
  dismissChessInvite,
  joinChessGame,
  myChessGames,
  MyChessGame,
  myChessInvites,
  myChessRating,
  TIME_CONTROLS,
  timeControlLabel,
} from '@/features/chess/online';
import { normalizeRoomCode } from '@/features/multiplayer/logic';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card, Input, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

type TcId = (typeof TIME_CONTROLS)[number]['id'];

export default function ChessOnlineScreen() {
  const { user, profile, configured } = useAuth();
  const { colors } = useTheme();
  const [color, setColor] = useState<Color | 'random'>('random');
  const [tc, setTc] = useState<TcId>('10+0');
  const [rated, setRated] = useState(true);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [invites, setInvites] = useState<ChessInvite[]>([]);
  const [games, setGames] = useState<MyChessGame[]>([]);
  const [rating, setRating] = useState<ChessRating | null>(null);
  const [leaders, setLeaders] = useState<ChessLeaderRow[]>([]);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [i, g, r, l] = await Promise.all([myChessInvites(), myChessGames(), myChessRating(), chessLeaderboard(20)]);
      setInvites(i);
      setGames(g);
      setRating(r);
      setLeaders(l);
    } catch (e) {
      console.warn('Scacchi online non disponibili', e);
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
      .channel(uniqueTopic(`chess-invites:${user.id}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chess_invites', filter: `to_user=eq.${user.id}` }, refresh)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [user, refresh]);

  const open = (id: string) => router.push({ pathname: '/chess-room/[id]', params: { id } });

  if (!configured || !user) {
    return (
      <Screen scroll>
        <View className="pb-4 pt-8">
          <AppText variant="title">Online</AppText>
        </View>
        <Card className="gap-3">
          <Ionicons name="people" size={36} color={colors.accent} />
          <AppText variant="heading">Gioca a scacchi con gli amici</AppText>
          <AppText variant="muted">Crea una partita, condividi il codice e sfida chi vuoi, con o senza orologio. Serve un account.</AppText>
          {configured && <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />}
        </Card>
      </Screen>
    );
  }

  const create = async () => {
    const t = TIME_CONTROLS.find((x) => x.id === tc)!;
    setBusy('create');
    try {
      open(await createChessGame(color, t.base, t.inc, rated));
    } catch (e) {
      Alert.alert('Impossibile creare la partita', chessErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const join = async (raw: string) => {
    const c = normalizeRoomCode(raw);
    if (!c) return Alert.alert('Codice non valido', 'Il codice ha 6 caratteri, es. K7PQ2M');
    setBusy('join');
    try {
      const id = await joinChessGame(c);
      setCode('');
      open(id);
    } catch (e) {
      Alert.alert('Impossibile entrare', chessErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Online</AppText>
        <AppText variant="muted">Scacchi con gli amici · 2 giocatori</AppText>
      </View>

      {!profile?.username && (
        <Card className="mb-4 gap-2 bg-amber-50 dark:bg-amber-950">
          <AppText className="font-semibold">Scegli uno username per giocare online</AppText>
          <Button title="Imposta username" variant="secondary" onPress={() => router.push('/setup-profile')} />
        </Card>
      )}

      {rating && (
        <Card className="mb-4 flex-row items-center gap-4">
          <Ionicons name="trophy" size={32} color="#f59e0b" />
          <View className="flex-1">
            <AppText className="text-2xl font-bold">{rating.rating}</AppText>
            <AppText variant="caption">
              Punteggio Elo · record {rating.peak} · {rating.wins}V {rating.draws}P {rating.losses}S
            </AppText>
          </View>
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

      {invites.length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Inviti</AppText>
          {invites.map((i) => (
            <Card key={i.game_id} className="flex-row items-center gap-3">
              <View className="flex-1">
                <AppText className="font-semibold">@{i.from_username}</AppText>
                <AppText variant="caption">
                  {timeControlLabel(i.base_ms, i.inc_ms)} · {i.rated ? 'vale per l\'Elo' : 'amichevole'} · codice {i.code}
                </AppText>
              </View>
              <Button title="Gioca" onPress={() => join(i.code)} className="min-h-11 px-4" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Rifiuta invito"
                onPress={() => dismissChessInvite(i.game_id).then(refresh)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Card>
          ))}
        </View>
      )}

      {games.length > 0 && (
        <View className="mb-4 gap-2">
          <AppText variant="heading">Le tue partite</AppText>
          {games.map((g) => {
            const myTurn = g.status === 'playing' && g.my_color === g.turn;
            return (
              <Pressable
                key={g.game_id}
                accessibilityRole="button"
                onPress={() => open(g.game_id)}
                className="min-h-16 flex-row items-center gap-3 rounded-3xl bg-indigo-50 px-4 active:opacity-70 dark:bg-neutral-900"
              >
                <Ionicons
                  name={g.status === 'lobby' ? 'hourglass-outline' : myTurn ? 'alert-circle' : 'time-outline'}
                  size={24}
                  color={myTurn ? '#f59e0b' : colors.accent}
                />
                <View className="flex-1">
                  <AppText className="font-semibold">
                    {g.status === 'lobby' ? 'In attesa di un avversario' : `Contro @${g.opponent ?? '?'}`}
                  </AppText>
                  <AppText variant="caption">
                    {g.status === 'lobby'
                      ? `Codice ${g.code}`
                      : `${myTurn ? 'Tocca a te' : "Tocca all'avversario"} · mossa ${Math.floor(g.moves / 2) + 1}`}{' '}
                    · {timeControlLabel(g.base_ms, g.inc_ms)}
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </Pressable>
            );
          })}
        </View>
      )}

      <Card className="mb-4 gap-3">
        <AppText variant="heading">Crea una partita</AppText>
        <AppText variant="caption" className="text-sm">
          Il tuo colore
        </AppText>
        <SegmentedControl
          options={[
            { value: 'w' as const, label: 'Bianco' },
            { value: 'random' as const, label: 'A caso' },
            { value: 'b' as const, label: 'Nero' },
          ]}
          value={color}
          onChange={setColor}
        />
        <AppText variant="caption" className="text-sm">
          Tempo
        </AppText>
        <View className="flex-row flex-wrap gap-2">
          {TIME_CONTROLS.map((t) => {
            const active = t.id === tc;
            return (
              <Pressable
                key={t.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setTc(t.id)}
                className={`min-h-12 min-w-[30%] flex-1 items-center justify-center rounded-2xl px-3 py-1.5 ${
                  active ? 'bg-indigo-600 dark:bg-blue-600' : 'bg-white dark:bg-neutral-800'
                }`}
              >
                <AppText className={`font-semibold ${active ? 'text-white' : ''}`}>{t.label}</AppText>
                <AppText className={`text-[11px] ${active ? 'text-white/80' : 'text-slate-500 dark:text-neutral-400'}`}>{t.kind}</AppText>
              </Pressable>
            );
          })}
        </View>
        <View className="min-h-12 flex-row items-center gap-3">
          <View className="flex-1">
            <AppText className="font-semibold">{"Vale per l'Elo"}</AppText>
            <AppText variant="caption">{"Se la disattivi è un'amichevole"}</AppText>
          </View>
          <Switch value={rated} onValueChange={setRated} />
        </View>
        <Button title="Crea partita" icon="add" onPress={create} loading={busy === 'create'} disabled={!profile?.username} />
      </Card>

      <Card className="mb-6 gap-3">
        <AppText variant="heading">Entra con un codice</AppText>
        <Input value={code} onChangeText={setCode} placeholder="Es. K7PQ2M" autoCapitalize="characters" autoCorrect={false} maxLength={6} />
        <Button
          title="Entra"
          variant="secondary"
          icon="enter-outline"
          onPress={() => join(code)}
          loading={busy === 'join'}
          disabled={!profile?.username}
        />
      </Card>

      {leaders.length > 0 && (
        <View className="gap-2">
          <AppText variant="heading">Classifica Elo</AppText>
          {leaders.map((l, i) => (
            <View
              key={l.user_id}
              className={`min-h-14 flex-row items-center gap-3 rounded-2xl px-4 ${
                l.user_id === user.id ? 'bg-indigo-50 dark:bg-neutral-800' : 'bg-slate-100 dark:bg-neutral-900'
              }`}
            >
              <AppText className="w-6 text-center font-bold">{i + 1}</AppText>
              <Avatar url={l.avatar_url} name={l.username} size={32} />
              <View className="flex-1">
                <AppText className="font-semibold">@{l.username}</AppText>
                <AppText variant="caption">
                  {l.games} partite · {l.wins}V {l.draws}P {l.losses}S
                </AppText>
              </View>
              <AppText className="text-lg font-bold tabular-nums">{l.rating}</AppText>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}
