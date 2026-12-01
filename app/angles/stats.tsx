import { ANGLE_TITLE } from '@/features/angles/engine';
import { useAngleStore } from '@/features/angles/store';
import { PuzzleStatsScreen } from '@/features/puzzle/components';

export default function AnglesStatsScreen() {
  const stats = useAngleStore((s) => s.stats);
  return <PuzzleStatsScreen title={ANGLE_TITLE} stats={stats} icon="compass-outline" />;
}
