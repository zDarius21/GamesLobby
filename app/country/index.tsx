import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { View } from 'react-native';
import { COUNTRY_TITLE, MAX_GUESSES, TARGETS } from '@/features/country/engine';
import { useCountryStore } from '@/features/country/store';
import { modeTexts, PuzzleModeCard } from '@/features/puzzle/components';
import { Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';

export default function CountryHome() {
  const games = useCountryStore((s) => s.games);
  const stats = useCountryStore((s) => s.stats);
  const t = modeTexts(games, MAX_GUESSES, {
    daily: 'Uno stato nuovo ogni giorno, uguale per tutti',
    free: 'Stati a caso, quanti ne vuoi',
  });
  const open = (mode: 'daily' | 'free') => router.push({ pathname: '/country-play', params: { mode } });

  return (
    <Screen scroll>
      <GameHeader title={COUNTRY_TITLE} subtitle={`Indovina la nazione nascosta con il mappamondo · ${MAX_GUESSES} tentativi · ${TARGETS.length} stati`} />

      <View className="mb-6 items-center">
        <MaterialCommunityIcons name="earth" size={96} color="#0284c7" />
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
