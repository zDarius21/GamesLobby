import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { MiniFlag } from '@/features/flags/components';
import { COUNTRIES } from '@/features/flags/countries';
import { FLAGS_TITLE, MAX_GUESSES, todayKey } from '@/features/flags/engine';
import { dailyDone, useFlagStore } from '@/features/flags/store';
import { AppText, Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';

const PREVIEW = ['it', 'jp', 'br', 'ca', 'za', 'np'];

export default function FlagsHome() {
  const games = useFlagStore((s) => s.games);
  const stats = useFlagStore((s) => s.stats);
  const { colors } = useTheme();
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
        <Mode
          icon="calendar"
          title="Bandiera del giorno"
          text={dailyText}
          done={dailyDone(daily)}
          onPress={() => open('daily')}
          color={colors.accent}
          extra={stats.daily.currentStreak > 1 ? `Serie: ${stats.daily.currentStreak} giorni` : undefined}
        />
        <Mode icon="infinite" title="Allenamento" text={freeText} onPress={() => open('free')} color={colors.accent} />
      </View>
    </Screen>
  );
}

function Mode({
  icon,
  title,
  text,
  extra,
  done,
  onPress,
  color,
}: {
  icon: 'calendar' | 'infinite';
  title: string;
  text: string;
  extra?: string;
  done?: boolean;
  onPress: () => void;
  color: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-5 py-4 active:opacity-70 dark:bg-neutral-900"
    >
      <Ionicons name={done ? 'checkmark-circle' : icon} size={30} color={done ? '#10b981' : color} />
      <View className="flex-1">
        <AppText variant="heading">{title}</AppText>
        <AppText variant="caption" className="text-sm">
          {text}
        </AppText>
        {extra && <AppText className="text-sm font-semibold text-amber-600">{extra}</AppText>}
      </View>
      <Ionicons name="chevron-forward" size={22} color={color} />
    </Pressable>
  );
}
