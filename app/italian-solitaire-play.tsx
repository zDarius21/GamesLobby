import { SolitairePlay } from '@/features/solitaire/components';
import { ItalianBoard } from '@/features/solitaire/ItalianBoard';
import { cardsOnFoundations, hasMoves, ITALIAN_MODES } from '@/features/solitaire/italian';
import { useItalianStore } from '@/features/solitaire/store';

export default function ItalianSolitairePlayScreen() {
  return (
    <SolitairePlay
      title="Solitario"
      store={useItalianStore}
      modes={ITALIAN_MODES}
      homeHref="/italian-solitaire"
      hasMoves={hasMoves}
      progress={(s) => ({ label: 'Basi', value: `${cardsOnFoundations(s)}/40` })}
    >
      {(state) => <ItalianBoard state={state} />}
    </SolitairePlay>
  );
}
