import { DeckPicker } from '@/features/cards/components/DeckPicker';
import { SolitaireHome } from '@/features/solitaire/components';
import { ITALIAN_MODE_IDS, ITALIAN_MODES, ITALIAN_TITLE } from '@/features/solitaire/italian';
import { useItalianStore } from '@/features/solitaire/store';
import { AppText } from '@/ui/components';

export default function ItalianSolitaireHome() {
  return (
    <SolitaireHome
      title={ITALIAN_TITLE}
      subtitle="Il solitario classico con le 40 carte italiane"
      store={useItalianStore}
      modes={ITALIAN_MODES}
      modeIds={ITALIAN_MODE_IDS}
      playHref="/italian-solitaire-play"
      extra={
        <>
          <AppText variant="heading" className="mb-2 mt-8">
            Mazzo
          </AppText>
          <DeckPicker />
        </>
      }
    />
  );
}
