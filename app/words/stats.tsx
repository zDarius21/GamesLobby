import { PuzzleStatsScreen } from '@/features/puzzle/components';
import { WORDS_TITLE } from '@/features/words/engine';
import { useWordStore } from '@/features/words/store';

export default function WordsStatsScreen() {
  const stats = useWordStore((s) => s.stats);
  return <PuzzleStatsScreen title={WORDS_TITLE} stats={stats} icon="text-outline" barClass="bg-emerald-600" />;
}
