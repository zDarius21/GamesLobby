import { SolitaireRules } from '@/features/solitaire/components';
import { PYRAMID_TITLE } from '@/features/solitaire/pyramid';

const RULES = [
  {
    title: 'Scopo',
    body: 'Togliere tutte le 28 carte della piramide. Non serve svuotare anche il mazzo: appena la piramide è vuota hai vinto.',
  },
  {
    title: 'Le coppie da 13',
    body: 'Si tolgono due carte insieme quando sommate fanno 13: Asso vale 1, le carte dal 2 al 10 il loro numero, Jack 11 e Donna 12. Per esempio 6 e 7, 4 e 9, Asso e Donna. Il Re vale 13 e si toglie da solo.',
  },
  {
    title: 'Carte libere',
    body: 'Si usano solo le carte libere, cioè senza carte appoggiate sopra nella fila sotto. Togliendo le coppie si liberano a poco a poco le carte più in alto.',
  },
  {
    title: 'Mazzo e scarti',
    body: 'Tocca il mazzo per girare una carta sugli scarti. La carta in cima agli scarti si può accoppiare con una carta libera della piramide.',
  },
  {
    title: 'Come si gioca',
    body: 'Tocca una carta e poi quella che fa 13 con lei. Toccando un Re libero va via subito. Per cambiare carta scelta tocca un\'altra carta; per toglierla tocca di nuovo la stessa.',
  },
  {
    title: 'Modalità',
    body: 'Nella Classica il mazzo si gira 3 volte in tutto; nella Rilassata quante volte vuoi. Quando non ci sono più mosse utili te lo dice l\'app: puoi annullare qualche mossa e provare un\'altra strada, oppure arrenderti.',
  },
  {
    title: 'Tempo e mosse',
    body: 'Il tempo parte con la prima mossa e si ferma quando esci dalla partita. Anche annullare una mossa conta come mossa. "Ricomincia" rigioca la stessa smazzata da capo.',
  },
];

export default function PyramidRulesScreen() {
  return <SolitaireRules title={PYRAMID_TITLE} rules={RULES} />;
}
