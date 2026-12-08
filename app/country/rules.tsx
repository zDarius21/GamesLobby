import { COUNTRY_TITLE, MAX_GUESSES } from '@/features/country/engine';
import { PuzzleRulesScreen } from '@/features/puzzle/components';

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: `Riconoscere lo stato dalla sua sagoma, in al massimo ${MAX_GUESSES} tentativi. La sagoma mostra il territorio principale con le isole vicine (per esempio gli Stati Uniti senza Alaska e Hawaii). Gli stati più piccoli, come San Marino o le Maldive, non escono da indovinare ma si possono provare.`,
  },
  {
    title: 'Il mappamondo',
    body: 'Ogni stato che provi si colora sul mappamondo: più è vicino a quello da indovinare, più il colore è caldo (dal giallo chiaro al rosso). Il globo gira da solo sull’ultimo stato provato; puoi girarlo trascinando, ingrandirlo pizzicando, con un doppio tocco o con i tasti + e −. Tocca un tentativo nella lista per tornarci sopra.',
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
];

export default function CountryRulesScreen() {
  return <PuzzleRulesScreen title={COUNTRY_TITLE} rules={RULES} credits="Confini degli stati: Natural Earth (pubblico dominio). Coordinate: Google, countries.csv (CC BY 4.0)." />;
}
