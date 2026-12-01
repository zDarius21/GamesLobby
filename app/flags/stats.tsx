import { FLAGS_TITLE } from '@/features/flags/engine';
import { useFlagStore } from '@/features/flags/store';
import { PuzzleStatsScreen } from '@/features/puzzle/components';

export default function FlagsStatsScreen() {
  const stats = useFlagStore((s) => s.stats);
  return <PuzzleStatsScreen title={FLAGS_TITLE} stats={stats} icon="flag-outline" />;
}
