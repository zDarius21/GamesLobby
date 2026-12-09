import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, Text, View } from 'react-native';
import { listFriendships } from '@/features/multiplayer/api';
import type { FriendshipListItem } from '@/lib/database.types';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import { useInviteCooldown } from '@/features/invites/useInviteCooldown';
import { ShareToChat } from '@/features/messages/invites/ShareToChat';
import { useNewArrivals } from '@/features/multiplayer/useNewArrivals';
import { Avatar } from '@/ui/Avatar';
import { JoinPulse } from '@/ui/JoinPulse';
import { AppText, Button, Card } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import {
  invitePuzzleFriend,
  PUZZLE_GAME_NAMES,
  PUZZLE_MAX_PLAYERS,
  PuzzleRoomState,
  puzzleErrorMessage,
  startPuzzleRoom,
} from './online';

/** Sala d'attesa: codice da condividere, giocatori, amici da invitare, avvio. */
export function PuzzleLobby({ state, me, onLeave }: { state: PuzzleRoomState; me: string; onLeave: () => void }) {
  const { room, players } = state;
  const isHost = room.host_id === me;
  const { colors } = useTheme();
  const onlineUsers = useOnlineUsers();
  // chi entra: vibrazione e animazione della sua riga
  const arrivals = useNewArrivals(players.map((p) => p.user_id), me);
  const [friends, setFriends] = useState<FriendshipListItem[] | null>(null);
  const invites = useInviteCooldown();
  const [starting, setStarting] = useState(false);
  const name = PUZZLE_GAME_NAMES[room.game];

  useEffect(() => {
    listFriendships()
      .then((f) => setFriends(f.filter((x) => x.status === 'accepted')))
      .catch(() => setFriends([]));
  }, []);

  const share = () =>
    Share.share({
      message: `Sfidami a ${name} su GamesLobby! Apri il gioco, scheda Online, e inserisci il codice ${room.code}`,
    }).catch(() => {});

  const invite = async (friendId: string) => {
    try {
      await invitePuzzleFriend(room.id, friendId);
      invites.mark(friendId);
    } catch (e) {
      Alert.alert('Invito non inviato', puzzleErrorMessage(e));
    }
  };

  const start = async () => {
    setStarting(true);
    try {
      await startPuzzleRoom(room.id);
    } catch (e) {
      Alert.alert('Impossibile iniziare', puzzleErrorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  const inRoom = new Set(players.map((p) => p.user_id));
  const invitable = (friends ?? []).filter((f) => !inRoom.has(f.user_id));

  return (
    <View className="gap-4">
      <Card className="items-center gap-2 py-5">
        <AppText variant="caption" className="font-semibold uppercase tracking-wider">
          Codice stanza
        </AppText>
        <Text selectable style={{ fontSize: 36, fontWeight: '800', letterSpacing: 8, color: colors.accent }}>
          {room.code}
        </Text>
        <AppText variant="muted" className="text-center text-sm">
          {name} · {room.rounds} round, vince chi fa più punti
        </AppText>
        <Button title="Condividi codice" icon="share-social-outline" variant="secondary" onPress={share} className="mt-2 self-stretch" />
      </Card>

      <View className="gap-2">
        <AppText variant="heading">
          Giocatori ({players.length}/{PUZZLE_MAX_PLAYERS})
        </AppText>
        {players.map((p) => (
          <JoinPulse key={p.user_id} active={arrivals.has(p.user_id)}>
            <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-neutral-900">
              <Avatar
                url={p.avatar_url}
                name={p.username ?? '?'}
                size={36}
                online={p.user_id === me ? undefined : onlineUsers.has(p.user_id)}
              />
              <AppText className="flex-1 font-semibold">
                @{p.username}
                {p.user_id === me ? ' (tu)' : ''}
              </AppText>
              {p.user_id === room.host_id && (
                <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-neutral-800">
                  <AppText className="text-xs font-semibold">Host</AppText>
                </View>
              )}
            </View>
          </JoinPulse>
        ))}
      </View>

      {players.length < PUZZLE_MAX_PLAYERS && (
        <View className="gap-2">
          <AppText variant="heading">Invita amici</AppText>
          {friends === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : invitable.length === 0 ? (
            <AppText variant="muted" className="text-sm">
              {friends.length === 0 ? 'Aggiungi amici dalla scheda Amici della lobby per invitarli.' : 'Tutti i tuoi amici sono già qui.'}
            </AppText>
          ) : (
            invitable.map((f) => (
              <View key={f.user_id} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-neutral-900">
                <Avatar url={f.avatar_url} name={f.username} size={36} online={onlineUsers.has(f.user_id)} />
                <AppText className="flex-1 font-medium">@{f.username}</AppText>
                {invites.secondsLeft(f.user_id) > 0 ? (
                  <View className="flex-row items-center gap-1">
                    <Ionicons name="checkmark" size={18} color={colors.muted} />
                    <AppText variant="caption">{invites.label(f.user_id)}</AppText>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Invita ${f.username}`}
                    onPress={() => invite(f.user_id)}
                  >
                    <View style={{ minHeight: 44, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 16, backgroundColor: colors.accent }}>
                      <Text style={{ color: '#fff', fontWeight: '700' }}>{invites.label(f.user_id)}</Text>
                    </View>
                  </Pressable>
                )}
              </View>
            ))
          )}
        </View>
      )}
      {players.length < PUZZLE_MAX_PLAYERS && <ShareToChat kind="puzzle" roomId={room.id} game={room.game} isHost={isHost} />}

      <View className="gap-2 pt-2">
        {isHost ? (
          <Button
            title={players.length < 2 ? 'In attesa di altri giocatori…' : 'Inizia la sfida'}
            icon="play"
            disabled={players.length < 2}
            loading={starting}
            onPress={start}
          />
        ) : (
          <Card className="flex-row items-center justify-center gap-2">
            <ActivityIndicator color={colors.accent} />
            <AppText variant="muted">In attesa che l&apos;host avvii la sfida…</AppText>
          </Card>
        )}
        <Button title={isHost ? 'Chiudi la stanza' : 'Esci dalla stanza'} variant="danger" onPress={onLeave} />
      </View>
    </View>
  );
}
