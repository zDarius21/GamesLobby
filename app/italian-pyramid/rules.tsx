import { SolitaireRules } from '@/features/solitaire/components';
import { ITALIAN_PYRAMID_TITLE } from '@/features/solitaire/pyramid';

const RULES = [
  {
    title: 'Scopo',
    body: 'Togliere tutte le carte della piramide: 21 in 6 file, oppure 28 in 7 file nella modalità Grande. Non serve svuotare anche il mazzo: appena la piramide è vuota hai vinto.',
  },
  {
    title: 'Le coppie da 10',
    body: 'Si tolgono due carte insieme quando sommate fanno 10: l\'Asso vale 1, le carte dal 2 al 7 il loro numero, il Fante 8 e il Cavallo 9. Quindi Asso e Cavallo, 2 e Fante, 3 e 7, 4 e 6, 5 e 5. Il Re vale 10 e si toglie da solo.',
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
    body: 'Tocca una carta e poi quella che fa 10 con lei. Toccando un Re libero va via subito. Per cambiare carta scelta tocca un\'altra carta; per toglierla tocca di nuovo la stessa.',
  },
  {
    title: 'Modalità',
    body: 'Nella Classica il mazzo si gira 3 volte in tutto; nella Rilassata quante volte vuoi. La Grande ha la piramide di 7 file come quella con le carte francesi: nel mazzo restano solo 12 carte e vincere è molto più difficile. Nella Coperta (6 file, mazzo girato 3 volte) le carte della piramide sono coperte: all\'inizio si vede solo l\'ultima fila e ogni carta si gira quando diventa libera. Quando non ci sono più mosse utili te lo dice l\'app: puoi annullare qualche mossa e provare un\'altra strada, oppure arrenderti.',
  },
  {
    title: 'Tempo e mosse',
    body: 'Il tempo parte con la prima mossa e si ferma quando esci dalla partita. Anche annullare una mossa conta come mossa. "Ricomincia" rigioca la stessa smazzata da capo.',
  },
];

export default function ItalianPyramidRulesScreen() {
  return <SolitaireRules title={ITALIAN_PYRAMID_TITLE} rules={RULES} />;
}
