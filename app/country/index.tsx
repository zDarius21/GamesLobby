import { router } from 'expo-router';
import { View } from 'react-native';
import { Silhouette } from '@/features/country/components';
import { COUNTRY_TITLE, MAX_GUESSES, TARGETS } from '@/features/country/engine';
import { useCountryStore } from '@/features/country/store';
import { modeTexts, PuzzleModeCard } from '@/features/puzzle/components';
import { Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';

const PREVIEW = ['it', 'jp', 'cl', 'is', 'gr'];

export default function CountryHome() {
  const games = useCountryStore((s) => s.games);
  const stats = useCountryStore((s) => s.stats);
  const t = modeTexts(games, MAX_GUESSES, {
    daily: 'Una sagoma nuova ogni giorno, uguale per tutti',
    free: 'Stati a caso, quanti ne vuoi',
  });
  const open = (mode: 'daily' | 'free') => router.push({ pathname: '/country-play', params: { mode } });

  return (
    <Screen scroll>
      <GameHeader title={COUNTRY_TITLE} subtitle={`Riconosci lo stato dalla sagoma · ${MAX_GUESSES} tentativi · ${TARGETS.length} stati`} />

      <View className="mb-6 flex-row justify-center gap-3">
        {PREVIEW.map((c) => (
          <Silhouette key={c} code={c} width={54} height={54} />
        ))}
      </View>

      <View className="gap-3">
        <PuzzleModeCard
          icon="calendar"
          title="Nazione del giorno"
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
