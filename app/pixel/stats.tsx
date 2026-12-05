import { PuzzleStatsScreen } from '@/features/puzzle/components';
import { PIXEL_TITLE } from '@/features/pixel/engine';
import { usePixelStore } from '@/features/pixel/store';

export default function PixelStatsScreen() {
  const stats = usePixelStore((s) => s.stats);
  return <PuzzleStatsScreen title={PIXEL_TITLE} stats={stats} icon="grid-outline" barClass="bg-blue-600" />;
}
