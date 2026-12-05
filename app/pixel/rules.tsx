import { MAX_PIXEL_GUESSES, PIXEL_TITLE, PIXEL_WORD_LENGTH } from '@/features/pixel/engine';
import { PuzzleRulesScreen } from '@/features/puzzle/components';
import { puzzleOnlineRule } from '@/features/puzzle/online';

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: `Indovinare la parola italiana di ${PIXEL_WORD_LENGTH} lettere in al massimo ${MAX_PIXEL_GUESSES} tentativi. Le parole si scrivono con lettere fatte di pixel, su una griglia di 5 × 5.`,
  },
  {
    title: 'I colori',
    body: 'Se una lettera è quella giusta al suo posto si colora tutta di blu. Altrimenti si colorano i suoi pixel accesi: verde se anche la lettera giusta ha quel pixel acceso, rosso se non ce l’ha.',
  },
  {
    title: 'Le righe scoperte',
    body: `Il primo tentativo scopre solo la prima riga di pixel in alto, il secondo le prime due, e così via fino alla quinta. I pixel delle righe non ancora scoperte restano grigi: di quelli non si sa niente. Nemmeno dei pixel spenti della lettera provata si sa niente.`,
  },
  {
    title: 'Come ragionare',
    body: 'Confronta i pixel verdi e rossi con le lettere dell’alfabeto (tasto con la griglia, in alto): restano possibili solo le lettere che hanno acceso ogni pixel verde e spento ogni pixel rosso. Più vai avanti, più righe vedi.',
  },
  {
    title: 'Parole accettate',
    body: 'Ogni tentativo deve essere una parola italiana vera, come in Indovina la parola (più di 10.000 parole, senza accenti). Le soluzioni sono scelte tra le parole più comuni.',
  },
  {
    title: 'Modalità',
    body: 'Parola del giorno: una sola al giorno, uguale per tutti, con la serie di giorni consecutivi. Allenamento: parole a caso senza limiti. Arrendersi conta come partita persa.',
  },
  puzzleOnlineRule('pixel'),
];

export default function PixelRulesScreen() {
  return (
    <PuzzleRulesScreen
      title={PIXEL_TITLE}
      rules={RULES}
      credits="Parole: paroleitaliane di napolux (MIT); parole più comuni secondo FrequencyWords di hermitdave (CC BY-SA 4.0)."
    />
  );
}
