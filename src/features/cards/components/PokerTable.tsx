import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { seatNames } from '../catalog';
import { minRaiseTo, PokerAction, PokerState, potSize, toCall } from '../engine/poker';
import type { MoveHandler } from './Scala40Table';
import { FlipIn, FlyIn, FROM_DECK_TO_HAND, Leave, Vec } from './CardMotion';
import { FrenchCard } from './FrenchCard';


const STREET_LABELS = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River' } as const;

/** A fine mano le carte di ogni posto vengono raccolte verso il centro del tavolo. */
const TO_CENTER: Record<number, Vec> = {
  0: { x: 0, y: -180 },
  1: { x: 130, y: 0 },
  2: { x: 0, y: 150 },
  3: { x: -130, y: 0 },
};
/** Le carte comuni escono verso il mazzo (in alto). */
const BOARD_OUT: Vec = { x: 0, y: -90 };

function Seat({ s, i, name }: { s: PokerState; i: number; name: string }) {
  const p = s.players[i];
  const active = s.phase === 'betting' && s.turn === i;
  const shown = s.phase !== 'betting' ? s.lastHand?.shown.find((x) => x.player === i) : undefined;
  return (
    <View className={`items-center gap-1 ${p.folded || p.out ? 'opacity-50' : ''}`}>
      <View className="flex-row">
        {p.out ? null : shown ? (
          shown.hole.map((c, k) => (
            <Leave key={c} to={TO_CENTER[i]} delay={k * 60} style={{ marginLeft: k ? -8 : 0 }}>
              <FrenchCard card={c} width={30} />
            </Leave>
          ))
        ) : (
          [0, 1].map((k) => (
            <FlyIn
              key={`${s.handNo}-${k}`}
              from={{ x: 0, y: 120 }}
              delay={k * 160}
              spin={false}
              exitTo={TO_CENTER[i]}
              exitDelay={k * 60}
              style={{ marginLeft: k ? -10 : 0 }}
            >
              <FrenchCard faceDown width={26} />
            </FlyIn>
          ))
        )}
      </View>
      <View className={`items-center rounded-2xl px-2.5 py-1 ${active ? 'bg-amber-400' : 'bg-black/30'}`}>
        <View className="flex-row items-center gap-1">
          {s.dealer === i && (
            <View className="h-4 w-4 items-center justify-center rounded-full bg-white">
              <AppText className="text-[9px] font-black text-black">D</AppText>
            </View>
          )}
          <AppText className={`text-xs font-bold ${active ? 'text-black' : 'text-white'}`}>{name}</AppText>
        </View>
        <AppText className={`text-[11px] tabular-nums ${active ? 'text-black' : 'text-white/85'}`}>
          {p.out ? 'Eliminato' : `${p.chips} fiches`}
        </AppText>
      </View>
      <AppText className="h-4 text-[11px] font-semibold text-amber-200" numberOfLines={1}>
        {p.folded && !p.out ? 'Lascia' : p.bet ? `${p.lastAction ?? ''} · ${p.bet}` : (p.lastAction ?? '')}
      </AppText>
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

  return (
    <View className="flex-1">
      <View className="flex-1 justify-between py-3">
        <View className="items-center">
          <Seat s={s} i={2} name={names[2]} />
        </View>
        <View className="flex-row items-center justify-between px-2">
          <Seat s={s} i={1} name={names[1]} />
          <View className="flex-1 items-center gap-2 px-1">
            <View className="flex-row gap-1">
              {[0, 1, 2, 3, 4].map((k) =>
                s.board[k] ? (
                  <FlipIn key={s.board[k]} delay={(k < 3 ? k : 0) * 140} exitTo={BOARD_OUT} exitDelay={k * 50}>
                    <FrenchCard card={s.board[k]} width={32} />
                  </FlipIn>
                ) : (
                  <View key={k} style={{ width: 32, height: 50 }} className="rounded-md border border-white/25" />
                ),
              )}
            </View>
            <View className="items-center rounded-full bg-black/30 px-3 py-1">
              <AppText className="text-xs font-bold text-white">Piatto {pot}</AppText>
              <AppText className="text-[10px] text-white/80">
                {STREET_LABELS[s.street]} · bui {s.smallBlind}/{s.bigBlind}
              </AppText>
            </View>
          </View>
          <Seat s={s} i={3} name={names[3]} />
        </View>
        <View className="items-center gap-1">
          <View className="flex-row gap-2">
            {me.hole.map((c) => (
              <FlyIn
                key={`${s.handNo}-${c}`}
                from={FROM_DECK_TO_HAND}
                delay={me.hole.indexOf(c) * 160}
                exitTo={TO_CENTER[0]}
                exitDelay={me.hole.indexOf(c) * 60}
              >
                <FrenchCard card={c} width={62} dimmed={me.folded} />
              </FlyIn>
            ))}
          </View>
          <View className={`flex-row items-center gap-2 rounded-full px-3 py-1 ${myTurn ? 'bg-amber-400' : 'bg-black/30'}`}>
            {s.dealer === 0 && (
              <View className="h-4 w-4 items-center justify-center rounded-full bg-white">
                <AppText className="text-[9px] font-black text-black">D</AppText>
              </View>
            )}
            <AppText className={`text-xs font-bold ${myTurn ? 'text-black' : 'text-white'}`}>
              Tu · {me.chips} fiches{me.bet ? ` · puntata ${me.bet}` : ''}
              {shownMine ? ` · ${shownMine.hand}` : ''}
            </AppText>
          </View>
        </View>
      </View>

      <AppText className="py-2 text-center text-sm font-semibold text-white/90">
        {status}
      </AppText>

      {myTurn &&
        (raising ? (
          <View className="gap-2 pb-1">
            <View className="flex-row items-center gap-2">
              <Button title="−" variant="secondary" onPress={() => setAmount((a) => clamp(a - s.bigBlind))} className="min-h-11 w-14 px-0" />
              <View className="flex-1 items-center">
                <AppText className="text-2xl font-bold tabular-nums text-white">{amount}</AppText>
                <AppText className="text-xs text-white/80">{amount >= maxTo ? 'All-in' : 'Rilancia a'}</AppText>
              </View>
              <Button title="+" variant="secondary" onPress={() => setAmount((a) => clamp(a + s.bigBlind))} className="min-h-11 w-14 px-0" />
            </View>
            <View className="flex-row gap-2">
              <Button title="Min" variant="secondary" onPress={() => setAmount(minTo)} className="min-h-10 flex-1 px-1" />
              <Button title="½ piatto" variant="secondary" onPress={() => setAmount(clamp(s.currentBet + pot / 2))} className="min-h-10 flex-1 px-1" />
              <Button title="Piatto" variant="secondary" onPress={() => setAmount(clamp(s.currentBet + pot))} className="min-h-10 flex-1 px-1" />
              <Button title="All-in" variant="secondary" onPress={() => setAmount(maxTo)} className="min-h-10 flex-1 px-1" />
            </View>
            <View className="flex-row gap-2">
              <Button title="Annulla" variant="secondary" onPress={() => setRaising(false)} className="min-h-12 flex-1" />
              <Button title="Conferma" onPress={() => run({ type: 'raise', to: amount })} className="min-h-12 flex-1" />
            </View>
          </View>
        ) : (
          <View className="flex-row gap-2 pb-1">
            <Button title="Lascia" variant="danger" onPress={() => run({ type: 'fold' })} className="min-h-12 flex-1 px-2" />
            <Button
              title={call > 0 ? (call >= me.chips ? `All-in ${call}` : `Vedi ${call}`) : 'Passa'}
              variant="secondary"
              onPress={() => run(call > 0 ? { type: 'call' } : { type: 'check' })}
              className="min-h-12 flex-1 px-2"
            />
            {maxTo > s.currentBet && (
              <Button title={s.currentBet ? 'Rilancia' : 'Punta'} onPress={startRaise} className="min-h-12 flex-1 px-2" />
            )}
          </View>
        ))}
    </View>
  );
}
