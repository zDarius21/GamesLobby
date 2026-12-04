import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import {
  BJ_MAX_START,
  BJ_MAX_TARGET,
  BJ_MIN_START,
  bjDefaultTarget,
  bjNormalizeStart,
  bjNormalizeTarget,
  bjTableLimits,
} from '../engine/blackjack';
import { useCardPrefs } from '../prefs';

/** 12500 → "12.500" */
export const fmtChips = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const START_PRESETS = [500, 1000, 5000, 10000, 25000, 50000];
const TARGET_FACTORS = [2, 2.5, 5, 10];

export function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      className={`min-h-10 items-center justify-center rounded-full px-4 active:opacity-70 ${
        active ? 'bg-indigo-600 dark:bg-sky-500' : 'bg-slate-100 dark:bg-neutral-900'
      }`}
    >
      <AppText className={`font-semibold ${active ? 'text-white' : ''}`}>{label}</AppText>
    </Pressable>
  );
}

/** Campo per scrivere una cifra: si conferma uscendo dal campo o con Invio (poi viene riportata nei limiti). */
function NumberField({ label, value, placeholder, onCommit }: { label: string; value: number; placeholder: string; onCommit: (n: number) => void }) {
  const { colors } = useTheme();
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => setText(value ? String(value) : ''), [value]);
  const commit = () => {
    const n = parseInt(text, 10);
    if (Number.isNaN(n)) setText(value ? String(value) : '');
    else onCommit(n);
  };
  return (
    <View className="flex-row items-center gap-3">
      <AppText variant="caption" className="text-sm">
        {label}
      </AppText>
      <TextInput
        value={text}
        onChangeText={(t) => setText(t.replace(/\D/g, ''))}
        onEndEditing={commit}
        onSubmitEditing={commit}
        keyboardType="number-pad"
        maxLength={6}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        className="h-11 flex-1 rounded-2xl border border-slate-300 bg-white px-4 text-base text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-50"
      />
    </View>
  );
}

/** Blackjack: fiches iniziali e obiettivo della prossima partita (ricordati per la volta dopo). */
export function BlackjackSetup() {
  const start = useCardPrefs((p) => p.bjStartChips);
  const target = useCardPrefs((p) => p.bjTarget);
  const setStart = useCardPrefs((p) => p.setBjStartChips);
  const setTarget = useCardPrefs((p) => p.setBjTarget);
  const limits = bjTableLimits(start, target);

  const chooseStart = (n: number) => {
    const s = bjNormalizeStart(n);
    setStart(s);
    // l'obiettivo deve restare sopra le fiches iniziali
    if (target > 0 && target <= s) setTarget(bjDefaultTarget(s));
  };
  const targets = [...new Set(TARGET_FACTORS.map((f) => Math.round((start * f) / 10) * 10).filter((t) => t > start && t <= BJ_MAX_TARGET))];

  return (
    <View className="mb-4 gap-2">
      <AppText className="font-semibold">Fiches iniziali</AppText>
      <View className="flex-row flex-wrap gap-2">
        {START_PRESETS.map((v) => (
          <Pill key={v} label={fmtChips(v)} active={v === start} onPress={() => chooseStart(v)} />
        ))}
      </View>
      <NumberField
        label="Altra cifra"
        value={start}
        placeholder={`da ${fmtChips(BJ_MIN_START)} a ${fmtChips(BJ_MAX_START)}`}
        onCommit={chooseStart}
      />

      <AppText className="mt-2 font-semibold">Obiettivo</AppText>
      <View className="flex-row flex-wrap gap-2">
        <Pill label="Senza obiettivo" active={target === 0} onPress={() => setTarget(0)} />
        {targets.map((v) => (
          <Pill key={v} label={fmtChips(v)} active={v === target} onPress={() => setTarget(v)} />
        ))}
      </View>
      <NumberField
        label="Altro obiettivo"
        value={target}
        placeholder={`fino a ${fmtChips(BJ_MAX_TARGET)}`}
        onCommit={(n) => setTarget(bjNormalizeTarget(n, start))}
      />

      <AppText variant="caption" className="text-sm">
        Puntate da {fmtChips(limits.min)} a {fmtChips(limits.max)} ·{' '}
        {target > 0
          ? `vinci arrivando a ${fmtChips(target)} fiches (o lasciando il tavolo con più di ${fmtChips(start)})`
          : `nessun traguardo: giochi finché lasci il tavolo, vinci se hai più di ${fmtChips(start)} fiches`}
      </AppText>
    </View>
  );
}
