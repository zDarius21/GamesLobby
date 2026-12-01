import { View } from 'react-native';
import { COLOR_REVEAL, FLAGS_TITLE, MAX_GUESSES, RANDOM_REVEAL, START_BLOCK } from '@/features/flags/engine';
import { AppText, Card, Screen } from '@/ui/components';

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
];

export default function FlagsRulesScreen() {
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Regole</AppText>
        <AppText variant="caption">{FLAGS_TITLE}</AppText>
      </View>
      <View className="gap-3">
        {RULES.map((r) => (
          <Card key={r.title} className="gap-1">
            <AppText variant="heading">{r.title}</AppText>
            <AppText>{r.body}</AppText>
          </Card>
        ))}
        <AppText variant="caption" className="mt-2 text-center">
          Immagini delle bandiere: flagcdn.com (pubblico dominio). Coordinate: Google, countries.csv (CC BY 4.0).
        </AppText>
      </View>
    </Screen>
  );
}
