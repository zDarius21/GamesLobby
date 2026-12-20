import { DeckPicker } from '@/features/cards/components/DeckPicker';
import { SolitaireHome } from '@/features/solitaire/components';
import { ITALIAN_PYRAMID_MODE_IDS, ITALIAN_PYRAMID_MODES, ITALIAN_PYRAMID_TITLE } from '@/features/solitaire/pyramid';
import { useItalianPyramidStore } from '@/features/solitaire/store';
import { AppText } from '@/ui/components';

export default function ItalianPyramidHome() {
  return (
    <SolitaireHome
      title={ITALIAN_PYRAMID_TITLE}
      subtitle="Togli le coppie che fanno 10 con le 40 carte italiane"
      store={useItalianPyramidStore}
      modes={ITALIAN_PYRAMID_MODES}
      modeIds={ITALIAN_PYRAMID_MODE_IDS}
      playHref="/italian-pyramid-play"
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
