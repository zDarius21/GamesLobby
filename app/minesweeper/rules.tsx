import { View } from 'react-native';
import { DIFFICULTIES, DIFFICULTY_IDS, DIFFICULTY_LABELS } from '@/features/minesweeper/engine';
import { AppText, Card, Screen } from '@/ui/components';

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: 'Scoprire tutte le caselle senza mine. Se scopri una mina hai perso; quando restano coperte solo le mine hai vinto, e conta il tempo.',
  },
  {
    title: 'I numeri',
    body: 'Il numero su una casella scoperta dice quante mine ci sono nelle 8 caselle intorno (anche in diagonale). Una casella senza numero non ha mine intorno: si scoprono da sole anche tutte le sue vicine.',
  },
  {
    title: 'Il primo tocco',
    body: 'Le mine si mettono dopo il primo tocco, lontano dalla casella toccata: la prima casella non è mai una mina e apre sempre una zona.',
  },
  {
    title: 'Bandierine',
    body: 'Tieni premuto su una casella coperta per segnarla con una bandierina (o toglierla), oppure attiva la modalità bandierina col tasto sotto il campo. Le caselle con la bandierina non si scoprono per sbaglio. Il contatore in alto dice quante mine restano da segnare.',
  },
  {
    title: 'Apertura rapida',
    body: "Tocca un numero che ha intorno tante bandierine quante sono le sue mine: si scoprono tutte le altre caselle intorno. Attenzione: se una bandierina è sbagliata, salti in aria.",
  },
  {
    title: 'Zoom',
    body: 'Sul campo grande puoi avvicinarti pizzicando con due dita; quando sei ingrandito trascini con un dito per spostarti. Il tasto 100% in alto torna alla vista normale.',
  },
  {
    title: 'Il tempo',
    body: 'Il tempo parte dal primo tocco e si ferma quando esci dalla partita o metti l’app in background: la puoi riprendere dopo senza perdere secondi.',
  },
];

export default function MinesweeperRulesScreen() {
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Regole</AppText>
        <AppText variant="muted">Campo minato · 1 giocatore</AppText>
      </View>
      <View className="gap-3">
        {RULES.map((r) => (
          <Card key={r.title} className="gap-1.5">
            <AppText variant="heading">{r.title}</AppText>
            <AppText className="leading-6">{r.body}</AppText>
          </Card>
        ))}
        <Card className="gap-1.5">
          <AppText variant="heading">Livelli</AppText>
          {DIFFICULTY_IDS.map((d) => (
            <AppText key={d} className="leading-6">
              {DIFFICULTY_LABELS[d]}: {DIFFICULTIES[d].cols}×{DIFFICULTIES[d].rows} caselle, {DIFFICULTIES[d].mines} mine
            </AppText>
          ))}
        </Card>
      </View>
    </Screen>
  );
}
