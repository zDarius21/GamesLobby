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
  const suspend = useGameStore((s) => s.suspend);
  const newGame = useGameStore((s) => s.newGame);
  // uscendo la partita si chiude: persa se avevi già fatto una mossa (allora indietro chiede conferma),
  // tranne se l'hai messa in pausa col tasto pausa: allora resta da riprendere dalla pagina del Sudoku
  const started = session?.status === 'in_progress' && sudokuMoved(session) && !session.suspended;
  const confirmExit = useLeaveGame(started, () => useGameStore.getState().leaveGame());
  useGameTimer();
  const checkBadges = useBadgeCheck();
  const isWon = session?.status === 'won';
  useEffect(() => {
    if (isWon) setTimeout(checkBadges, 1500);
  }, [isWon, checkBadges]);

  if (!session) return <Redirect href="/sudoku" />;

  const won = session.status === 'won';
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/sudoku'));

  const moved = sudokuMoved(session);
  // Abbandona (anche dalla pausa): persa se avevi già fatto una mossa, altrimenti non conta
  const confirmAbandon = () => {
    const abandon = () => {
      useGameStore.getState().abandonGame();
      goBack();
    };
    if (!moved) return abandon();
    Alert.alert('Abbandonare la partita?', 'Conterà come persa.', [
      { text: 'No', style: 'cancel' },
      { text: 'Abbandona', style: 'destructive', onPress: abandon },
    ]);
  };
  // Esci e riprendi dopo: la partita resta in pausa e si ritrova nella pagina del Sudoku
  const exitPaused = () => {
    suspend();
    goBack();
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      {/* Intestazione */}
      <View className="h-14 flex-row items-center justify-between">
        <IconButton icon="chevron-back" label="Indietro" onPress={() => confirmExit(goBack)} className="-ml-3" />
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
            onPress={() => (paused ? setPaused(false) : suspend())}
            disabled={won}
          />
        </View>
      </View>

      <View className="flex-1 justify-center">
        <View>
          <Board />
          {paused && !won && (
            <PauseOverlay
              onResume={() => setPaused(false)}
              onExit={exitPaused}
              onAbandon={confirmAbandon}
              abandonLabel={moved ? 'Abbandona' : 'Annulla partita'}
            />
          )}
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
