import { View } from 'react-native';
import { CheckersPiece } from '@/features/checkers/components/CheckersPiece';
import type { Piece } from '@/features/checkers/engine/rules';
import { AppText, Card, Screen } from '@/ui/components';

const PIECES: { piece: Piece; name: string; move: string }[] = [
  {
    piece: 'w',
    name: 'Pedina',
    move: 'Avanza in diagonale di una casa, solo in avanti. Mangia solo in avanti, e solo le pedine: non può mangiare una dama.',
  },
  {
    piece: 'W',
    name: 'Dama',
    move: "Si muove in diagonale di una casa, avanti e indietro, e mangia sia pedine sia dame. Una pedina diventa dama quando arriva sull'ultima riga.",
  },
];

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: "Mangiare tutti i pezzi dell'avversario o bloccarli in modo che non possa più muovere. Si gioca sulle case scure, con 12 pedine a testa; il Bianco muove per primo.",
  },
  {
    title: 'Come si mangia',
    body: "Si salta in diagonale un pezzo avversario vicino, atterrando sulla casa vuota subito dopo. Se dalla nuova casa si può mangiare ancora, si continua nella stessa mossa. I pezzi mangiati si tolgono alla fine e non si possono saltare due volte.",
  },
  {
    title: 'Presa obbligatoria',
    body: "Se si può mangiare, si deve. Quando le prese possibili sono più d'una si sceglie, in quest'ordine: quella che mangia più pezzi; a parità, quella fatta con la dama; poi quella che mangia più dame; poi quella che incontra prima una dama. Nell'app le pedine che devono mangiare sono cerchiate.",
  },
  {
    title: 'Promozione',
    body: "La pedina che arriva sull'ultima riga diventa dama. Se ci arriva mangiando, la mossa finisce lì anche se potrebbe mangiare ancora.",
  },
  {
    title: 'Patta',
    body: "La partita è pari se la stessa posizione si ripete tre volte, oppure (regola dell'app) dopo 40 mosse per parte senza prese né mosse di pedina.",
  },
  {
    title: 'Come si gioca nell’app',
    body: "Tocca una pedina e poi la casa dove vuoi portarla. Nelle prese multiple basta toccare l'ultima casa; se le strade possibili sono più d'una, tocca le case una alla volta.",
  },
  {
    title: 'Notazione',
    body: 'Le case scure sono numerate da 1 a 32, dalla riga del Nero a quella del Bianco. Una mossa si scrive con le case di partenza e di arrivo: 22-19; con la "x" se mangia, anche più volte: 22x15x8.',
  },
];

export default function CheckersRulesScreen() {
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Regole</AppText>
        <AppText variant="muted">Dama italiana · 2 giocatori</AppText>
      </View>
      <View className="gap-3">
        <Card className="gap-3">
          <AppText variant="heading">I pezzi</AppText>
          {PIECES.map((p) => (
            <View key={p.piece} className="flex-row gap-3">
              <View className="h-11 w-11 items-center justify-center rounded-xl bg-[#ae8a68]">
                <CheckersPiece piece={p.piece} size={36} />
              </View>
              <View className="flex-1">
                <AppText className="font-semibold">{p.name}</AppText>
                <AppText className="leading-6">{p.move}</AppText>
              </View>
            </View>
          ))}
        </Card>
        {RULES.map((r) => (
          <Card key={r.title} className="gap-1.5">
            <AppText variant="heading">{r.title}</AppText>
            <AppText className="leading-6">{r.body}</AppText>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
