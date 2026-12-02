import { MAX_WORD_GUESSES, WORD_LENGTH, WORDS_TITLE } from '@/features/words/engine';
import { PuzzleRulesScreen } from '@/features/puzzle/components';
import { puzzleOnlineRule } from '@/features/puzzle/online';

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: `Indovinare la parola italiana di ${WORD_LENGTH} lettere in al massimo ${MAX_WORD_GUESSES} tentativi.`,
  },
  {
    title: 'I colori',
    body: "Dopo ogni tentativo ogni lettera si colora: verde se è nella parola e al posto giusto, arancione se è nella parola ma in un altro posto, grigia se non c’è. Anche i tasti della tastiera prendono il colore delle lettere già provate.",
  },
  {
    title: 'Come scrivere',
    body: 'Scrivi con la tastiera del gioco e premi il tasto invio (si accende quando hai scritto 5 lettere). Tenendo premuto il tasto cancella si cancella tutta la riga.',
  },
  {
    title: 'Lettere doppie',
    body: 'Se provi una lettera due volte e nella parola c’è una volta sola, si colora una sola delle due (prima quella al posto giusto).',
  },
  {
    title: 'Parole accettate',
    body: 'Ogni tentativo deve essere una parola italiana vera: nomi, aggettivi e verbi anche coniugati (più di 10.000 parole). Le lettere accentate non ci sono. Le soluzioni sono scelte tra le parole più comuni.',
  },
  {
    title: 'Modalità',
    body: 'Parola del giorno: una sola al giorno, uguale per tutti, con la serie di giorni consecutivi. Allenamento: parole a caso senza limiti. Arrendersi conta come partita persa.',
  },
  puzzleOnlineRule('words'),
];

export default function WordsRulesScreen() {
  return (
    <PuzzleRulesScreen
      title={WORDS_TITLE}
      rules={RULES}
      credits="Parole: paroleitaliane di napolux (MIT); parole più comuni secondo FrequencyWords di hermitdave (CC BY-SA 4.0)."
    />
  );
}
