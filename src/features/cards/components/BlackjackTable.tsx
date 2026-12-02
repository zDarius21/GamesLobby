import { ReactNode, useEffect, useState } from 'react';
import { Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { AppText } from '@/ui/components';
import {
  basicStrategy,
  BJ_BET_STEP,
  BJ_CHIP_VALUES,
  BjAction,
  BjAdvice,
  BjHand,
  BjResult,
  BlackjackState,
  canDouble,
  canInsure,
  canSplit,
  canSurrender,
  handTotal,
  maxBet,
  minBet,
} from '../engine/blackjack';
import type { FCard } from '../engine/french';
import { FlipIn, FlyIn } from './CardMotion';
import { FrenchCard } from './FrenchCard';

const GOLD = '#e9c46a';
const GOLD_SOFT = 'rgba(233,196,106,0.55)';
const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: undefined });

/** Da dove arrivano le carte: il sabot, in alto a destra. */
const FROM_SHOE_DEALER = { x: 150, y: -30 };
const FROM_SHOE_PLAYER = { x: 150, y: -300 };

/**
 * Tavolo del Blackjack: banco in alto, arco dorato con le scritte del casinò, mani del giocatore
 * con le fiches puntate, e in basso i comandi della fase in corso.
 */
export function BlackjackTable({
  state: s,
  onAct,
  others,
  waiting,
}: {
  state: BlackjackState;
  /** Restituisce il messaggio d'errore se la mossa non è valida. */
  onAct: (a: BjAction) => string | null | Promise<string | null>;
  /** Online: gli altri posti del tavolo, sotto l'arco. */
  others?: ReactNode;
  /** Online: messaggio al posto dei comandi quando non tocca a me (es. "Tocca a @marco"). */
  waiting?: string | null;
}) {
  const { width: screenW } = useWindowDimensions();
  const [error, setError] = useState<string | null>(null);
  const act = async (a: BjAction) => setError(await onAct(a));
  useEffect(() => setError(null), [s.phase, s.handNo]);

  const advice: BjAdvice | null = s.rules.hints ? basicStrategy(s) : null;
  const inRound = s.phase === 'insurance' || s.phase === 'playing' || s.phase === 'dealer';
  const showCards = s.hands.length > 0;

  return (
    <View className="w-full flex-1">
      {/* ---------- Banco ---------- */}
      <View className="items-center pt-1" style={{ minHeight: 150 }}>
        <Shoe s={s} />
        <DealerCards s={s} />
      </View>

      {/* ---------- Panno: arco con le scritte ---------- */}
      <FeltArc width={Math.min(screenW, 520) - 24} hitSoft17={s.rules.hitSoft17} />
      {others}

      {/* ---------- Giocatore ---------- */}
      <View className="flex-1 items-center justify-center">
        {showCards ? (
          <View className="flex-row items-end justify-center gap-3">
            {s.hands.map((h, i) => (
              <HandView
                key={`${s.handNo}-${i}`}
                hand={h}
                handNo={s.handNo}
                active={s.phase === 'playing' && s.active === i && s.hands.length > 1}
                compact={s.hands.length > 2}
                showResult={s.phase === 'betting' || s.phase === 'gameOver'}
              />
            ))}
          </View>
        ) : null}
        {s.phase === 'betting' && !showCards && <View style={{ height: 40 }} />}
      </View>

      {/* ---------- Messaggio ---------- */}
      {waiting ? (
        <View className="items-center py-2">
          <AppText className="text-center text-sm font-semibold text-white/90">{error ?? waiting}</AppText>
        </View>
      ) : (
        <StatusText s={s} advice={advice} error={error} />
      )}

      {/* ---------- Comandi ---------- */}
      {!waiting && <View className="pb-1">
        {s.phase === 'betting' && <BettingControls s={s} onDeal={(bet) => act({ type: 'deal', bet })} />}
        {s.phase === 'insurance' && (
          <View className="flex-row gap-2">
            <ActionButton
              label={`Assicura (${s.hands[0].bet / 2})`}
              color="#1d4ed8"
              disabled={!canInsure(s)}
              onPress={() => act({ type: 'insurance', take: true })}
            />
            <ActionButton
              label="No, grazie"
              color="#334155"
              hinted={s.rules.hints}
              onPress={() => act({ type: 'insurance', take: false })}
            />
          </View>
        )}
        {s.phase === 'playing' && (
          <View className="gap-2">
            <View className="flex-row gap-2">
              <ActionButton label="Carta" sub="chiedi" color="#15803d" hinted={advice === 'hit'} onPress={() => act({ type: 'hit' })} />
              <ActionButton label="Stai" sub="basta così" color="#b91c1c" hinted={advice === 'stand'} onPress={() => act({ type: 'stand' })} />
            </View>
            <View className="flex-row gap-2">
              <ActionButton
                label="Raddoppia"
                sub="+1 carta"
                color="#b45309"
                small
                disabled={!canDouble(s)}
                hinted={advice === 'double'}
                onPress={() => act({ type: 'double' })}
              />
              <ActionButton
                label="Dividi"
                sub="2 mani"
                color="#0369a1"
                small
                disabled={!canSplit(s)}
                hinted={advice === 'split'}
                onPress={() => act({ type: 'split' })}
              />
              <ActionButton
                label="Resa"
                sub="½ puntata"
                color="#475569"
                small
                disabled={!canSurrender(s)}
                hinted={advice === 'surrender'}
                onPress={() => act({ type: 'surrender' })}
              />
            </View>
          </View>
        )}
        {s.phase === 'dealer' && <View style={{ height: inRound ? 52 : 0 }} />}
      </View>}
    </View>
  );
}

// ---------- Banco ----------

function DealerCards({ s }: { s: BlackjackState }) {
  if (s.dealer.length === 0) {
    return (
      <View className="mt-6 items-center">
        <AppText style={{ fontFamily: SERIF, color: GOLD_SOFT, letterSpacing: 4 }} className="text-xs font-bold">
          BANCO
        </AppText>
      </View>
    );
  }
  const visible = s.holeHidden ? [s.dealer[0]] : s.dealer;
  const { total, soft } = handTotal(visible);
  const label = s.holeHidden ? (soft ? `${total - 10} / ${total}` : String(total)) : totalLabel(s.dealer, true);
  const bust = !s.holeHidden && total > 21;
  return (
    <View className="items-center gap-1.5">
      <View className="flex-row items-center gap-2 rounded-full bg-black/35 px-3 py-1">
        <AppText style={{ fontFamily: SERIF, color: GOLD, letterSpacing: 3 }} className="text-[11px] font-bold">
          BANCO
        </AppText>
        <AppText className={`text-sm font-extrabold tabular-nums ${bust ? 'text-red-300' : 'text-white'}`}>
          {bust ? `${total} · sballa` : label}
        </AppText>
      </View>
      <View className="flex-row">
        {s.dealer.map((c, i) => {
          const style = { marginLeft: i ? -30 : 0 };
          if (i === 1 && s.holeHidden) {
            return (
              <FlyIn key={`hole-${s.handNo}`} from={FROM_SHOE_DEALER} delay={450} spin={false} style={style}>
                <FrenchCard faceDown width={60} />
              </FlyIn>
            );
          }
          if (i === 1) {
            // la carta coperta si gira
            return (
              <View key={`rev-${s.handNo}-${c}`} style={style}>
                <FlipIn>
                  <FrenchCard card={c} width={60} />
                </FlipIn>
              </View>
            );
          }
          return (
            <FlyIn key={`${s.handNo}-${c}`} from={FROM_SHOE_DEALER} delay={i === 0 ? 150 : 0} spin={false} style={style}>
              <FrenchCard card={c} width={60} />
            </FlyIn>
          );
        })}
      </View>
    </View>
  );
}

/** Il sabot da cui escono le carte, in alto a destra. */
function Shoe({ s }: { s: BlackjackState }) {
  const left = Math.max(0, s.shoe.length / s.shoeSize);
  return (
    <View className="absolute right-1 top-0 items-center gap-1">
      <View
        style={{
          width: 54,
          height: 46,
          borderRadius: 8,
          backgroundColor: '#1f2937',
          borderWidth: 2,
          borderColor: '#111827',
          transform: [{ rotate: '-8deg' }],
          overflow: 'hidden',
          justifyContent: 'flex-end',
          alignItems: 'flex-start',
          paddingLeft: 4,
          paddingBottom: 3,
        }}
      >
        <View style={{ transform: [{ rotate: '90deg' }], marginBottom: -6 }}>
          <FrenchCard faceDown width={26} />
        </View>
        {/* livello delle carte rimaste */}
        <View style={{ position: 'absolute', right: 4, top: 4, bottom: 4, width: 4, borderRadius: 2, backgroundColor: '#374151' }}>
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${left * 100}%`, borderRadius: 2, backgroundColor: GOLD }} />
        </View>
      </View>
      <AppText className="text-[10px] font-semibold text-white/70">Sabot {s.shoe.length}</AppText>
    </View>
  );
}

// ---------- Panno ----------

/** L'arco dorato del tavolo con le scritte, come nei casinò. */
function FeltArc({ width, hitSoft17 }: { width: number; hitSoft17: boolean }) {
  const d = width * 1.9; // diametro del cerchio di cui si vede solo la parte alta
  const arc = (inset: number, color: string, thick: number) => (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: inset,
        left: (width - (d - inset * 2)) / 2,
        width: d - inset * 2,
        height: d - inset * 2,
        borderRadius: d,
        borderWidth: thick,
        borderColor: color,
      }}
    />
  );
  return (
    <View style={{ width, height: 92, alignSelf: 'center', overflow: 'hidden' }}>
      {arc(0, GOLD, 2)}
      {arc(26, GOLD_SOFT, 1)}
      {arc(30, GOLD_SOFT, 1)}
      <View className="items-center" style={{ paddingTop: 8 }}>
        <Text style={{ fontFamily: SERIF, color: GOLD, fontWeight: '800', letterSpacing: 3, fontSize: 13 }}>
          IL BLACKJACK PAGA 3 A 2
        </Text>
        <Text style={{ fontFamily: SERIF, color: GOLD_SOFT, fontWeight: '700', letterSpacing: 2, fontSize: 9, marginTop: 9 }}>
          ASSICURAZIONE PAGA 2 A 1
        </Text>
        <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 10, marginTop: 10, letterSpacing: 0.5 }}>
          {hitSoft17 ? 'Il banco chiede fino a 16 e sul 17 soft' : 'Il banco chiede fino a 16 e sta su tutti i 17'}
        </Text>
      </View>
    </View>
  );
}

// ---------- Giocatore ----------

function totalLabel(cards: FCard[], final: boolean): string {
  const { total, soft } = handTotal(cards);
  if (cards.length === 2 && total === 21) return 'Blackjack';
  if (soft && total < 21 && !final) return `${total - 10} / ${total}`;
  return String(total);
}

const RESULT: Record<BjResult, { label: string; bg: string }> = {
  blackjack: { label: 'BLACKJACK', bg: '#ca8a04' },
  win: { label: 'VINCI', bg: '#15803d' },
  push: { label: 'PAREGGIO', bg: '#475569' },
  lose: { label: 'PERDI', bg: '#b91c1c' },
  bust: { label: 'SBALLATO', bg: '#b91c1c' },
  surrender: { label: 'RESA', bg: '#475569' },
};

function HandView({
  hand,
  handNo,
  active,
  compact,
  showResult,
}: {
  hand: BjHand;
  handNo: number;
  active: boolean;
  compact: boolean;
  showResult: boolean;
}) {
  const w = compact ? 46 : 60;
  const { total } = handTotal(hand.cards);
  const bust = total > 21;
  const res = showResult && hand.result ? RESULT[hand.result] : null;
  const gain = hand.payout - hand.bet;
  return (
    <View className="items-center gap-1.5">
      {/* totale */}
      <View className={`rounded-full px-2.5 py-0.5 ${bust ? 'bg-red-700' : active ? 'bg-amber-400' : 'bg-black/40'}`}>
        <AppText className={`text-sm font-extrabold tabular-nums ${active ? 'text-black' : 'text-white'}`}>
          {hand.fromSplit && hand.cards.length === 2 && total === 21 ? '21' : totalLabel(hand.cards, hand.done)}
        </AppText>
      </View>
      {/* carte: leggermente a scaletta, come sul tavolo */}
      <View
        style={{
          flexDirection: 'row',
          padding: 4,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: active ? '#fde68a' : 'transparent',
        }}
      >
        {hand.cards.map((c, i) => (
          <FlyIn
            key={`${handNo}-${c}`}
            from={FROM_SHOE_PLAYER}
            delay={i === 0 ? 0 : i === 1 && hand.cards.length === 2 && !hand.fromSplit ? 300 : 0}
            spin={false}
            style={{ marginLeft: i ? -w * 0.55 : 0, marginTop: i * (compact ? 6 : 9) }}
          >
            <FrenchCard card={c} width={w} dimmed={bust || hand.surrendered} />
          </FlyIn>
        ))}
      </View>
      {/* puntata */}
      <ChipStack amount={hand.bet} size={compact ? 26 : 30} />
      {res && (
        <View className="rounded-full px-2.5 py-0.5" style={{ backgroundColor: res.bg }}>
          <AppText className="text-[11px] font-extrabold text-white">
            {res.label}
            {gain > 0 ? ` +${gain}` : gain < 0 && hand.result !== 'bust' && hand.result !== 'lose' ? ` ${gain}` : ''}
          </AppText>
        </View>
      )}
    </View>
  );
}

// ---------- Fiches ----------

const CHIP_COLORS: Record<number, { bg: string; edge: string }> = {
  10: { bg: '#2563eb', edge: '#1e3a8a' },
  50: { bg: '#dc2626', edge: '#7f1d1d' },
  100: { bg: '#18181b', edge: '#000000' },
  500: { bg: '#7c3aed', edge: '#4c1d95' },
  1000: { bg: '#ca8a04', edge: '#713f12' },
  5000: { bg: '#0f766e', edge: '#134e4a' },
  10000: { bg: '#be185d', edge: '#831843' },
};
/** Dalla più grande, per comporre le pile. */
const CHIP_VALUES = [...BJ_CHIP_VALUES].reverse();
/** Scritta sulla fiche: 1K, 5K, 10K per le più grandi. */
const chipLabel = (v: number) => (v >= 1000 ? `${v / 1000}K` : String(v));

/** Una fiche da casinò: bordo con le tacche bianche e anello interno col valore. */
export function Chip({ value, size = 44 }: { value: number; size?: number }) {
  const c = CHIP_COLORS[value] ?? CHIP_COLORS[10];
  const spot = size * 0.16;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c.bg,
        borderWidth: Math.max(1, size * 0.04),
        borderColor: c.edge,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {[0, 60, 120].map((a) => (
        <View
          key={a}
          pointerEvents="none"
          style={{ position: 'absolute', width: size, height: size, transform: [{ rotate: `${a}deg` }] }}
        >
          <View style={{ position: 'absolute', top: 0, left: size / 2 - spot / 2 - 1, width: spot, height: spot * 0.9, backgroundColor: '#fff', borderRadius: 1 }} />
          <View style={{ position: 'absolute', bottom: 0, left: size / 2 - spot / 2 - 1, width: spot, height: spot * 0.9, backgroundColor: '#fff', borderRadius: 1 }} />
        </View>
      ))}
      <View
        style={{
          width: size * 0.62,
          height: size * 0.62,
          borderRadius: size,
          borderWidth: 1.5,
          borderColor: 'rgba(255,255,255,0.85)',
          borderStyle: 'dashed',
          backgroundColor: c.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: size * (chipLabel(value).length >= 3 ? 0.24 : 0.28) }}>{chipLabel(value)}</Text>
      </View>
    </View>
  );
}

/** Pila di fiches che rappresenta una cifra (le più grandi in basso). */
function ChipStack({ amount, size = 30 }: { amount: number; size?: number }) {
  const chips: number[] = [];
  let rest = amount;
  for (const v of CHIP_VALUES) {
    while (rest >= v && chips.length < 9) {
      chips.push(v);
      rest -= v;
    }
  }
  const step = size * 0.14;
  return (
    <View className="items-center">
      <View style={{ width: size, height: size + step * Math.max(0, chips.length - 1) }}>
        {chips.map((v, i) => (
          <View key={i} style={{ position: 'absolute', bottom: i * step, left: 0 }}>
            <Chip value={v} size={size} />
          </View>
        ))}
      </View>
      <AppText className="text-xs font-bold tabular-nums text-white">{amount}</AppText>
    </View>
  );
}

// ---------- Comandi ----------

function BettingControls({ s, onDeal }: { s: BlackjackState; onDeal: (bet: number) => void }) {
  const max = maxBet(s);
  const min = minBet(s);
  // fiches da toccare: le quattro più piccole tra la puntata minima e il limite del tavolo
  const values = BJ_CHIP_VALUES.filter((v) => v >= min && v <= Math.max(min, max)).slice(0, 4);
  const [bet, setBet] = useState(Math.min(s.bet, max));
  useEffect(() => setBet(Math.min(s.bet, max)), [s.bet, s.handNo, max]);
  const add = (v: number) => setBet((b) => Math.min(max, b + v));
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-center gap-4">
        {/* cerchio della puntata */}
        <View
          style={{
            width: 86,
            height: 86,
            borderRadius: 43,
            borderWidth: 2,
            borderColor: GOLD,
            borderStyle: 'dashed',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0,0,0,0.18)',
          }}
        >
          {bet > 0 ? <ChipStack amount={bet} size={30} /> : <AppText className="text-xs text-white/60">Punta</AppText>}
        </View>
        <View className="gap-1">
          <AppText className="text-xs text-white/70">Puntata da {min} a {max}</AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Azzera la puntata"
            onPress={() => setBet(0)}
            className="self-start rounded-full bg-black/30 px-3 py-1.5 active:opacity-70"
          >
            <AppText className="text-xs font-semibold text-white">Azzera</AppText>
          </Pressable>
        </View>
      </View>
      <View className="flex-row justify-center gap-3">
        {values.map((v) => {
          const disabled = bet + v > max && bet >= max;
          return (
            <Pressable
              key={v}
              accessibilityRole="button"
              accessibilityLabel={`Aggiungi una fiche da ${v}`}
              onPress={() => add(v)}
              disabled={disabled}
              style={{ opacity: disabled ? 0.35 : 1 }}
              className="active:scale-95"
            >
              <Chip value={v} size={50} />
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Distribuisci con puntata ${bet}`}
        onPress={() => onDeal(bet)}
        disabled={bet < min || bet % BJ_BET_STEP !== 0}
        style={{
          backgroundColor: GOLD,
          opacity: bet < min ? 0.45 : 1,
          borderRadius: 18,
          minHeight: 52,
          alignItems: 'center',
          justifyContent: 'center',
        }}
        className="active:opacity-80"
      >
        <Text style={{ fontFamily: SERIF, color: '#1c1917', fontWeight: '800', fontSize: 17, letterSpacing: 1 }}>
          Distribuisci · {bet}
        </Text>
      </Pressable>
    </View>
  );
}

function ActionButton({
  label,
  sub,
  color,
  onPress,
  disabled,
  hinted,
  small,
}: {
  label: string;
  sub?: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  hinted?: boolean;
  small?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hinted ? `${label} (consigliato)` : label}
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: 1,
        minHeight: small ? 48 : 56,
        borderRadius: 16,
        backgroundColor: color,
        opacity: disabled ? 0.35 : 1,
        borderWidth: hinted ? 3 : 1,
        borderColor: hinted ? '#fde68a' : 'rgba(255,255,255,0.15)',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      className="active:opacity-80"
    >
      <AppText className={`${small ? 'text-sm' : 'text-base'} font-extrabold text-white`}>{label}</AppText>
      {sub && <AppText className="text-[10px] text-white/75">{sub}</AppText>}
    </Pressable>
  );
}

const ADVICE_LABEL: Record<BjAdvice, string> = {
  hit: 'chiedi carta',
  stand: 'stai',
  double: 'raddoppia',
  split: 'dividi',
  surrender: 'arrenditi',
};

function StatusText({ s, advice, error }: { s: BlackjackState; advice: BjAdvice | null; error: string | null }) {
  let text = '';
  let tone = 'text-white/90';
  if (error) {
    text = error;
    tone = 'text-amber-200';
  } else if (s.phase === 'insurance') {
    text = s.rules.hints
      ? "Il banco mostra un asso: assicurazione? (consiglio: no, non conviene)"
      : "Il banco mostra un asso: vuoi l'assicurazione?";
  } else if (s.phase === 'playing') {
    const multi = s.hands.length > 1 ? `Mano ${s.active + 1} di ${s.hands.length}: ` : '';
    text = `${multi}${advice ? `consiglio: ${ADVICE_LABEL[advice]}` : 'tocca a te'}`;
  } else if (s.phase === 'dealer') {
    text = 'Il banco gioca…';
  } else if (s.lastRound) {
    const r = s.lastRound;
    const parts: string[] = [];
    if (r.dealerBlackjack) parts.push('Il banco ha blackjack');
    else if (r.dealerBust) parts.push('Il banco sballa');
    else parts.push(`Il banco fa ${r.dealerTotal}`);
    if (r.insurancePayout !== null) parts.push(r.insurancePayout > 0 ? `assicurazione +${r.insurancePayout / 3 * 2}` : 'assicurazione persa');
    parts.push(r.net > 0 ? `vinci ${r.net}` : r.net < 0 ? `perdi ${-r.net}` : 'pari');
    text = parts.join(' · ');
    tone = r.net > 0 ? 'text-emerald-200' : r.net < 0 ? 'text-red-200' : 'text-white/90';
  } else {
    text = 'Scegli la puntata e distribuisci';
  }
  return (
    <View className="items-center py-2">
      {s.reshuffled && (s.phase === 'insurance' || s.phase === 'playing') && (
        <AppText className="mb-1 text-[11px] font-semibold text-amber-200">Sabot rimescolato</AppText>
      )}
      <AppText className={`text-center text-sm font-semibold ${tone}`}>{text}</AppText>
    </View>
  );
}
