import { View } from 'react-native';
import { ChessPiece } from '@/features/chess/components/ChessBoard';
import { AppText, Card, Screen } from '@/ui/components';

const PIECES: { code: string; name: string; letter: string; value: string; move: string }[] = [
  { code: 'wK', name: 'Re', letter: 'R', value: '—', move: 'Una casa in qualsiasi direzione. Non può mai andare su una casa attaccata.' },
  { code: 'wQ', name: 'Donna', letter: 'D', value: '9', move: 'Quante case vuole in orizzontale, verticale e diagonale.' },
  { code: 'wR', name: 'Torre', letter: 'T', value: '5', move: 'Quante case vuole in orizzontale e verticale.' },
  { code: 'wB', name: 'Alfiere', letter: 'A', value: '3', move: 'Quante case vuole in diagonale: resta sempre sullo stesso colore.' },
  { code: 'wN', name: 'Cavallo', letter: 'C', value: '3', move: 'A "L": due case in una direzione e una di lato. È l\'unico pezzo che salta gli altri.' },
  { code: 'wP', name: 'Pedone', letter: '—', value: '1', move: 'Avanza di una casa (due dalla posizione iniziale) e cattura in diagonale in avanti.' },
];

const RULES: { title: string; body: string }[] = [
  {
    title: 'Scopo',
    body: 'Dare scacco matto: attaccare il re avversario in modo che non abbia nessuna mossa per salvarsi. Il Bianco muove per primo.',
  },
  {
    title: 'Arrocco',
    body: 'Il re si sposta di due case verso una torre e la torre lo scavalca. Si può fare se re e torre non si sono mai mossi, se tra loro non ci sono pezzi e se il re non è sotto scacco, non attraversa e non arriva su case attaccate. Per arroccare sposta il re di due case.',
  },
  {
    title: 'En passant',
    body: 'Se un pedone avanza di due case e finisce accanto a un pedone avversario, questo può catturarlo come se fosse avanzato di una sola, ma solo alla mossa immediatamente successiva.',
  },
  {
    title: 'Promozione',
    body: "Il pedone che arriva sull'ultima traversa diventa a scelta donna, torre, alfiere o cavallo.",
  },
  {
    title: 'Patta',
    body: 'La partita è pari in caso di stallo (chi deve muovere non è sotto scacco ma non ha mosse legali), di triplice ripetizione della stessa posizione, dopo 50 mosse per parte senza catture né mosse di pedone, se nessuno ha più materiale per dare matto, oppure d\'accordo tra i giocatori. Nell\'app ripetizione e 50 mosse chiudono la partita in automatico.',
  },
  {
    title: 'Online',
    body: "Con l'orologio ognuno ha un tempo totale (più eventuali secondi di incremento a ogni mossa), che parte dopo la prima mossa di entrambi. Chi finisce il tempo perde, a meno che l'avversario non abbia più materiale per dare matto: allora è patta. Prima delle prime due mosse la partita si può annullare senza conseguenze.",
  },
  {
    title: 'Punteggio Elo',
    body: "Le partite online che valgono per l'Elo spostano il punteggio (si parte da 1200) in base al risultato e alla forza dell'avversario: battere chi è più forte fa guadagnare di più. Nelle prime 30 partite il punteggio si muove più in fretta.",
  },
  {
    title: 'Notazione',
    body: 'Le mosse sono scritte in notazione algebrica italiana: lettera del pezzo (R, D, T, A, C; nessuna per il pedone), "x" se cattura e casa di arrivo, es. Cf3, Axe5, e4. O-O è l\'arrocco corto, O-O-O il lungo, + lo scacco e # il matto.',
  },
];

export default function ChessRulesScreen() {
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Regole</AppText>
        <AppText variant="muted">Scacchi · 2 giocatori</AppText>
      </View>
      <View className="gap-3">
        <Card className="gap-3">
          <AppText variant="heading">I pezzi</AppText>
          {PIECES.map((p) => (
            <View key={p.code} className="flex-row gap-3">
              <View className="h-11 w-11 items-center justify-center rounded-xl bg-[#ae8a68]">
                <ChessPiece code={p.code} size={34} />
              </View>
              <View className="flex-1">
                <AppText className="font-semibold">
                  {p.name}
                  {p.letter !== '—' ? ` · ${p.letter}` : ''}
                  {p.value !== '—' ? ` · vale ${p.value}` : ''}
                </AppText>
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
