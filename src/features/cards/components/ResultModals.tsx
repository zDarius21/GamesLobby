import { bjLimits } from '../engine/blackjack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, ScrollView, View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { CardGameInfo, seatNames, teamNames } from '../catalog';
import type { CardGameId } from '../engine/deck';
import { PokerState } from '../engine/poker';
import { Scala40State } from '../engine/scala40';
import { BurracoState } from '../engine/burraco';
import { ArcobalenoState } from '../engine/arcobaleno';
import { FrenchCard } from './FrenchCard';
import { ScopaState } from '../engine/scopa';
import { formatThirds, TrickState } from '../engine/trick';
import { CardState, outcomeOf } from '../store';

function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent>
      <View className="flex-1 items-center justify-center bg-black/50 px-5">
        <View className="max-h-[90%] w-full max-w-md rounded-3xl bg-white p-5 dark:bg-neutral-900">
          <ScrollView contentContainerClassName="gap-4">{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Tabella: una riga per voce, una colonna per squadra. */
function ScoreTable({ heads, rows }: { heads: string[]; rows: { label: string; values: string[]; bold?: boolean }[] }) {
  return (
    <View className="overflow-hidden rounded-2xl bg-slate-100 dark:bg-neutral-800">
      <View className="flex-row border-b border-slate-200 px-3 py-2 dark:border-neutral-700">
        <View className="flex-1" />
        {heads.map((h) => (
          <AppText key={h} variant="caption" className="w-16 text-center font-semibold">
            {h}
          </AppText>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.label} className="flex-row items-center px-3 py-2">
          <AppText className={`flex-1 ${r.bold ? 'font-bold' : ''}`}>{r.label}</AppText>
          {r.values.map((v, i) => (
            <AppText key={i} className={`w-16 text-center tabular-nums ${r.bold ? 'font-bold' : ''}`}>
              {v}
            </AppText>
          ))}
        </View>
      ))}
    </View>
  );
}

const mark = (winner: number | null, team: number) => (winner === team ? '✓' : '–');

function ScopaBreakdown({ s, names: seat }: { s: ScopaState; names?: string[] }) {
  const h = s.lastHand!;
  const names = headsFor(s.game, s.numPlayers, 2, seat);
  return (
    <ScoreTable
      heads={names}
      rows={[
        { label: 'Carte', values: h.cards.map((n, t) => `${n}${h.winners.carte === t ? ' ✓' : ''}`) },
        { label: 'Denari', values: h.denari.map((n, t) => `${n}${h.winners.denari === t ? ' ✓' : ''}`) },
        { label: 'Settebello', values: [0, 1].map((t) => mark(h.winners.settebello, t)) },
        { label: 'Primiera', values: h.primiera.map((n, t) => `${n}${h.winners.primiera === t ? ' ✓' : ''}`) },
        { label: 'Scope', values: h.scope.map(String) },
        ...(s.game === 'scopa-accusa' ? [{ label: 'Accusi', values: (h.accusi ?? [0, 0]).map(String) }] : []),
        { label: 'Punti smazzata', values: h.points.map(String), bold: true },
        { label: `Totale (ai ${s.target})`, values: s.scores.map(String), bold: true },
      ]}
    />
  );
}

function TrickBreakdown({ s, names: seat }: { s: TrickState; names?: string[] }) {
  const h = s.lastHand!;
  const names = headsFor(s.game, s.numPlayers, s.scores.length, seat);
  if (s.game === 'briscola') {
    return (
      <ScoreTable
        heads={names}
        rows={[
          { label: 'Punti', values: h.points.map(String), bold: !s.handWins },
          ...(s.handWins && s.matchWins
            ? [{ label: `Smazzate vinte (a ${s.matchWins})`, values: s.handWins.map(String), bold: true }]
            : []),
        ]}
      />
    );
  }
  if (s.game === 'centocinquantuno') {
    return (
      <ScoreTable
        heads={names}
        rows={[
          { label: 'Carte', values: h.raw.map(String) },
          { label: 'Accuse', values: (h.accuse ?? [0, 0]).map(String) },
          { label: 'Punti smazzata', values: h.points.map(String), bold: true },
          { label: `Totale (a ${s.target})`, values: s.scores.map(String), bold: true },
        ]}
      />
    );
  }
  return (
    <ScoreTable
      heads={names.map((n) => (n.length > 6 ? n.slice(0, 5) + '.' : n))}
      rows={[
        { label: 'Carte', values: h.raw.map(formatThirds) },
        { label: 'Ultima presa', values: h.raw.map((_, t) => (t === h.lastTrickTeam ? '+1' : '–')) },
        ...(s.game === 'tresette' ? [{ label: 'Accusi', values: (h.accuse ?? h.raw.map(() => 0)).map(String) }] : []),
        { label: 'Punti smazzata', values: h.points.map(String), bold: true },
        { label: `Totale (a ${s.target})`, values: s.scores.map(String), bold: true },
      ]}
    />
  );
}

function Scala40Breakdown({ s, names: seat }: { s: Scala40State; names?: string[] }) {
  const h = s.lastHand!;
  const names = seat ?? teamNames('scala40');
  return (
    <View className="gap-3">
      <AppText className="text-center font-semibold">
        {h.closer === 0
          ? 'Hai chiuso tu!'
          : h.closer === -1
            ? 'Mazzo finito più volte: nessuno ha chiuso'
            : `Ha chiuso ${names[h.closer]}`}
      </AppText>
      <ScoreTable
        heads={names}
        rows={[
          { label: 'Punti presi', values: h.penalties.map(String) },
          { label: `Totale (si perde a ${s.target})`, values: s.scores.map(String), bold: true },
        ]}
      />
    </View>
  );
}

function BurracoBreakdown({ s, names: seat }: { s: BurracoState; names?: string[] }) {
  const h = s.lastHand!;
  const names = headsFor('burraco', s.numPlayers, 2, seat);
  const sign = (v: number) => (v > 0 ? `+${v}` : String(v));
  return (
    <View className="gap-3">
      <AppText className="text-center font-semibold">
        {h.closer === -1
          ? 'Mazzo finito: nessuno ha chiuso'
          : s.numPlayers === 2
            ? h.closer === 0
              ? 'Hai chiuso tu!'
              : `Ha chiuso ${names[h.closer]}`
            : h.closer === 0
              ? 'Avete chiuso voi!'
              : 'Hanno chiuso loro'}
      </AppText>
      <ScoreTable
        heads={names}
        rows={[
          { label: 'Carte calate', values: h.melded.map(sign) },
          { label: 'Burraco', values: h.burraco.map((b) => (b.clean + b.dirty ? `${b.clean}P ${b.dirty}S` : '–')) },
          { label: 'Premio burraco', values: h.bonus.map(sign) },
          { label: 'Chiusura', values: h.closing.map((v) => (v ? sign(v) : '–')) },
          { label: 'Pozzetto non preso', values: h.pozzetto.map((v) => (v ? sign(v) : '–')) },
          { label: 'Carte in mano', values: h.inHand.map((v) => (v ? sign(-v) : '–')) },
          { label: 'Punti smazzata', values: h.points.map(sign), bold: true },
          { label: `Totale (a ${s.target})`, values: s.scores.map(String), bold: true },
        ]}
      />
      <AppText variant="caption" className="text-center">
        P = burraco pulito (200), S = sporco (100)
      </AppText>
    </View>
  );
}

function ArcobalenoBreakdown({ s, names: seat }: { s: ArcobalenoState; names?: string[] }) {
  const h = s.lastHand!;
  const names = seat ?? seatNames('arcobaleno', s.numPlayers);
  const short = (n: string) => (n.length > 6 ? n.slice(0, 5) + '.' : n);
  return (
    <View className="gap-3">
      <AppText className="text-center font-semibold">
        {h.winner === 0 ? 'Hai finito le carte per primo!' : `${names[h.winner]} ha finito le carte`}
      </AppText>
      <ScoreTable
        heads={names.map(short)}
        rows={[
          { label: 'Carte rimaste', values: h.left.map((v, p) => (p === h.winner ? '–' : String(v))) },
          { label: 'Punti smazzata', values: h.points.map((v) => (v ? `+${v}` : '–')), bold: true },
          { label: `Totale (a ${s.target})`, values: s.scores.map(String), bold: true },
        ]}
      />
      <AppText variant="caption" className="text-center">
        Numeri: il loro valore · Salta, Inverti, +2: 20 · Jolly: 50
      </AppText>
    </View>
  );
}

function PokerBreakdown({ s, names: seat }: { s: PokerState; names?: string[] }) {
  const h = s.lastHand!;
  const names = seat ?? seatNames('texas');
  return (
    <View className="gap-3">
      {h.winners.map((w) => (
        <AppText key={w.player} className="text-center font-semibold">
          {w.player === 0 ? 'Vinci' : `${names[w.player]} vince`} {w.amount} fiches{w.hand ? ` con ${w.hand}` : ''}
        </AppText>
      ))}
      {h.showdown && (
        <View className="items-center gap-3 rounded-2xl bg-emerald-800 p-3 dark:bg-emerald-950">
          <View className="flex-row gap-1">
            {h.board.map((c) => (
              <FrenchCard key={c} card={c} width={36} />
            ))}
          </View>
          {h.shown.map((x) => (
            <View key={x.player} className="w-full flex-row items-center gap-2">
              <AppText className="w-14 text-xs font-bold text-white">{names[x.player]}</AppText>
              {x.hole.map((c) => (
                <FrenchCard key={c} card={c} width={28} />
              ))}
              <AppText className="flex-1 text-xs text-white">{x.hand}</AppText>
            </View>
          ))}
        </View>
      )}
      <ScoreTable heads={names} rows={[{ label: 'Fiches', values: s.scores.map(String), bold: true }]} />
    </View>
  );
}

/** Intestazioni delle colonne: per giocatore (nomi passati) o per squadra. */
function headsFor(game: CardGameId, players: number, teams: number, seat?: string[]): string[] {
  if (!seat) return teamNames(game, players);
  return teams === players ? seat : ['Noi', 'Loro'];
}

function Breakdown({ state, names }: { state: CardState; names?: string[] }) {
  switch (state.kind) {
    case 'scopa':
      return <ScopaBreakdown s={state} names={names} />;
    case 'trick':
      return <TrickBreakdown s={state} names={names} />;
    case 'scala40':
      return <Scala40Breakdown s={state} names={names} />;
    case 'burraco':
      return <BurracoBreakdown s={state} names={names} />;
    case 'arcobaleno':
      return <ArcobalenoBreakdown s={state} names={names} />;
    case 'poker':
      return <PokerBreakdown s={state} names={names} />;
    case 'blackjack':
      return null;
  }
}

export function HandOverModal({
  state,
  onNext,
  names,
  waiting,
}: {
  state: CardState;
  onNext: () => void;
  /** Nomi dei posti (online). */
  names?: string[];
  /** Online: hai già confermato e aspetti gli altri. */
  waiting?: boolean;
}) {
  const cappotto = state.kind === 'trick' ? state.lastHand?.cappotto : null;
  return (
    <Sheet>
      <View className="items-center gap-1">
        <AppText variant="title">{state.kind === 'poker' ? 'Fine mano' : 'Fine smazzata'}</AppText>
        <AppText variant="muted">
          {state.kind === 'poker' ? 'Mano' : 'Smazzata'} n. {state.handNo}
        </AppText>
      </View>
      {cappotto != null && (
        <AppText className="text-center font-semibold">
          Cappotto di {(names ?? teamNames(state.game, state.numPlayers))[cappotto]}! Agli altri {state.kind === 'trick' ? state.lastHand?.points.find((p) => p > 0) : ''} punti.
        </AppText>
      )}
      <Breakdown state={state} names={names} />
      <Button
        title={waiting ? 'In attesa degli altri…' : state.kind === 'poker' ? 'Prossima mano' : 'Prossima smazzata'}
        icon="arrow-forward"
        onPress={onNext}
        disabled={waiting}
      />
    </Sheet>
  );
}

export function GameOverModal({
  state,
  info,
  onNewGame,
  onMenu,
  names,
  online,
  rematch,
}: {
  state: CardState;
  info: CardGameInfo;
  onNewGame: () => void;
  onMenu: () => void;
  names?: string[];
  /** Online: niente "Nuova partita". */
  online?: boolean;
  /** Online: "Rigioca" con gli stessi giocatori (`note`: chi l'ha già proposto). */
  rematch?: { title: string; onPress: () => void; loading?: boolean; note?: string };
}) {
  const { colors } = useTheme();
  const outcome = outcomeOf(state);
  const title = outcome === 'won' ? 'Hai vinto!' : outcome === 'draw' ? 'Pareggio' : 'Hai perso';
  const icon = outcome === 'won' ? 'trophy' : outcome === 'draw' ? 'remove-circle-outline' : 'sad-outline';
  const subtitle =
    state.kind === 'trick' && state.game === 'briscola'
      ? state.handWins && (state.matchWins ?? 1) > 1
        ? `Smazzate vinte ${state.handWins[0]} a ${state.handWins[1]}`
        : `${state.scores[0]} a ${state.scores[1]}`
      : state.kind === 'poker'
        ? `${info.name} · ${state.handNo} mani`
        : state.kind === 'blackjack'
          ? `${state.chips} fiches (${state.chips >= bjLimits(state).start ? '+' : ''}${state.chips - bjLimits(state).start}) · ${state.handNo} mani`
          : state.kind === 'bjtable'
            ? `${state.scores[0]} fiches (${state.scores[0] >= state.startChips ? '+' : ''}${state.scores[0] - state.startChips}) · ${state.handNo} mani`
        : `${info.name} · ${state.handNo} ${state.handNo === 1 ? 'smazzata' : 'smazzate'}`;
  return (
    <Sheet>
      <View className="items-center gap-2">
        <Ionicons name={icon} size={56} color={outcome === 'lost' ? colors.muted : colors.accent} />
        <AppText variant="title">{title}</AppText>
        <AppText variant="muted">{subtitle}</AppText>
      </View>
      {state.kind !== 'blackjack' && state.kind !== 'bjtable' && state.lastHand && <Breakdown state={state} names={names} />}
      <View className="gap-2">
        {rematch?.note && <AppText className="text-center font-semibold">{rematch.note}</AppText>}
        {!online && <Button title="Nuova partita" icon="refresh" onPress={onNewGame} />}
        {online && rematch && (
          <Button title={rematch.title} icon="refresh" onPress={rematch.onPress} loading={rematch.loading} />
        )}
        <Button title="Torna al menu" variant="secondary" onPress={onMenu} />
      </View>
    </Sheet>
  );
}
