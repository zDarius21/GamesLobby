import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { MAX_PIXEL_GUESSES, PIXEL_WORD_LENGTH, PixelMark } from './engine';
import { glyph, PIXEL_LETTERS, PIXEL_SIZE } from './font';

/** Tempo perché l'ultima riga finisca di comparire (a velocità normale). */
export const PIXEL_REVEAL_MS = (PIXEL_WORD_LENGTH - 1) * 180 + 320;

/** Colori dei pixel. */
export function usePixelColors() {
  const { isDark } = useTheme();
  return {
    /** Lettera giusta. */
    right: '#2563eb',
    /** Pixel che ha anche la lettera giusta. */
    yes: '#16a34a',
    /** Pixel che la lettera giusta non ha. */
    no: '#dc2626',
    /** Pixel acceso in una riga non ancora scoperta. */
    unknown: isDark ? '#71717a' : '#94a3b8',
    /** Pixel spento. */
    off: isDark ? '#1c1c1f' : '#eef2f7',
    /** Pixel spento in una riga scoperta (un po' più scuro, per vedere fin dove si sa). */
    offRevealed: isDark ? '#2e2e33' : '#dbe3ee',
    /** Lettera in scrittura. */
    typed: isDark ? '#e5e5e5' : '#1e293b',
    border: isDark ? '#404040' : '#cbd5e1',
  };
}

type Colors = ReturnType<typeof usePixelColors>;

/** Una lettera a pixel: `color(k, on)` decide il colore del pixel k (da 0 a 24, riga per riga). */
export function PixelGlyph({
  letter,
  size,
  color,
  label,
}: {
  letter: string;
  size: number;
  color: (k: number, on: boolean) => string;
  label?: string;
}) {
  const g = glyph(letter);
  const gap = Math.max(1, Math.round(size * 0.03));
  const cell = (size - gap * (PIXEL_SIZE - 1)) / PIXEL_SIZE;
  return (
    <View accessibilityLabel={label} style={{ width: size, height: size, gap }}>
      {Array.from({ length: PIXEL_SIZE }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row', gap }}>
          {Array.from({ length: PIXEL_SIZE }, (_, c) => {
            const k = r * PIXEL_SIZE + c;
            return (
              <View key={c} style={{ width: cell, height: cell, borderRadius: Math.max(1, cell * 0.18), backgroundColor: color(k, g[k]) }} />
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Colore di un pixel di una lettera già provata. */
function markedColor(c: Colors, mark: PixelMark | undefined) {
  return (k: number, on: boolean) => {
    if (!mark) return on ? c.unknown : c.off;
    if (mark.right) return on ? c.right : c.off;
    const revealed = k < mark.cells.length;
    if (!on) return revealed ? c.offRevealed : c.off;
    if (!revealed) return c.unknown;
    return mark.cells[k] === 'g' ? c.yes : c.no;
  };
}

function describe(letter: string, mark: PixelMark | undefined): string {
  const L = letter.toUpperCase();
  if (!mark) return L;
  if (mark.right) return `${L}, lettera giusta`;
  const yes = mark.cells.filter((x) => x === 'g').length;
  const no = mark.cells.filter((x) => x === 'r').length;
  const rows = mark.cells.length / PIXEL_SIZE;
  return `${L}, ${rows} ${rows === 1 ? 'riga scoperta' : 'righe scoperte'}: ${yes} pixel giusti, ${no} sbagliati`;
}

/** Lettera già provata, colorata secondo il suo esito. */
export const MarkedGlyph = memo(function MarkedGlyph({ letter, mark, size }: { letter: string; mark?: PixelMark; size: number }) {
  const c = usePixelColors();
  return <PixelGlyph letter={letter} size={size} color={markedColor(c, mark)} label={describe(letter, mark)} />;
});

/** Lettera in un colore solo (quella che si sta scrivendo, l'alfabeto). */
export const PlainGlyph = memo(function PlainGlyph({ letter, size }: { letter: string; size: number }) {
  const c = usePixelColors();
  return <PixelGlyph letter={letter} size={size} color={(_k, on) => (on ? c.typed : c.off)} label={letter.toUpperCase()} />;
});

/** Spazi della griglia per lettere di lato `size`. */
function boardMetrics(size: number) {
  return { gap: Math.max(6, Math.round(size * 0.16)), pad: Math.max(3, Math.round(size * 0.07)), border: 1.5 };
}

/** Lato più grande delle lettere perché la griglia stia in `width` × `height`. */
export function fitPixelSize(width: number, height: number, max = 64): number {
  for (let s = max; s > 18; s--) {
    const { gap, pad, border } = boardMetrics(s);
    const box = s + 2 * (pad + border);
    const w = PIXEL_WORD_LENGTH * box + (PIXEL_WORD_LENGTH - 1) * gap;
    const h = MAX_PIXEL_GUESSES * box + (MAX_PIXEL_GUESSES - 1) * gap * 0.8;
    if (w <= width && h <= height) return s;
  }
  return 18;
}

/**
 * Griglia dei tentativi: parole già provate (colorate), parola in scrittura, righe vuote.
 * `revealLast`: l'ultima parola compare lettera per lettera; `shake` cambia valore per far tremare la riga in scrittura.
 */
export function PixelBoard({
  guesses,
  marks,
  current,
  size,
  revealLast,
  shake,
  showCurrent,
}: {
  guesses: string[];
  marks: PixelMark[][];
  current: string;
  /** Lato di una lettera. */
  size: number;
  revealLast: boolean;
  shake: number;
  showCurrent: boolean;
}) {
  const c = usePixelColors();
  const f = useAnimFactor();
  const x = useSharedValue(0);
  useEffect(() => {
    if (!shake) return;
    const d = 45 * f;
    x.value = withSequence(
      withTiming(-10, { duration: d }),
      withTiming(10, { duration: d }),
      withTiming(-7, { duration: d }),
      withTiming(7, { duration: d }),
      withTiming(0, { duration: d }),
    );
  }, [shake, f, x]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const { gap, pad, border } = boardMetrics(size);
  const box = (children: React.ReactNode, key: number, highlight?: boolean) => (
    <View
      key={key}
      style={{
        padding: pad,
        borderRadius: 8,
        borderWidth: border,
        borderColor: highlight ? c.typed : c.border,
      }}
    >
      {children}
    </View>
  );

  const rows = [];
  for (let r = 0; r < MAX_PIXEL_GUESSES; r++) {
    const g = guesses[r];
    if (g) {
      const reveal = revealLast && r === guesses.length - 1;
      rows.push(
        <View key={`p${r}`} style={{ flexDirection: 'row', gap }}>
          {g.split('').map((l, i) => {
            const inner = <MarkedGlyph letter={l} mark={marks[r]?.[i]} size={size} />;
            return box(
              reveal ? (
                <Animated.View entering={FadeIn.delay(i * 180 * f).duration(320 * f)}>{inner}</Animated.View>
              ) : (
                inner
              ),
              i,
            );
          })}
        </View>,
      );
    } else if (r === guesses.length && showCurrent) {
      rows.push(
        <Animated.View key={`c${r}`} style={[{ flexDirection: 'row', gap }, shakeStyle]}>
          {Array.from({ length: PIXEL_WORD_LENGTH }, (_, i) => {
            const l = current[i];
            return box(
              l ? (
                <PlainGlyph letter={l} size={size} />
              ) : (
                <View style={{ width: size, height: size }} />
              ),
              i,
              !!l,
            );
          })}
        </Animated.View>,
      );
    } else {
      rows.push(
        <View key={`e${r}`} style={{ flexDirection: 'row', gap }}>
          {Array.from({ length: PIXEL_WORD_LENGTH }, (_, i) => box(<View style={{ width: size, height: size }} />, i))}
        </View>,
      );
    }
  }
  return <View style={{ gap: gap * 0.8, alignItems: 'center' }}>{rows}</View>;
}

/** Spiegazione dei colori, in una riga. */
export function PixelLegend() {
  const c = usePixelColors();
  const items: [string, string][] = [
    [c.right, 'lettera giusta'],
    [c.yes, 'pixel giusto'],
    [c.no, 'pixel sbagliato'],
    [c.unknown, 'da scoprire'],
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12, rowGap: 4 }}>
      {items.map(([color, text]) => (
        <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color }} />
          <AppText variant="caption">{text}</AppText>
        </View>
      ))}
    </View>
  );
}

/** Tasto che apre l'alfabeto a pixel (per confrontare le lettere). */
export function AlphabetButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Mostra l'alfabeto a pixel"
        onPress={() => setOpen(true)}
        hitSlop={8}
        className={`h-12 w-12 items-center justify-center active:opacity-60 ${className ?? ''}`}
      >
        <Ionicons name="grid-outline" size={24} color={colors.text} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi l'alfabeto"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 }}
        >
          <View className="w-full max-w-md rounded-3xl bg-white p-4 dark:bg-neutral-900" style={{ maxHeight: '85%' }}>
            <AppText variant="heading" className="mb-1 text-center">
              Alfabeto a pixel
            </AppText>
            <AppText variant="caption" className="mb-3 text-center">
              Confronta i pixel verdi e rossi con queste lettere
            </AppText>
            <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
              {PIXEL_LETTERS.map((l) => (
                <View key={l} style={{ alignItems: 'center', gap: 3 }}>
                  <PlainGlyph letter={l} size={38} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted }}>{l.toUpperCase()}</Text>
                </View>
              ))}
            </ScrollView>
            <AppText variant="caption" className="mt-3 text-center">
              Tocca per chiudere
            </AppText>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
