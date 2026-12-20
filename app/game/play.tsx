import { Redirect, router } from 'expo-router';
import { useEffect } from 'react';
import { useBadgeCheck } from '@/features/badges/useBadgeCheck';
import { Alert, View } from 'react-native';
import { Board } from '@/features/game/components/Board';
import { NumberPad } from '@/features/game/components/NumberPad';
import { PauseOverlay, WinModal } from '@/features/game/components/Overlays';
import { Toolbar } from '@/features/game/components/Toolbar';
import { DIFFICULTY_LABELS } from '@/features/game/engine/types';
import { useGameTimer } from '@/features/game/hooks/useGameTimer';
import { sudokuMoved, useGameStore } from '@/features/game/store/gameStore';
import { useLeaveGame } from '@/features/inProgress/inProgress';
import { formatTime } from '@/lib/format';
import { AppText, IconButton, Screen } from '@/ui/components';

export default function PlayScreen() {
  const session = useGameStore((s) => s.session);
  const paused = useGameStore((s) => s.paused);
  const setPaused = useGameStore((s) => s.setPaused);
  const newGame = useGameStore((s) => s.newGame);
  // uscendo la partita si chiude: persa se avevi già fatto una mossa (allora indietro chiede conferma)
  const started = session?.status === 'in_progress' && sudokuMoved(session);
  const allowExit = useLeaveGame(started, () => useGameStore.getState().leaveGame());
  useGameTimer();
  const checkBadges = useBadgeCheck();
  const isWon = session?.status === 'won';
  useEffect(() => {
    if (isWon) setTimeout(checkBadges, 1500);
  }, [isWon, checkBadges]);

  if (!session) return <Redirect href="/sudoku" />;

  const won = session.status === 'won';
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/sudoku'));

  // uscendo la partita si chiude da sola (vedi useLeaveGame): persa solo se avevi già fatto una mossa
  const confirmLeave = () => {
    if (!started) return goBack();
    Alert.alert('Abbandonare la partita?', 'Conterà come persa.', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Abbandona',
        style: 'destructive',
        onPress: () => {
          allowExit();
          goBack();
        },
      },
    ]);
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      {/* Intestazione */}
      <View className="h-14 flex-row items-center justify-between">
        <IconButton icon="chevron-back" label="Indietro" onPress={goBack} className="-ml-3" />
        <View className="items-center">
          <AppText variant="heading">{DIFFICULTY_LABELS[session.difficulty]}</AppText>
          <AppText variant="caption">Errori: {session.board.mistakes}</AppText>
        </View>
        <View className="-mr-3 flex-row items-center">
          <AppText className="min-w-14 text-right font-medium tabular-nums">
            {formatTime(session.elapsedMs)}
          </AppText>
          <IconButton
            icon={paused ? 'play' : 'pause'}
            label={paused ? 'Riprendi' : 'Pausa'}
            onPress={() => setPaused(!paused)}
            disabled={won}
          />
        </View>
      </View>

      <View className="flex-1 justify-center">
        <View>
          <Board />
          {paused && !won && <PauseOverlay onResume={() => setPaused(false)} onCancel={confirmLeave} cancelLabel={started ? 'Abbandona' : 'Esci'} />}
        </View>
      </View>

      <View className="gap-2 pb-2">
        <Toolbar />
        <NumberPad />
      </View>

      {won && (
        <WinModal
          session={session}
          onNewGame={() => newGame(session.difficulty)}
          onHome={() => router.replace('/sudoku')}
        />
      )}
    </Screen>
  );
}
