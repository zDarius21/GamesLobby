import { router } from 'expo-router';
import { View } from 'react-native';
import { MiniFlag } from '@/features/flags/components';
import { COUNTRIES } from '@/features/flags/countries';
import { FLAGS_TITLE, MAX_GUESSES, todayKey } from '@/features/flags/engine';
import { dailyDone, useFlagStore } from '@/features/flags/store';
import { PuzzleModeCard } from '@/features/puzzle/components';
import { Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';

const PREVIEW = ['it', 'jp', 'br', 'ca', 'za', 'np'];

export default function FlagsHome() {
  const games = useFlagStore((s) => s.games);
  const stats = useFlagStore((s) => s.stats);
  const daily = games.daily?.day === todayKey() ? games.daily : undefined;
  const free = games.free;

  const dailyText = !daily
    ? 'Una bandiera nuova ogni giorno, uguale per tutti'
    : dailyDone(daily)
      ? daily.status === 'won'
        ? `Fatta: indovinata in ${daily.guesses.length}/${MAX_GUESSES}. Torna domani!`
        : 'Fatta: non indovinata. Torna domani!'
      : `In corso: tentativo ${daily.guesses.length + 1} di ${MAX_GUESSES}`;
  const freeText =
    free && free.status === 'playing' && free.guesses.length > 0
      ? `In corso: tentativo ${free.guesses.length + 1} di ${MAX_GUESSES}`
      : 'Bandiere a caso, quante ne vuoi';

  const open = (mode: 'daily' | 'free') => router.push({ pathname: '/flags-play', params: { mode } });

  return (
    <Screen scroll>
      <GameHeader title={FLAGS_TITLE} subtitle={`Indovina lo stato dalla bandiera nascosta · ${COUNTRIES.length} stati`} />

      <View className="mb-6 flex-row justify-center gap-2">
        {PREVIEW.map((c) => (
          <MiniFlag key={c} code={c} width={44} height={30} />
        ))}
      </View>

      <View className="gap-3">
        <PuzzleModeCard
          icon="calendar"
          title="Bandiera del giorno"
          text={dailyText}
          done={dailyDone(daily)}
          onPress={() => open('daily')}
          extra={stats.daily.currentStreak > 1 ? `Serie: ${stats.daily.currentStreak} giorni` : undefined}
        />
        <PuzzleModeCard icon="infinite" title="Allenamento" text={freeText} onPress={() => open('free')} />
      </View>
    </Screen>
  );
}

