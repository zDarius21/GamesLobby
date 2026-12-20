import { SolitairePlay } from '@/features/solitaire/components';
import { ItalianPyramidBoard } from '@/features/solitaire/PyramidBoard';
import { ITALIAN_PYRAMID, ITALIAN_PYRAMID_MODES } from '@/features/solitaire/pyramid';
import { useItalianPyramidStore } from '@/features/solitaire/store';

export default function ItalianPyramidPlayScreen() {
  return (
    <SolitairePlay
      title="Piramide"
      store={useItalianPyramidStore}
      modes={ITALIAN_PYRAMID_MODES}
      homeHref="/italian-pyramid"
      hasMoves={ITALIAN_PYRAMID.hasMoves}
      progress={(s) => ({ label: 'Piramide', value: String(ITALIAN_PYRAMID.cardsLeft(s)) })}
    >
      {(state) => <ItalianPyramidBoard state={state} />}
    </SolitairePlay>
  );
}
