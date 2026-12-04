import { View } from 'react-native';
import { AppText } from '@/ui/components';
import {
  blindStartOptions,
  fmtPokerChips,
  normalizeBlinds,
  POKER_BLIND_EVERY,
  POKER_BLIND_INCREASES,
  POKER_BLIND_PCTS,
  PokerOptions,
  smallBlindAt,
} from '../engine/poker';
import { useCardPrefs } from '../prefs';
import { Pill } from './BlackjackSetup';

const INCREASE_LABELS: Record<number, string> = { 0: 'Fissi', 25: '+25%', 50: '+50%', 100: 'Raddoppiano' };

/** Bui scelti nelle preferenze, per una partita con queste fiches iniziali. */
export function pokerOptionsFor(startChips: number): PokerOptions {
  const p = useCardPrefs.getState();
  const starts = blindStartOptions(startChips);
  const i = POKER_BLIND_PCTS.indexOf(p.pokerBlindPct);
  return { blindStart: starts[i >= 0 ? i : 1], blindIncrease: p.pokerBlindIncrease, blindEvery: p.pokerBlindEvery };
}

/** Poker: bui iniziali, di quanto salgono e ogni quante mani (ricordati per la volta dopo). */
export function PokerSetup({ startChips }: { startChips: number }) {
  const pct = useCardPrefs((p) => p.pokerBlindPct);
  const increase = useCardPrefs((p) => p.pokerBlindIncrease);
  const every = useCardPrefs((p) => p.pokerBlindEvery);
  const setBlinds = useCardPrefs((p) => p.setPokerBlinds);
  const starts = blindStartOptions(startChips);
  const blinds = normalizeBlinds(startChips, {
    blindStart: starts[Math.max(0, POKER_BLIND_PCTS.indexOf(pct))],
    blindIncrease: increase,
    blindEvery: every,
  });
  const fmt = (sb: number) => `${fmtPokerChips(sb)}/${fmtPokerChips(sb * 2)}`;
  const preview = [0, 1, 2, 3].map((l) => fmt(smallBlindAt(l, blinds, startChips * 4)));

  return (
    <View className="mb-4 gap-2">
      <AppText className="font-semibold">Bui iniziali</AppText>
      <View className="flex-row flex-wrap gap-2">
        {POKER_BLIND_PCTS.map((p, i) => (
          <Pill key={p} label={fmt(starts[i])} active={p === pct} onPress={() => setBlinds({ pokerBlindPct: p })} />
        ))}
      </View>

      <AppText className="mt-2 font-semibold">Aumento dei bui</AppText>
      <View className="flex-row flex-wrap gap-2">
        {POKER_BLIND_INCREASES.map((v) => (
          <Pill key={v} label={INCREASE_LABELS[v]} active={v === increase} onPress={() => setBlinds({ pokerBlindIncrease: v })} />
        ))}
      </View>

      {increase > 0 && (
        <>
          <AppText className="mt-2 font-semibold">Salgono ogni</AppText>
          <View className="flex-row flex-wrap gap-2">
            {POKER_BLIND_EVERY.map((v) => (
              <Pill key={v} label={`${v} mani`} active={v === every} onPress={() => setBlinds({ pokerBlindEvery: v })} />
            ))}
          </View>
        </>
      )}

      <AppText variant="caption" className="text-sm">
        {increase > 0 ? `Bui ${preview.join(' → ')} → … (un livello ogni ${every} mani)` : `Bui sempre ${preview[0]}`}
      </AppText>
    </View>
  );
}
