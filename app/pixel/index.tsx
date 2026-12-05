import { router } from 'expo-router';
import { View } from 'react-native';
import { MarkedGlyph, PixelLegend } from '@/features/pixel/components';
import { MAX_PIXEL_GUESSES, parsePixelMarks, PIXEL_TAGLINE, PIXEL_TITLE, pixelMarks } from '@/features/pixel/engine';
import { pixelDailyDone, usePixelStore } from '@/features/pixel/store';
import { PuzzleModeCard } from '@/features/puzzle/components';
import { todayKey } from '@/features/puzzle/stats';
import { ANSWERS } from '@/features/words/words';
import { Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';

/** Esempio decorativo: "PIXEL" provata al terzo tentativo contro "PIANO". */
const SAMPLE_WORD = 'pixel';
const SAMPLE = parsePixelMarks(pixelMarks(SAMPLE_WORD, 'piano', 3));

export default function PixelHome() {
  const games = usePixelStore((s) => s.games);
  const stats = usePixelStore((s) => s.stats);
  const daily = games.daily?.day === todayKey() ? games.daily : undefined;
  const free = games.free;

  const dailyText = !daily
    ? 'Una parola nuova ogni giorno, uguale per tutti'
    : pixelDailyDone(daily)
      ? daily.status === 'won'
        ? `Fatta: indovinata in ${daily.guesses.length}/${MAX_PIXEL_GUESSES}. Torna domani!`
        : 'Fatta: non indovinata. Torna domani!'
      : `In corso: tentativo ${daily.guesses.length + 1} di ${MAX_PIXEL_GUESSES}`;
  const freeText =
    free && free.status === 'playing' && free.guesses.length > 0
      ? `In corso: tentativo ${free.guesses.length + 1} di ${MAX_PIXEL_GUESSES}`
      : 'Parole a caso, quante ne vuoi';

  const open = (mode: 'daily' | 'free') => router.push({ pathname: '/pixel-play', params: { mode } });

  return (
    <Screen scroll>
      <GameHeader title={PIXEL_TITLE} subtitle={`${PIXEL_TAGLINE} · ${ANSWERS.length} parole da scoprire`} />

      <View className="mb-3 flex-row justify-center gap-2" accessibilityLabel="Esempio: la parola PIXEL al terzo tentativo">
        {SAMPLE_WORD.split('').map((l, i) => (
          <MarkedGlyph key={i} letter={l} mark={SAMPLE[i]} size={44} />
        ))}
      </View>
      <View className="mb-6">
        <PixelLegend />
      </View>

      <View className="gap-3">
        <PuzzleModeCard
          icon="calendar"
          title="Parola del giorno"
          text={dailyText}
          done={pixelDailyDone(daily)}
          onPress={() => open('daily')}
          extra={stats.daily.currentStreak > 1 ? `Serie: ${stats.daily.currentStreak} giorni` : undefined}
        />
        <PuzzleModeCard icon="infinite" title="Allenamento" text={freeText} onPress={() => open('free')} />
      </View>
    </Screen>
  );
}
