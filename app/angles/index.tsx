import { router } from 'expo-router';
import { View } from 'react-native';
import { AngleFigure } from '@/features/angles/components';
import { ANGLE_TITLE, MAX_ANGLE_GUESSES, TOLERANCE } from '@/features/angles/engine';
import { useAngleStore } from '@/features/angles/store';
import { modeTexts, PuzzleModeCard } from '@/features/puzzle/components';
import { Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';

export default function AnglesHome() {
  const games = useAngleStore((s) => s.games);
  const stats = useAngleStore((s) => s.stats);
  const t = modeTexts(games, MAX_ANGLE_GUESSES, {
    daily: 'Un angolo nuovo ogni giorno, uguale per tutti',
    free: 'Angoli a caso, quanti ne vuoi',
  });
  const open = (mode: 'daily' | 'free') => router.push({ pathname: '/angles-play', params: { mode } });

  return (
    <Screen scroll>
      <GameHeader
        title={ANGLE_TITLE}
        subtitle={`Quanti gradi esattamente? ${MAX_ANGLE_GUESSES} tentativi${TOLERANCE ? `, margine ±${TOLERANCE}°` : ''}`}
      />
      <View className="mb-6 items-center">
        <AngleFigure angle={72} rotation={18} guesses={[]} size={150} showValue />
      </View>
      <View className="gap-3">
        <PuzzleModeCard
          icon="calendar"
          title="Angolo del giorno"
          text={t.dailyText}
          done={t.dailyDone}
          onPress={() => open('daily')}
          extra={stats.daily.currentStreak > 1 ? `Serie: ${stats.daily.currentStreak} giorni` : undefined}
        />
        <PuzzleModeCard icon="infinite" title="Allenamento" text={t.freeText} onPress={() => open('free')} />
      </View>
    </Screen>
  );
}
