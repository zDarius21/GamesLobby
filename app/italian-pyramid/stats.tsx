import { SolitaireStats } from '@/features/solitaire/components';
import { ITALIAN_PYRAMID_MODE_IDS, ITALIAN_PYRAMID_MODES, ITALIAN_PYRAMID_TITLE } from '@/features/solitaire/pyramid';
import { useItalianPyramidStore } from '@/features/solitaire/store';

export default function ItalianPyramidStatsScreen() {
  return (
    <SolitaireStats
      title={ITALIAN_PYRAMID_TITLE}
      store={useItalianPyramidStore}
      modes={ITALIAN_PYRAMID_MODES}
      modeIds={ITALIAN_PYRAMID_MODE_IDS}
    />
  );
}
