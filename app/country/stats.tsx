import { COUNTRY_TITLE } from '@/features/country/engine';
import { useCountryStore } from '@/features/country/store';
import { PuzzleStatsScreen } from '@/features/puzzle/components';

export default function CountryStatsScreen() {
  const stats = useCountryStore((s) => s.stats);
  return <PuzzleStatsScreen title={COUNTRY_TITLE} stats={stats} icon="earth-outline" />;
}
