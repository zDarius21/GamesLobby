import { SolitaireHome } from '@/features/solitaire/components';
import { PYRAMID_MODE_IDS, PYRAMID_MODES, PYRAMID_TITLE } from '@/features/solitaire/pyramid';
import { usePyramidStore } from '@/features/solitaire/store';

export default function PyramidHome() {
  return (
    <SolitaireHome
      title={PYRAMID_TITLE}
      subtitle="Togli le coppie che fanno 13 e svuota la piramide"
      store={usePyramidStore}
      modes={PYRAMID_MODES}
      modeIds={PYRAMID_MODE_IDS}
      playHref="/pyramid-play"
    />
  );
}
