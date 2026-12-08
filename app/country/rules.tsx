import { COUNTRY_TITLE, MAX_GUESSES } from '@/features/country/engine';
import { PuzzleRulesScreen } from '@/features/puzzle/components';
import { puzzleOnlineRule } from '@/features/puzzle/online';

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: `Riconoscere lo stato dalla sua sagoma, in al massimo ${MAX_GUESSES} tentativi. La sagoma mostra il territorio principale con le isole vicine (per esempio gli Stati Uniti senza Alaska e Hawaii). Ci sono tutti gli stati, anche i più piccoli come il Vaticano o Tuvalu: sul mappamondo si trovano ingrandendo.`,
  },
  {
    title: 'Il mappamondo',
    body: 'Ogni stato che provi si colora sul mappamondo: più è vicino a quello da indovinare, più il colore è caldo (dal giallo chiaro al rosso). Il globo gira da solo sull’ultimo stato provato; puoi girarlo trascinando, ingrandirlo pizzicando, con un doppio tocco o con i tasti + e − (abbastanza da vedere il Vaticano). Gli stati troppo piccoli per vedersi hanno anche un cerchietto. Tocca un tentativo nella lista per tornarci sopra.',
  },
  {
    title: 'Indizi',
    body: 'Per ogni tentativo vedi la distanza in km tra i centri dei due stati, una freccia che indica la direzione in cui si trova lo stato da indovinare e la vicinanza in percentuale (100% = proprio lì).',
  },
  {
    title: 'Come rispondere',
    body: 'Scrivi il nome in italiano: maiuscole e accenti non contano, e vanno bene anche i nomi più comuni (Olanda, Inghilterra, USA, Birmania…). Tocca uno stato dalla lista per provarlo.',
  },
  {
    title: 'Modalità',
    body: 'Nazione del giorno: una sola al giorno, uguale per tutti, con la serie di giorni consecutivi. Allenamento: stati a caso senza limiti. Arrendersi conta come partita persa.',
  },
  puzzleOnlineRule('country'),
];

export default function CountryRulesScreen() {
  return <PuzzleRulesScreen title={COUNTRY_TITLE} rules={RULES} credits="Confini degli stati: Natural Earth (pubblico dominio); Vaticano: © OpenStreetMap contributors (ODbL). Coordinate: Google, countries.csv (CC BY 4.0)." />;
}
