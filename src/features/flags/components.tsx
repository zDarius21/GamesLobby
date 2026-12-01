import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { AppText } from '@/ui/components';
import { useAnimFactor } from '@/ui/animationSpeed';
import { FLAG_IMAGES, GRID_COLS, GRID_ROWS } from './countries';
import { bearing, CELLS, countryOf, distanceKm, FlagGame, MAX_GUESSES, proximity } from './engine';

/** Dimensioni con cui mostrare una bandiera dentro un riquadro, mantenendo le proporzioni. */
export function flagSize(code: string, maxW: number, maxH: number) {
  const c = countryOf(code);
  const ratio = c.h / c.w;
  const width = Math.min(maxW, maxH / ratio);
  return { width: Math.round(width), height: Math.round(width * ratio) };
}

/** Bandiera piccola (tentativi, statistiche). */
export function MiniFlag({ code, width = 40, height = 28 }: { code: string; width?: number; height?: number }) {
  const size = flagSize(code, width, height);
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Image
        source={FLAG_IMAGES[code]}
        style={{ ...size, borderRadius: 3, borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.15)' }}
        resizeMode="contain"
      />
    </View>
  );
}

/** La bandiera da indovinare, coperta dalle caselle non ancora scoperte. */
export function HiddenFlag({ game, maxW, maxH }: { game: FlagGame; maxW: number; maxH: number }) {
  const f = useAnimFactor();
  const { width, height } = flagSize(game.target, maxW, maxH);
  const revealed = new Set(game.revealed);
  const cells = [];
  for (let i = 0; i < CELLS; i++) {
    if (revealed.has(i)) continue;
    const c = i % GRID_COLS;
    const r = Math.floor(i / GRID_COLS);
    const left = Math.floor((c * width) / GRID_COLS);
    const top = Math.floor((r * height) / GRID_ROWS);
    const right = Math.ceil(((c + 1) * width) / GRID_COLS);
    const bottom = Math.ceil(((r + 1) * height) / GRID_ROWS);
    cells.push(
      <Animated.View
        key={i}
        exiting={FadeOut.duration(350 * f).delay(((c + r) % 6) * 40 * f)}
        style={{
          position: 'absolute',
          left,
          top,
          width: right - left,
          height: bottom - top,
          backgroundColor: '#334155',
          borderWidth: 0.5,
          borderColor: 'rgba(255,255,255,0.12)',
        }}
      />,
    );
  }
  return (
    <View
      accessibilityLabel={game.status === 'playing' ? 'Bandiera da indovinare' : `Bandiera: ${countryOf(game.target).name}`}
      style={{ width, height, borderRadius: 6, overflow: 'hidden' }}
    >
      <Image source={FLAG_IMAGES[game.target]} style={{ width, height }} resizeMode="stretch" />
      {cells}
    </View>
  );
}

/** "1234" → "1.234". */
const km = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Un tentativo: bandierina, nome, distanza, direzione e vicinanza. */
export function GuessRow({ code, target }: { code: string; target: string }) {
  const f = useAnimFactor();
  const guess = countryOf(code);
  const t = countryOf(target);
  const right = code === target;
  const d = distanceKm(guess, t);
  const p = proximity(guess, t);
  return (
    <Animated.View
      entering={FadeIn.duration(250 * f)}
      className={`h-12 flex-row items-center gap-2 rounded-2xl px-2 ${
        right ? 'bg-emerald-500' : 'bg-slate-100 dark:bg-neutral-900'
      }`}
    >
      <MiniFlag code={code} width={40} height={28} />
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
            {km(d)} km
          </AppText>
          <View style={{ width: 26, alignItems: 'center', transform: [{ rotate: `${Math.round(bearing(guess, t))}deg` }] }}>
            <Ionicons name="arrow-up" size={20} color="#f59e0b" />
          </View>
          <AppText className="w-11 text-right text-sm font-bold tabular-nums">{p}%</AppText>
        </>
      )}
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
