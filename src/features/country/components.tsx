import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { bearing, countryOf, distanceKm, proximity } from '@/features/flags/engine';
import { useAnimFactor } from '@/ui/animationSpeed';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { guessColor, MAX_GUESSES } from './engine';
import { silhouettePath } from './orthographic';

/** La sagoma dello stato da indovinare. */
export function Silhouette({ code, width, height, color }: { code: string; width: number; height: number; color?: string }) {
  const { colors } = useTheme();
  const d = useMemo(() => silhouettePath(code, width, height), [code, width, height]);
  return (
    <Svg width={width} height={height} accessibilityLabel="Sagoma dello stato da indovinare">
      {/* il contorno dello stesso colore tiene visibili anche le isole più piccole (Maldive, Tuvalu…) */}
      {d && <Path d={d} fill={color ?? colors.text} fillRule="evenodd" stroke={color ?? colors.text} strokeWidth={2} strokeLinejoin="round" />}
    </Svg>
  );
}

/** "1234" → "1.234". */
const km = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Un tentativo: colore sul mappamondo, nome, distanza, direzione e vicinanza. Toccandolo il globo ci gira sopra. */
export function GuessRow({ code, target, onPress }: { code: string; target: string; onPress?: () => void }) {
  const f = useAnimFactor();
  const guess = countryOf(code);
  const t = countryOf(target);
  const right = code === target;
  const color = guessColor(code, target);
  return (
    <Animated.View entering={FadeIn.duration(250 * f)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          right ? `${guess.name}: giusto` : `${guess.name}: ${km(distanceKm(guess, t))} km, vicinanza ${proximity(guess, t)}%. Mostra sul mappamondo`
        }
        onPress={onPress}
        className={`h-12 flex-row items-center gap-2 rounded-2xl px-3 active:opacity-70 ${right ? 'bg-emerald-500' : 'bg-slate-100 dark:bg-neutral-900'}`}
      >
        <View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: color, borderWidth: 1, borderColor: 'rgba(0,0,0,0.25)' }} />
        {right ? (
          <Text style={{ flex: 1, color: '#fff', fontWeight: '700', fontSize: 16 }} numberOfLines={1}>
            {guess.name}
          </Text>
        ) : (
          <AppText className="flex-1 font-semibold" numberOfLines={1}>
            {guess.name}
          </AppText>
        )}
        {right ? (
          <Ionicons name="checkmark-circle" size={24} color="#fff" />
        ) : (
          <>
            <AppText className="w-20 text-right text-sm tabular-nums" numberOfLines={1}>
              {km(distanceKm(guess, t))} km
            </AppText>
            <View style={{ width: 26, alignItems: 'center', transform: [{ rotate: `${Math.round(bearing(guess, t))}deg` }] }}>
              <Ionicons name="arrow-up" size={20} color="#f59e0b" />
            </View>
            <AppText className="w-11 text-right text-sm font-bold tabular-nums">{proximity(guess, t)}%</AppText>
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** Righe vuote per i tentativi che restano. */
export function EmptyRows({ used }: { used: number }) {
  return (
    <>
      {Array.from({ length: Math.max(0, MAX_GUESSES - used) }, (_, i) => (
        <View key={i} className="h-12 rounded-2xl border border-dashed border-slate-300 dark:border-neutral-700" />
      ))}
    </>
  );
}

/** Legenda dei colori del mappamondo. */
export function HeatLegend() {
  const steps = ['#fef3c7', '#fcd34d', '#fb923c', '#f97316', '#dc2626', '#b91c1c'];
  return (
    <View className="flex-row items-center justify-center gap-2">
      <AppText variant="caption">lontano</AppText>
      <View className="flex-row overflow-hidden rounded-full">
        {steps.map((c) => (
          <View key={c} style={{ width: 18, height: 8, backgroundColor: c }} />
        ))}
      </View>
      <AppText variant="caption">vicino</AppText>
    </View>
  );
}
