import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { RoomChat } from '@/features/chat/RoomChat';
import { DIFFICULTY_LABELS } from '@/features/game/engine/types';
import { leaveRoom, mpErrorMessage } from '@/features/multiplayer/api';
import { Lobby } from '@/features/multiplayer/components/Lobby';
import { RoomGame } from '@/features/multiplayer/components/RoomGame';
import { MODE_LABELS } from '@/features/multiplayer/types';
import { useRoom } from '@/features/multiplayer/useRoom';
import { useRoomPresence } from '@/features/multiplayer/useRoomPresence';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { state, error, closed, reload } = useRoom(id);
  const { colors } = useTheme();
  // segni di vita: il server chiude le stanze in cui nessuno c'è più da 5 minuti
  useRoomPresence(state?.room.id, !closed && (state?.room.status === 'lobby' || state?.room.status === 'playing'));

  /** Torna indietro (di solito alla scheda Online); se la stanza è stata aperta da un link, va alla scheda Online. */
  const goOnline = () => {
    if (router.canGoBack()) router.back();
    else router.navigate('/sudoku/online');
  };
  const back = goOnline;

  const leave = () => {
    if (!state) return back();
    const isHost = state.room.host_id === user?.id;
    Alert.alert(isHost ? 'Chiudere la stanza?' : 'Uscire dalla stanza?', isHost ? 'Gli altri giocatori verranno rimandati indietro.' : undefined, [
      { text: 'Annulla', style: 'cancel' },
      {
        text: isHost ? 'Chiudi' : 'Esci',
        style: 'destructive',
        onPress: async () => {
          try {
            await leaveRoom(state.room.id);
          } catch (e) {
            Alert.alert('Errore', mpErrorMessage(e));
          }
          goOnline();
        },
      },
    ]);
  };

  if (!user) return null;

  let body;
  if (closed) {
    body = (
      <View className="flex-1 items-center justify-center gap-4">
        <AppText variant="heading">La stanza è stata chiusa</AppText>
        <Button title="Torna all'Online" onPress={goOnline} className="self-stretch" />
      </View>
    );
  } else if (error && !state) {
    body = (
      <View className="flex-1 items-center justify-center gap-4">
        <AppText variant="muted" className="text-center">
          {error}
        </AppText>
        <Button title="Riprova" onPress={reload} className="self-stretch" />
      </View>
    );
  } else if (!state) {
    body = <ActivityIndicator className="mt-16" color={colors.accent} />;
  } else if (state.room.status === 'lobby') {
    body = <Lobby state={state} me={user.id} onLeave={leave} />;
  } else {
    body = <RoomGame state={state} me={user.id} onExit={goOnline} />;
  }

  const inLobby = state?.room.status === 'lobby';

  return (
    <Screen scroll={inLobby} edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton icon="chevron-back" label="Indietro" onPress={inLobby ? leave : back} className="-ml-3" />
        <View className="flex-1 items-center">
          <AppText variant="heading">{state ? MODE_LABELS[state.room.mode] : 'Stanza'}</AppText>
          {state && <AppText variant="caption">{DIFFICULTY_LABELS[state.room.difficulty]}</AppText>}
        </View>
        {state && user ? <RoomChat kind="sudoku" roomId={state.room.id} userId={user.id} /> : <View className="w-12" />}
      </View>
      {body}
    </Screen>
  );
}
