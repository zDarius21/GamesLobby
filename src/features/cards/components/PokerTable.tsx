import { useEffect, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { AppText } from '@/ui/components';
import { seatNames } from '../catalog';
import { minRaiseTo, PokerAction, PokerState, potSize, toCall } from '../engine/poker';
import type { MoveHandler } from './Scala40Table';
import { FlipIn, FlyIn, FROM_DECK_TO_HAND, Leave, Vec } from './CardMotion';
import { CARD_RATIO } from './PlayingCard';
import { FrenchCard } from './FrenchCard';

const STREET_LABELS = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River' } as const;

/**
 * Posti degli avversari come negli altri giochi a quattro: 1 a sinistra, 2 in alto, 3 a destra
 * (si gioca in senso orario partendo da te, in basso).
 * Vettore dal posto verso il centro del tavolo (per la distribuzione e la raccolta delle carte).
 */
const TO_CENTER: Record<number, Vec> = {
  0: { x: 0, y: -200 },
  1: { x: 140, y: 10 },
  2: { x: 0, y: 150 },
  3: { x: -140, y: 10 },
};
/** Larghezza delle colonne degli avversari ai lati. */
const SIDE_W = 66;
/** Le carte comuni escono verso il mazzo (in alto). */
const BOARD_OUT: Vec = { x: 0, y: -90 };

/**
 * Posto di un avversario. `side`: colonna stretta ai lati (carte sopra, nome sotto);
 * altrimenti in alto, con le carte accanto al nome per occupare poco in altezza.
 */
function Seat({ s, i, name, side }: { s: PokerState; i: number; name: string; side?: boolean }) {
  const p = s.players[i];
  const active = s.phase === 'betting' && s.turn === i;
  const shown = s.phase !== 'betting' ? s.lastHand?.shown.find((x) => x.player === i) : undefined;
  const action = p.folded && !p.out ? 'Lascia' : p.bet ? `${p.lastAction ?? ''} · ${p.bet}` : (p.lastAction ?? '');
  const cards = (
    <View className="h-12 flex-row items-end">
      {p.out ? null : shown ? (
        shown.hole.map((c, k) => (
          <Leave key={c} to={TO_CENTER[i]} delay={k * 60} style={{ marginLeft: k ? -6 : 0 }}>
            <FrenchCard card={c} width={30} />
          </Leave>
        ))
      ) : (
        [0, 1].map((k) => (
          <FlyIn
            key={`${s.handNo}-${k}`}
            from={TO_CENTER[i]}
            delay={k * 160}
            spin={false}
            exitTo={TO_CENTER[i]}
            exitDelay={k * 60}
            style={{ marginLeft: k ? -12 : 0 }}
          >
            <FrenchCard faceDown width={28} />
          </FlyIn>
        ))
      )}
    </View>
  );
  const label = (
    <View
      className={`items-center rounded-2xl px-1.5 py-1 ${active ? 'bg-amber-400' : 'bg-black/30'}`}
      style={side ? { width: SIDE_W } : { minWidth: 96 }}
    >
      <View className="flex-row items-center gap-1">
        {s.dealer === i && <DealerButton />}
        <AppText className={`shrink text-xs font-bold ${active ? 'text-black' : 'text-white'}`} numberOfLines={1}>
          {name}
        </AppText>
      </View>
      <AppText className={`text-[11px] tabular-nums ${active ? 'text-black' : 'text-white/85'}`} numberOfLines={1}>
        {p.out ? 'Eliminato' : `${p.chips} fiches`}
      </AppText>
    </View>
  );
  const actionText = (
    <AppText
      className="h-4 text-center text-[11px] font-semibold text-amber-200"
      numberOfLines={1}
      style={side ? { width: SIDE_W } : undefined}
    >
      {action}
    </AppText>
  );
  const dim = p.folded || p.out ? 'opacity-50' : '';
  if (side) {
    return (
      <View className={`items-center gap-1 ${dim}`} style={{ width: SIDE_W }}>
        {cards}
        {label}
        {actionText}
      </View>
    );
  }
  return (
    <View className={`items-center ${dim}`}>
      <View className="flex-row items-center gap-2">
        {cards}
        {label}
      </View>
      {actionText}
    </View>
  );
}

function DealerButton() {
  return (
    <View className="h-4 w-4 items-center justify-center rounded-full bg-white">
      <AppText className="text-[9px] font-black text-black">D</AppText>
    </View>
  );
}

export function PokerTable({
  state: s,
  onMove,
  names = seatNames('texas'),
}: {
  state: PokerState;
  onMove: MoveHandler;
  names?: string[];
}) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const me = s.players[0];
  const myTurn = s.phase === 'betting' && s.turn === 0;
  const call = myTurn ? toCall(s, 0) : 0;
  const pot = potSize(s);
  const maxTo = me.bet + me.chips;
  const minTo = Math.min(minRaiseTo(s), maxTo);
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(minTo);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRaising(false);
    setError(null);
  }, [s.turn, s.street, s.handNo]);

  const run = async (a: PokerAction) => {
    const err = await onMove({ kind: 'poker', action: a });
    setError(err);
    if (!err) setRaising(false);
  };

  const clamp = (v: number) => Math.max(minTo, Math.min(maxTo, Math.round(v / 5) * 5));
  const startRaise = () => {
    setAmount(clamp(Math.max(minTo, s.currentBet + pot * 0.5)));
    setRaising(true);
  };

  let status = '';
  if (error) status = error;
  else if (myTurn) status = call > 0 ? `Tocca a te: ${call} per vedere` : 'Tocca a te';
  else if (me.folded) status = 'Hai lasciato questa mano';
  else if (me.allIn) status = 'Sei all-in';
  else if (s.phase === 'betting') status = `Tocca a ${names[s.turn]}…`;

  const shownMine = s.phase !== 'betting' && s.lastHand?.shown.find((x) => x.player === 0);

  // Le carte si adattano allo schermo: le comuni occupano lo spazio tra i due avversari ai lati
  // (senza sovrapporsi), la tua mano si rimpicciolisce sugli schermi bassi e mentre scegli il rilancio.
  const avail = Math.min(screenW, 520) - 24;
  const short = screenH < 760;
  const cardGap = 5;
  // spazio tra i due avversari ai lati
  const middle = avail - 2 * SIDE_W - 2 * 6;
  const boardW = Math.floor(Math.min(58, (middle - 4 * cardGap) / 5));
  const holeW = raising ? (short ? 50 : 58) : short ? 60 : 70;

  return (
    <View className="w-full flex-1">
      {/* avversario di fronte */}
      <View className="items-center pt-1">
        <Seat s={s} i={2} name={names[2]} />
      </View>

      {/* avversari ai lati e, in mezzo, carte comuni e piatto */}
      <View className="flex-1 flex-row items-center justify-between" style={{ gap: 6 }}>
        <Seat s={s} i={1} name={names[1]} side />
        <View className="flex-1 items-center justify-center gap-2">
          <View className="flex-row" style={{ gap: cardGap }}>
            {[0, 1, 2, 3, 4].map((k) =>
              s.board[k] ? (
                <FlipIn key={s.board[k]} delay={(k < 3 ? k : 0) * 140} exitTo={BOARD_OUT} exitDelay={k * 50}>
                  <FrenchCard card={s.board[k]} width={boardW} />
                </FlipIn>
              ) : (
                <View
                  key={k}
                  style={{ width: boardW, height: Math.round(boardW * CARD_RATIO), borderRadius: Math.max(4, boardW * 0.1) }}
                  className="border border-white/25"
                />
              ),
            )}
          </View>
          <View className="items-center rounded-full bg-black/30 px-4 py-1">
            <AppText className="text-sm font-bold text-white">Piatto {pot}</AppText>
            <AppText className="text-[11px] text-white/80">
              {STREET_LABELS[s.street]} · bui {s.smallBlind}/{s.bigBlind}
            </AppText>
          </View>
        </View>
        <Seat s={s} i={3} name={names[3]} side />
      </View>

      {/* la tua mano */}
      <View className="items-center gap-1.5">
        <View className="flex-row gap-2">
          {me.hole.map((c, k) => (
            <FlyIn key={`${s.handNo}-${c}`} from={FROM_DECK_TO_HAND} delay={k * 160} exitTo={TO_CENTER[0]} exitDelay={k * 60}>
              <FrenchCard card={c} width={holeW} dimmed={me.folded} />
            </FlyIn>
          ))}
        </View>
        <View className={`flex-row items-center gap-2 rounded-full px-3 py-1 ${myTurn ? 'bg-amber-400' : 'bg-black/30'}`}>
          {s.dealer === 0 && <DealerButton />}
          <AppText className={`text-sm font-bold ${myTurn ? 'text-black' : 'text-white'}`} numberOfLines={1}>
            Tu · {me.chips} fiches{me.bet ? ` · puntata ${me.bet}` : ''}
            {shownMine ? ` · ${shownMine.hand}` : ''}
          </AppText>
        </View>
      </View>

      <AppText className="py-1.5 text-center text-sm font-semibold text-white/90" numberOfLines={2}>
        {status}
      </AppText>

      {myTurn &&
        (raising ? (
          <View className="gap-2 pb-1">
            <View className="flex-row items-center gap-2">
              <PokerButton label="−" color="#334155" square onPress={() => setAmount((a) => clamp(a - s.bigBlind))} />
              <View className="flex-1 items-center">
                <AppText className="text-2xl font-bold tabular-nums text-white">{amount}</AppText>
                <AppText className="text-xs text-white/80">{amount >= maxTo ? 'All-in' : 'Rilancia a'}</AppText>
              </View>
              <PokerButton label="+" color="#334155" square onPress={() => setAmount((a) => clamp(a + s.bigBlind))} />
            </View>
            <View className="flex-row gap-2">
              <PokerButton label="Min" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(minTo)} />
              <PokerButton label="½ piatto" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(clamp(s.currentBet + pot / 2))} />
              <PokerButton label="Piatto" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(clamp(s.currentBet + pot))} />
              <PokerButton label="All-in" color="rgba(0,0,0,0.35)" small onPress={() => setAmount(maxTo)} />
            </View>
            <View className="flex-row gap-2">
              <PokerButton label="Annulla" color="#475569" onPress={() => setRaising(false)} />
              <PokerButton
                label={amount >= maxTo ? `All-in ${amount}` : `Rilancia a ${amount}`}
                color="#b45309"
                onPress={() => run({ type: 'raise', to: amount })}
              />
            </View>
          </View>
        ) : (
          <View className="flex-row gap-2 pb-1">
            <PokerButton label="Lascia" color="#b91c1c" onPress={() => run({ type: 'fold' })} />
            <PokerButton
              label={call > 0 ? (call >= me.chips ? 'All-in' : 'Vedi') : 'Passa'}
              sub={call > 0 ? String(Math.min(call, me.chips)) : undefined}
              color="#1d4ed8"
              onPress={() => run(call > 0 ? { type: 'call' } : { type: 'check' })}
            />
            {maxTo > s.currentBet && (
              <PokerButton label={s.currentBet ? 'Rilancia' : 'Punta'} color="#b45309" onPress={startRaise} />
            )}
          </View>
        ))}
    </View>
  );
}

/** Pulsante del poker: alto abbastanza per il dito, la scritta si rimpicciolisce se non ci sta. */
function PokerButton({
  label,
  sub,
  color,
  onPress,
  small,
  square,
}: {
  label: string;
  sub?: string;
  color: string;
  onPress: () => void;
  small?: boolean;
  square?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label} ${sub}` : label}
      onPress={onPress}
      style={{
        flex: square ? undefined : 1,
        width: square ? 56 : undefined,
        minHeight: small ? 44 : 56,
        borderRadius: 16,
        backgroundColor: color,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.18)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 6,
      }}
      className="active:opacity-80"
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={{ color: '#fff', fontWeight: '800', fontSize: square ? 26 : small ? 15 : 17 }}
      >
        {label}
      </Text>
      {sub && (
        <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '700', fontSize: 13 }}>
          {sub}
        </Text>
      )}
    </Pressable>
  );
}
