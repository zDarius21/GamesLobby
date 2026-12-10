import { SolitaireRules } from '@/features/solitaire/components';
import { ITALIAN_TITLE } from '@/features/solitaire/italian';

const RULES = [
  {
    title: 'Scopo',
    body: 'Portare tutte le 40 carte sulle 4 basi in alto a destra, una per seme (denari, coppe, spade e bastoni), in ordine: Asso, 2, 3, 4, 5, 6, 7, Fante, Cavallo e Re.',
  },
  {
    title: 'Il tavolo',
    body: 'Le carte sono in 7 colonne, dalla prima con 1 carta all\'ultima con 7: di ogni colonna è scoperta solo l\'ultima. Le altre 12 carte formano il mazzo in alto a sinistra.',
  },
  {
    title: 'Le colonne',
    body: 'Sopra l\'ultima carta di una colonna si mette una carta di valore subito più basso e di seme diverso: un 6 di spade su un 7 di denari, un Fante di coppe su un Cavallo di bastoni. Nella modalità Facile il seme non conta. In una colonna vuota va solo un Re.',
  },
  {
    title: 'Spostare più carte',
    body: 'Una scala già in ordine si sposta tutta insieme. Quando in fondo a una colonna resta una carta coperta, si gira da sola.',
  },
  {
    title: 'Il mazzo',
    body: 'Tocca il mazzo per girare 1 carta (3 nella modalità Difficile) sugli scarti: si usa solo la carta in cima. Finito il mazzo, toccalo di nuovo per rimetterci gli scarti, quante volte vuoi.',
  },
  {
    title: 'Come si gioca',
    body: 'Tocca una carta scoperta (si prende insieme alle carte sopra di lei) e poi la colonna o la base dove metterla. Toccando di nuovo la stessa carta va da sola nel posto migliore. Le carte che non servono più sul tavolo vanno da sole alle basi; quando hai scoperto tutto e finito il mazzo la partita si chiude da sola.',
  },
  {
    title: 'Nessuna mossa',
    body: 'Quando non ci sono più mosse utili te lo dice l\'app: puoi annullare qualche mossa e provare un\'altra strada, oppure arrenderti. "Ricomincia" rigioca la stessa smazzata da capo.',
  },
];

export default function ItalianSolitaireRulesScreen() {
  return <SolitaireRules title={ITALIAN_TITLE} rules={RULES} />;
}
