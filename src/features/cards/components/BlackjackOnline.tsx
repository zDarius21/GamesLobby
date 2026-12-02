import { Text, View } from 'react-native';
import { AppText } from '@/ui/components';
import { BjAction, BlackjackState, handTotal } from '../engine/blackjack';
import { BJ_TABLE_MAX_ROUNDS, BjSeat, BlackjackTableState } from '../engine/blackjackTable';
import { BlackjackTable } from './BlackjackTable';
import { FrenchCard } from './FrenchCard';

const RESULT_TEXT: Record<string, { label: string; color: string }> = {
  blackjack: { label: 'BJ', color: '#facc15' },
  win: { label: 'vince', color: '#86efac' },
  push: { label: 'pari', color: '#e2e8f0' },
  lose: { label: 'perde', color: '#fca5a5' },
  bust: { label: 'sballa', color: '#fca5a5' },
  surrender: { label: 'resa', color: '#e2e8f0' },
};

/** Un altro posto del tavolo: nome, fiches, puntata o mani in piccolo. */
function SeatBox({ seat, name, active, s }: { seat: BjSeat; name: string; active: boolean; s: BlackjackTableState }) {
  const status = seat.out
    ? 'senza fiches'
    : s.phase === 'betting'
      ? seat.betPlaced
        ? `punta ${seat.bet}`
        : 'sta puntando…'
      : seat.lastNet !== null && (s.phase === 'gameOver' || seat.hands.every((h) => h.result))
        ? seat.lastNet > 0
          ? `+${seat.lastNet}`
          : seat.lastNet < 0
            ? `${seat.lastNet}`
            : 'pari'
        : '';
  return (
    <View
      style={{
        flex: 1,
        minWidth: 96,
        borderRadius: 14,
        padding: 6,
        gap: 3,
        alignItems: 'center',
        backgroundColor: active ? 'rgba(251,191,36,0.9)' : 'rgba(0,0,0,0.3)',
      }}
    >
      <Text style={{ color: active ? '#000' : '#fff', fontSize: 12, fontWeight: '800' }} numberOfLines={1}>
        {name}
      </Text>
      <Text style={{ color: active ? '#1c1917' : 'rgba(255,255,255,0.8)', fontSize: 11 }}>{seat.chips} fiches</Text>
      {seat.hands.length > 0 && s.phase !== 'betting' && (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {seat.hands.map((h, i) => (
            <View key={i} style={{ alignItems: 'center' }}>
              <View style={{ flexDirection: 'row' }}>
                {h.cards.map((c, k) => (
                  <View key={`${c}-${k}`} style={{ marginLeft: k ? -14 : 0 }}>
                    <FrenchCard card={c} width={22} dimmed={h.surrendered || handTotal(h.cards).total > 21} />
                  </View>
                ))}
              </View>
              <Text style={{ color: active ? '#000' : '#fff', fontSize: 11, fontWeight: '700' }}>
                {handTotal(h.cards).total}
                {h.result ? ` ${RESULT_TEXT[h.result].label}` : ''}
              </Text>
            </View>
          ))}
        </View>
      )}
      {!!status && (
        <Text style={{ color: active ? '#1c1917' : '#fde68a', fontSize: 11, fontWeight: '700' }} numberOfLines={1}>
          {status}
        </Text>
      )}
    </View>
  );
}

/**
 * Tavolo del Blackjack online: la propria parte è quella del tavolo da soli (banco, le proprie mani, puntata e
 * comandi), con sopra gli altri posti. Lo stato arriva già ruotato: il posto 0 sono io.
 */
export function BlackjackOnlineTable({
  state: s,
  names,
  onAct,
}: {
  state: BlackjackTableState;
  names: string[];
  onAct: (a: BjAction) => Promise<string | null>;
}) {
  const me = s.seats[0];
  const myTurn = s.phase === 'playing' && s.turn === 0;
  // la mia parte, come una partita da soli
  const mine: BlackjackState = {
    kind: 'blackjack',
    game: 'blackjack',
    numPlayers: 1,
    phase: s.phase,
    rules: s.rules,
    chips: me.chips,
    bet: me.bet,
    shoe: s.shoe,
    shoeSize: s.shoeSize,
    shoeNo: s.shoeNo,
    reshuffled: s.reshuffled,
    dealer: s.dealer,
    holeHidden: s.holeHidden,
    hands: me.hands,
    active: me.active,
    insurance: 0,
    lastRound:
      s.lastRound && me.lastNet !== null
        ? { net: me.lastNet, dealerTotal: s.lastRound.dealerTotal, dealerBlackjack: s.lastRound.dealerBlackjack, dealerBust: s.lastRound.dealerBust, insurancePayout: null }
        : null,
    cashedOut: false,
    handNo: s.handNo,
    scores: [me.chips],
    target: s.target,
    seed: 0,
    startChips: s.startChips,
    betMin: s.betMin,
    betMax: s.betMax,
  };

  let waiting: string | null = null;
  if (s.phase === 'betting' && me.out) waiting = 'Sei senza fiches: guardi come va a finire';
  else if (s.phase === 'betting' && me.betPlaced) {
    const missing = s.seats.map((x, i) => (!x.out && !x.betPlaced ? names[i] : null)).filter(Boolean);
    waiting = `Hai puntato ${me.bet}: aspettiamo ${missing.join(', ')}…`;
  } else if (s.phase === 'playing' && !myTurn) waiting = `Tocca a ${names[s.turn] ?? '…'}`;
  else if (s.phase === 'dealer') waiting = 'Il banco gioca…';

  const others = (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {s.seats.slice(1).map((x, i) => (
          <SeatBox key={i + 1} seat={x} name={names[i + 1]} active={s.phase === 'playing' && s.turn === i + 1} s={s} />
        ))}
      </View>
      <AppText className="text-center text-[11px] text-white/70">
        Mano {Math.max(1, s.handNo)} di {BJ_TABLE_MAX_ROUNDS} · vince chi arriva a {s.target.toLocaleString('it-IT')} fiches
      </AppText>
    </View>
  );

  return <BlackjackTable state={mine} onAct={onAct} others={others} waiting={waiting} />;
}
