import { PuzzleRulesScreen } from '@/features/puzzle/components';
import { puzzleOnlineRule } from '@/features/puzzle/online';
import { ANTICIPATION_MS, MAX_WAIT_MS, MIN_WAIT_MS, REFLEX_ROUNDS, REFLEX_TITLE } from '@/features/reflex/engine';

const RULES = [
  {
    title: 'Scopo',
    body: `Toccare lo schermo il più in fretta possibile appena diventa verde. Una prova è di ${REFLEX_ROUNDS} round: alla fine vedi la media dei tempi, il migliore e un giudizio.`,
  },
  {
    title: 'Il round',
    body: `Tocca il riquadro per iniziare: diventa rosso e, dopo un'attesa a caso tra ${MIN_WAIT_MS / 1000} e ${MAX_WAIT_MS / 1000} secondi, verde. Il tempo si misura da quando compare il verde a quando il dito tocca lo schermo.`,
  },
  {
    title: 'Partenza anticipata',
    body: `Se tocchi mentre è ancora rosso, o entro ${ANTICIPATION_MS} millisecondi dal verde (troppo presto per essere un riflesso), il round non vale.`,
  },
  {
    title: 'Che tempi aspettarsi',
    body: 'Sul telefono un buon tempo è tra 250 e 300 millisecondi (lo schermo e il tocco aggiungono qualche decina di millesimi). Sotto i 200 sei un fulmine.',
  },
  puzzleOnlineRule('reflex'),
];

export default function ReflexRulesScreen() {
  return <PuzzleRulesScreen title={REFLEX_TITLE} rules={RULES} />;
}
