import { SolitaireStats } from '@/features/solitaire/components';
import { ITALIAN_MODE_IDS, ITALIAN_MODES, ITALIAN_TITLE } from '@/features/solitaire/italian';
import { useItalianStore } from '@/features/solitaire/store';

export default function ItalianSolitaireStatsScreen() {
  return <SolitaireStats title={ITALIAN_TITLE} store={useItalianStore} modes={ITALIAN_MODES} modeIds={ITALIAN_MODE_IDS} />;
}
