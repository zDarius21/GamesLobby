import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { todayKey } from '@/features/puzzle/stats';
import { useMarkColors } from '@/features/words/components';
import { LetterMark, MAX_WORD_GUESSES, WORDS_TITLE } from '@/features/words/engine';
import { ANSWERS } from '@/features/words/words';
import { useWordStore, wordDailyDone } from '@/features/words/store';
import { AppText, Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';

/** Esempio decorativo: le lettere di "PAROLA" con i tre colori. */
const SAMPLE: [string, LetterMark][] = [
  ['P', 'right'],
  ['A', 'absent'],
  ['R', 'present'],
  ['O', 'right'],
  ['L', 'absent'],
  ['A', 'present'],
];

export default function WordsHome() {
  const games = useWordStore((s) => s.games);
  const stats = useWordStore((s) => s.stats);
  const { colors } = useTheme();
  const c = useMarkColors();
  const daily = games.daily?.day === todayKey() ? games.daily : undefined;
  const free = games.free;

  const dailyText = !daily
    ? 'Una parola nuova ogni giorno, uguale per tutti'
    : wordDailyDone(daily)
      ? daily.status === 'won'
        ? `Fatta: indovinata in ${daily.guesses.length}/${MAX_WORD_GUESSES}. Torna domani!`
        : 'Fatta: non indovinata. Torna domani!'
      : `In corso: tentativo ${daily.guesses.length + 1} di ${MAX_WORD_GUESSES}`;
  const freeText =
    free && free.status === 'playing' && free.guesses.length > 0
      ? `In corso: tentativo ${free.guesses.length + 1} di ${MAX_WORD_GUESSES}`
      : 'Parole a caso, quante ne vuoi';

  const open = (mode: 'daily' | 'free') => router.push({ pathname: '/words-play', params: { mode } });

  return (
    <Screen scroll>
      <GameHeader title={WORDS_TITLE} subtitle={`5 lettere, 6 tentativi · ${ANSWERS.length} parole da scoprire`} />

      <View className="mb-6 flex-row justify-center gap-1.5">
        {SAMPLE.map(([l, m], i) => (
          <View key={i} style={{ width: 40, height: 40, borderRadius: 6, backgroundColor: c[m], alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 20 }}>{l}</Text>
          </View>
        ))}
      </View>

      <View className="gap-3">
        <Mode
          icon="calendar"
          title="Parola del giorno"
          text={dailyText}
          done={wordDailyDone(daily)}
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
