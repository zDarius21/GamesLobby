import { ANGLE_TITLE, MAX_ANGLE, MAX_ANGLE_GUESSES, MIN_ANGLE, TOLERANCE } from '@/features/angles/engine';
import { PuzzleRulesScreen } from '@/features/puzzle/components';
import { puzzleOnlineRule } from '@/features/puzzle/online';

const RULES = [
  {
    title: 'Scopo',
    body: `Indovinare l'ampiezza in gradi dell'angolo disegnato (da ${MIN_ANGLE}° a ${MAX_ANGLE}°, anche più di un angolo piatto) in al massimo ${MAX_ANGLE_GUESSES} tentativi. ${TOLERANCE ? `Si vince sbagliando al massimo di ${TOLERANCE}°.` : 'Bisogna dire il valore esatto: anche 1° di differenza non basta.'}`,
  },
  {
    title: 'Il disegno',
    body: "L'angolo è quello indicato dall'arco di puntini, tra i due lati. Il disegno è ruotato a caso: il primo lato non è sempre orizzontale.",
  },
  {
    title: 'Indizi',
    body: 'Dopo ogni tentativo vedi se serve un numero più alto (freccia in su, arancione) o più basso (freccia in giù, blu), e quanto sei vicino. Il tuo tentativo compare anche sul disegno come lato tratteggiato, così vedi dove cade rispetto a quello vero.',
  },
  {
    title: 'Riferimenti utili',
    body: 'Angolo retto 90°, piatto 180°, giro 360°. Metà di un angolo retto è 45°; un terzo 30°.',
  },
  {
    title: 'Modalità',
    body: 'Angolo del giorno: uno solo al giorno, uguale per tutti, con la serie di giorni consecutivi. Allenamento: angoli a caso senza limiti. Arrendersi conta come partita persa.',
  },
  puzzleOnlineRule('angles'),
];

export default function AnglesRulesScreen() {
  return <PuzzleRulesScreen title={ANGLE_TITLE} rules={RULES} />;
}
