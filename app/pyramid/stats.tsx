import { SolitaireStats } from '@/features/solitaire/components';
import { PYRAMID_MODE_IDS, PYRAMID_MODES, PYRAMID_TITLE } from '@/features/solitaire/pyramid';
import { usePyramidStore } from '@/features/solitaire/store';

export default function PyramidStatsScreen() {
  return <SolitaireStats title={PYRAMID_TITLE} store={usePyramidStore} modes={PYRAMID_MODES} modeIds={PYRAMID_MODE_IDS} />;
}
