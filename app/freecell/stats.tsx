import { SolitaireStats } from '@/features/solitaire/components';
import { FREECELL_MODE_IDS, FREECELL_MODES, FREECELL_TITLE } from '@/features/solitaire/freecell';
import { useFreecellStore } from '@/features/solitaire/store';

export default function FreecellStatsScreen() {
  return <SolitaireStats title={FREECELL_TITLE} store={useFreecellStore} modes={FREECELL_MODES} modeIds={FREECELL_MODE_IDS} />;
}
