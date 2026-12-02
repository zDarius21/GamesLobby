import { COLOR_REVEAL, FLAGS_TITLE, MAX_GUESSES, RANDOM_REVEAL, START_BLOCK } from '@/features/flags/engine';
import { PuzzleRulesScreen } from '@/features/puzzle/components';
import { puzzleOnlineRule } from '@/features/puzzle/online';

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: `Indovinare lo stato a cui appartiene la bandiera nascosta, in al massimo ${MAX_GUESSES} tentativi. Ci sono tutti gli stati membri dell'ONU più Vaticano, Palestina, Kosovo e Taiwan.`,
  },
  {
    title: 'La bandiera nascosta',
    body: `All'inizio la bandiera è coperta da caselle e se ne vede solo un quadratino (${START_BLOCK}×${START_BLOCK}). A ogni tentativo sbagliato si scoprono fino a ${COLOR_REVEAL} caselle in cui la bandiera che hai provato ha lo stesso colore di quella nascosta, nello stesso punto, e in più ${RANDOM_REVEAL === 1 ? 'una casella' : `${RANDOM_REVEAL} caselle`} a caso.`,
  },
  {
    title: 'Indizi',
    body: 'Per ogni tentativo vedi la distanza in km tra i due stati, una freccia che indica la direzione in cui si trova lo stato da indovinare e la vicinanza in percentuale (100% = proprio lì).',
  },
  {
    title: 'Come rispondere',
    body: 'Scrivi il nome in italiano: maiuscole e accenti non contano, e vanno bene anche i nomi più comuni (Olanda, Inghilterra, USA, Birmania…). Tocca uno stato dalla lista per provarlo.',
  },
  {
    title: 'Modalità',
    body: 'Bandiera del giorno: una sola al giorno, uguale per tutti, con la serie di giorni consecutivi. Allenamento: bandiere a caso senza limiti. Arrendersi conta come partita persa.',
  },
  puzzleOnlineRule('flags'),
];

export default function FlagsRulesScreen() {
  return (
    <PuzzleRulesScreen
      title={FLAGS_TITLE}
      rules={RULES}
      credits="Immagini delle bandiere: flagcdn.com (pubblico dominio). Coordinate: Google, countries.csv (CC BY 4.0). Cartina: Natural Earth (pubblico dominio)."
    />
  );
}
