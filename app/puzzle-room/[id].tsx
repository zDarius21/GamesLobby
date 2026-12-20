import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { RoomChat } from '@/features/chat/RoomChat';
import { AnglesOnlineGame, CountryOnlineGame, FlagsOnlineGame, PixelOnlineGame, ReflexOnlineGame, WordsOnlineGame } from '@/features/puzzle/OnlineGame';
import { PuzzleLobby } from '@/features/puzzle/OnlineLobby';
import { leavePuzzleRoom, PUZZLE_GAME_NAMES, PUZZLE_ONLINE_TAB, puzzleErrorMessage, usePuzzleRoom } from '@/features/puzzle/online';
import { useRoomPresence } from '@/features/multiplayer/useRoomPresence';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Stanza online dei giochi del giorno (parola, bandiera, nazione, angolo, Pixel Lettere, riflessi): sala d'attesa, round e classifica. */
export default function PuzzleRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { state, error, closed, reload } = usePuzzleRoom(id);
  const { colors } = useTheme();
  // segni di vita: chi sparisce per 5 minuti viene dato per uscito, e la stanza vuota si chiude
  const playing = state?.room.status === 'lobby' || state?.room.status === 'playing';
  useRoomPresence(state?.room.id, !closed && playing);

  const onlineTab = PUZZLE_ONLINE_TAB[state?.room.game ?? 'words'];
  const back = () => (router.canGoBack() ? router.back() : router.replace(onlineTab));

  if (!user) return null;

  const status = state?.room.status;
  const mine = state?.players.find((p) => p.user_id === user.id);
  // anche tra un round e l'altro si è ancora in gioco
  const stillPlaying = status === 'playing' && !!mine && !mine.done;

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
      Alert.alert('Abbandonare la sfida?', 'Il round in corso e quelli che mancano varranno zero punti.', [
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
  } else if (state.room.game === 'pixel') {
    body = <PixelOnlineGame state={state} me={user.id} reload={reload} />;
  } else if (state.room.game === 'reflex') {
    body = <ReflexOnlineGame state={state} me={user.id} reload={reload} />;
  } else if (state.room.game === 'country') {
    body = <CountryOnlineGame state={state} me={user.id} reload={reload} />;
  } else if (state.room.game === 'angles') {
    body = <AnglesOnlineGame state={state} me={user.id} reload={reload} />;
  } else {
    body = <FlagsOnlineGame state={state} me={user.id} reload={reload} />;
  }

  // parole, Pixel Lettere e angoli occupano tutto lo schermo (tastiera in basso); sala d'attesa, bandiere e nazioni scorrono
  const scroll = !state || state.room.status === 'lobby' || state.room.game === 'flags' || state.room.game === 'country';

  let caption = '';
  if (state?.room.status === 'lobby') caption = 'Sala d’attesa';
  else if (state && mine && !mine.done) {
    caption = `Round ${mine.round} di ${state.room.rounds} · ${mine.score} ${mine.score === 1 ? 'punto' : 'punti'}`;
  } else if (state) caption = `Sfida online · codice ${state.room.code}`;

  return (
    <Screen scroll={scroll} edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton icon="chevron-back" label="Indietro" onPress={leave} className="-ml-3" />
        <View className="flex-1 items-center">
          <AppText variant="heading">{state ? PUZZLE_GAME_NAMES[state.room.game] : 'Stanza'}</AppText>
          <AppText variant="caption">{caption}</AppText>
        </View>
        {state ? <RoomChat kind="puzzle" roomId={state.room.id} userId={user.id} /> : <View className="w-12" />}
      </View>
      {body}
    </Screen>
  );
}
