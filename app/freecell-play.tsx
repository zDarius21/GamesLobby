import { SolitairePlay } from '@/features/solitaire/components';
import { FreecellBoard } from '@/features/solitaire/FreecellBoard';
import { cardsOnFoundations, FREECELL_MODES, FREECELL_TITLE, hasMoves } from '@/features/solitaire/freecell';
import { useFreecellStore } from '@/features/solitaire/store';

export default function FreecellPlayScreen() {
  return (
    <SolitairePlay
      title={FREECELL_TITLE}
      store={useFreecellStore}
      modes={FREECELL_MODES}
      homeHref="/freecell"
      hasMoves={hasMoves}
      progress={(s) => ({ label: 'Basi', value: `${cardsOnFoundations(s)}/52` })}
    >
      {(state) => <FreecellBoard state={state} />}
    </SolitairePlay>
  );
}
