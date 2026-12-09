import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, View } from 'react-native';
import { DIFFICULTY_LABELS } from '@/features/game/engine/types';
import type { FriendshipListItem } from '@/lib/database.types';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import { useInviteCooldown } from '@/features/invites/useInviteCooldown';
import { ShareToChat } from '@/features/messages/invites/ShareToChat';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card } from '@/ui/components';
import { JoinPulse } from '@/ui/JoinPulse';
import { useTheme } from '@/ui/theme';
import { inviteToRoom, listFriendships, mpErrorMessage, startRoom } from '../api';
import { MAX_PLAYERS, MODE_LABELS, RoomState } from '../types';
import { useNewArrivals } from '../useNewArrivals';

export function Lobby({ state, me, onLeave }: { state: RoomState; me: string; onLeave: () => void }) {
  const { room, players } = state;
  const isHost = room.host_id === me;
  const { colors } = useTheme();
  const onlineUsers = useOnlineUsers();
  // chi entra: vibrazione e animazione della sua riga
  const arrivals = useNewArrivals(players.map((p) => p.user_id), me);
  const [friends, setFriends] = useState<FriendshipListItem[] | null>(null);
  const invites = useInviteCooldown();
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    listFriendships()
      .then((f) => setFriends(f.filter((x) => x.status === 'accepted')))
      .catch(() => setFriends([]));
  }, []);

  const share = () =>
    Share.share({
      message: `Gioca a Sudoku con me su GamesLobby! ${MODE_LABELS[room.mode]} · ${DIFFICULTY_LABELS[room.difficulty]}\nCodice stanza: ${room.code}\ngameslobby://join/${room.code}`,
    });

  const invite = async (friendId: string) => {
    try {
      await inviteToRoom(room.id, friendId);
      invites.mark(friendId);
    } catch (e) {
      Alert.alert('Invito non inviato', mpErrorMessage(e));
    }
  };

  const start = async () => {
    setStarting(true);
    try {
      await startRoom(room.id);
    } catch (e) {
      Alert.alert('Impossibile iniziare', mpErrorMessage(e));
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
        <AppText selectable className="text-4xl font-bold tracking-[8px] text-indigo-600 dark:text-sky-300">
          {room.code}
        </AppText>
        <AppText variant="muted" className="text-sm">
          {MODE_LABELS[room.mode]} · {DIFFICULTY_LABELS[room.difficulty]}
        </AppText>
        <Button title="Condividi codice" icon="share-social-outline" variant="secondary" onPress={share} className="mt-2 self-stretch" />
      </Card>

      <View className="gap-2">
        <AppText variant="heading">
          Giocatori ({players.length}/{MAX_PLAYERS})
        </AppText>
        {players.map((p) => (
          <JoinPulse key={p.user_id} active={arrivals.has(p.user_id)}>
            <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-neutral-900">
              <View className="rounded-full p-0.5" style={{ backgroundColor: p.color }}>
                <Avatar
                  url={p.avatar_url}
                  name={p.username}
                  size={36}
                  online={p.user_id === me ? undefined : onlineUsers.has(p.user_id)}
                />
              </View>
              <AppText className="flex-1 font-semibold">
                @{p.username}
                {p.user_id === me ? ' (tu)' : ''}
              </AppText>
              {p.user_id === room.host_id && (
                <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-neutral-800">
                  <AppText className="text-xs font-semibold text-indigo-700 dark:text-sky-200">Host</AppText>
                </View>
              )}
            </View>
          </JoinPulse>
        ))}
      </View>

      {players.length < MAX_PLAYERS && (
        <View className="gap-2">
          <AppText variant="heading">Invita amici</AppText>
          {friends === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : invitable.length === 0 ? (
            <AppText variant="muted" className="text-sm">
              {friends.length === 0 ? 'Aggiungi amici dalla scheda Online per invitarli.' : 'Tutti i tuoi amici sono già qui.'}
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
                    onPress={() => invite(f.user_id)}
                    className="min-h-11 justify-center rounded-xl bg-indigo-600 px-4 active:opacity-70 dark:bg-blue-600"
                  >
                    <AppText className="font-semibold text-white">{invites.label(f.user_id)}</AppText>
                  </Pressable>
                )}
              </View>
            ))
          )}
        </View>
      )}
      {players.length < MAX_PLAYERS && <ShareToChat kind="sudoku" roomId={room.id} game="sudoku" isHost={isHost} />}

      <View className="gap-2 pt-2">
        {isHost ? (
          <Button
            title={players.length < 2 ? 'In attesa di altri giocatori…' : 'Inizia la partita'}
            icon="play"
            disabled={players.length < 2}
            loading={starting}
            onPress={start}
          />
        ) : (
          <Card className="flex-row items-center justify-center gap-2">
            <ActivityIndicator color={colors.accent} />
            <AppText variant="muted">In attesa che l’host avvii la partita…</AppText>
          </Card>
        )}
        <Button title={isHost ? 'Chiudi la stanza' : 'Esci dalla stanza'} variant="danger" onPress={onLeave} />
      </View>
    </View>
  );
}
