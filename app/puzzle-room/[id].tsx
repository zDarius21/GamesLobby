import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { FlagsOnlineGame, WordsOnlineGame } from '@/features/puzzle/OnlineGame';
import { PuzzleLobby } from '@/features/puzzle/OnlineLobby';
import { leavePuzzleRoom, PUZZLE_GAME_NAMES, puzzleErrorMessage, usePuzzleRoom } from '@/features/puzzle/online';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Stanza online di "Indovina la parola" o "Indovina la bandiera": sala d'attesa, partita e classifica. */
export default function PuzzleRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { state, error, closed, reload } = usePuzzleRoom(id);
  const { colors } = useTheme();

  const onlineTab = state?.room.game === 'flags' ? '/flags/online' : '/words/online';
  const back = () => (router.canGoBack() ? router.back() : router.replace(onlineTab));

  if (!user) return null;

  const status = state?.room.status;
  const mine = state?.players.find((p) => p.user_id === user.id);
  const stillPlaying = status === 'playing' && mine?.status === 'playing';

  const leave = () => {
    if (!state) return back();
    if (status === 'lobby') {
      const isHost = state.room.host_id === user.id;
      Alert.alert(isHost ? 'Chiudere la stanza?' : 'Uscire dalla stanza?', isHost ? 'Gli altri giocatori verranno rimandati indietro.' : undefined, [
        { text: 'Annulla', style: 'cancel' },
        {
          text: isHost ? 'Chiudi' : 'Esci',
          style: 'destructive',
          onPress: () => leavePuzzleRoom(state.room.id).catch((e) => Alert.alert('Errore', puzzleErrorMessage(e))).finally(back),
        },
      ]);
      return;
    }
    if (stillPlaying) {
      Alert.alert('Abbandonare la sfida?', 'Conterà come non indovinata.', [
        { text: 'Continua', style: 'cancel' },
        {
          text: 'Abbandona',
          style: 'destructive',
          onPress: () => leavePuzzleRoom(state.room.id).catch(() => {}).finally(back),
        },
      ]);
      return;
    }
    back();
  };

  let body;
  if (closed) {
    body = (
      <View className="flex-1 items-center justify-center gap-4">
        <AppText variant="heading">La stanza è stata chiusa</AppText>
        <Button title="Torna all'Online" onPress={back} className="self-stretch" />
      </View>
    );
  } else if (error && !state) {
    body = (
      <View className="flex-1 items-center justify-center gap-4">
        <AppText variant="muted" className="text-center">
          {error}
        </AppText>
        <Button title="Riprova" onPress={reload} className="self-stretch" />
        <Button title="Indietro" variant="secondary" onPress={back} className="self-stretch" />
      </View>
    );
  } else if (!state) {
    body = <ActivityIndicator className="mt-16" color={colors.accent} />;
  } else if (state.room.status === 'lobby') {
    body = <PuzzleLobby state={state} me={user.id} onLeave={leave} />;
  } else if (state.room.game === 'words') {
    body = <WordsOnlineGame state={state} me={user.id} reload={reload} />;
  } else {
    body = <FlagsOnlineGame state={state} me={user.id} reload={reload} />;
  }

  // le parole occupano tutto lo schermo (tastiera in basso); sala d'attesa e bandiere scorrono
  const scroll = !state || state.room.status === 'lobby' || state.room.game === 'flags';

  return (
    <Screen scroll={scroll} edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton icon="chevron-back" label="Indietro" onPress={leave} className="-ml-3" />
        <View className="flex-1 items-center">
          <AppText variant="heading">{state ? PUZZLE_GAME_NAMES[state.room.game] : 'Stanza'}</AppText>
          <AppText variant="caption">
            {state?.room.status === 'lobby' ? 'Sala d’attesa' : state ? `Sfida online · codice ${state.room.code}` : ''}
          </AppText>
        </View>
        <View className="w-12" />
      </View>
      {body}
    </Screen>
  );
}
