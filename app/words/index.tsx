import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { todayKey } from '@/features/puzzle/stats';
import { useMarkColors } from '@/features/words/components';
import { LetterMark, MAX_WORD_GUESSES, WORDS_TITLE } from '@/features/words/engine';
import { ANSWERS } from '@/features/words/words';
import { useWordStore, wordDailyDone } from '@/features/words/store';
import { PuzzleModeCard } from '@/features/puzzle/components';
import { Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';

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
        <PuzzleModeCard
          icon="calendar"
          title="Parola del giorno"
          text={dailyText}
          done={wordDailyDone(daily)}
          onPress={() => open('daily')}
          extra={stats.daily.currentStreak > 1 ? `Serie: ${stats.daily.currentStreak} giorni` : undefined}
        />
        <PuzzleModeCard icon="infinite" title="Allenamento" text={freeText} onPress={() => open('free')} />
      </View>
    </Screen>
  );
}

