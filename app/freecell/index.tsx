import { SolitaireHome } from '@/features/solitaire/components';
import { FREECELL_MODE_IDS, FREECELL_MODES, FREECELL_TITLE } from '@/features/solitaire/freecell';
import { useFreecellStore } from '@/features/solitaire/store';

export default function FreecellHome() {
  return (
    <SolitaireHome
      title={FREECELL_TITLE}
      subtitle="Tutte le carte scoperte: portale alle basi dall'Asso al Re"
      store={useFreecellStore}
      modes={FREECELL_MODES}
      modeIds={FREECELL_MODE_IDS}
      playHref="/freecell-play"
    />
  );
}
