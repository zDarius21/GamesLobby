import { SolitaireRules } from '@/features/solitaire/components';
import { FREECELL_TITLE } from '@/features/solitaire/freecell';

const RULES = [
  {
    title: 'Scopo',
    body: 'Portare tutte le 52 carte sulle 4 basi in alto a destra, una per seme, in ordine dall\'Asso al Re.',
  },
  {
    title: 'Il tavolo',
    body: 'Le carte sono tutte scoperte in 8 colonne. In alto a sinistra ci sono le celle libere: ognuna tiene una carta qualsiasi, per toglierla di mezzo.',
  },
  {
    title: 'Le colonne',
    body: 'Sopra l\'ultima carta di una colonna si mette una carta di valore subito più basso e di colore diverso: un 7 nero su un 8 rosso, un 9 rosso su un 10 nero. In una colonna vuota va qualsiasi carta.',
  },
  {
    title: 'Spostare più carte',
    body: 'Si sposta una carta alla volta, ma una scala già in ordine si sposta tutta insieme se ci sono abbastanza celle e colonne vuote: (celle libere + 1) × 2 per ogni colonna vuota.',
  },
  {
    title: 'Come si gioca',
    body: 'Tocca una carta (si prende insieme alle carte sotto di lei, se formano una scala) e poi la colonna, la cella o la base dove metterla. Per lasciare la carta scelta toccala di nuovo. Tutte le carte vanno portate alle basi a mano.',
  },
  {
    title: 'Modalità',
    body: 'Classico con 4 celle, Difficile con 3, Esperto con 2. Se resti senza mosse puoi annullare qualche mossa o arrenderti. "Ricomincia" rigioca la stessa smazzata da capo.',
  },
];

export default function FreecellRulesScreen() {
  return <SolitaireRules title={FREECELL_TITLE} rules={RULES} />;
}
