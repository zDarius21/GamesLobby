import { SolitairePlay } from '@/features/solitaire/components';
import { PyramidBoard } from '@/features/solitaire/PyramidBoard';
import { cardsLeft, hasMoves, PYRAMID_MODES } from '@/features/solitaire/pyramid';
import { usePyramidStore } from '@/features/solitaire/store';

export default function PyramidPlayScreen() {
  return (
    <SolitairePlay
      title="Piramide"
      store={usePyramidStore}
      modes={PYRAMID_MODES}
      homeHref="/pyramid"
      hasMoves={hasMoves}
      progress={(s) => ({ label: 'Piramide', value: String(cardsLeft(s)) })}
    >
      {(state) => <PyramidBoard state={state} />}
    </SolitairePlay>
  );
}
