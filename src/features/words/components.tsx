import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';
import { useTheme } from '@/ui/theme';
import { LetterMark, markGuess, MAX_WORD_GUESSES, WORD_LENGTH } from './engine';

/** Colori delle lettere: al posto giusto, presente altrove, assente. */
export function useMarkColors() {
  const { isDark } = useTheme();
  return {
    right: '#16a34a',
    present: '#d97706',
    absent: isDark ? '#3f3f46' : '#64748b',
    empty: isDark ? '#171717' : '#ffffff',
    border: isDark ? '#404040' : '#cbd5e1',
    filled: isDark ? '#a3a3a3' : '#475569',
    text: isDark ? '#fafafa' : '#0f172a',
    key: isDark ? '#404040' : '#e2e8f0',
  };
}

/** Una casella. Con `reveal` si gira (dopo `delay`) e mostra il suo colore. */
function Tile({
  letter,
  mark,
  size,
  reveal,
  delay,
}: {
  letter: string;
  mark?: LetterMark;
  size: number;
  reveal?: boolean;
  delay: number;
}) {
  const c = useMarkColors();
  const f = useAnimFactor();
  const p = useSharedValue(mark && !reveal ? 1 : 0);
  const pop = useSharedValue(1);
  useEffect(() => {
    if (mark && reveal) {
      p.value = 0;
      p.value = withDelay(delay * f, withTiming(1, { duration: 380 * f, easing: Easing.inOut(Easing.quad) }));
    } else p.value = mark ? 1 : 0;
  }, [mark, reveal, delay, f, p]);
  // la lettera appena scritta "salta" un attimo
  useEffect(() => {
    if (letter && !mark) pop.value = withSequence(withTiming(1.1, { duration: 60 }), withTiming(1, { duration: 90 }));
  }, [letter, mark, pop]);

  const markColor = mark ? c[mark] : c.empty;
  const style = useAnimatedStyle(() => {
    const half = p.value >= 0.5;
    return {
      transform: [{ perspective: 400 }, { rotateX: `${(half ? 1 - p.value : p.value) * 180}deg` }, { scale: pop.value }],
      backgroundColor: half ? markColor : c.empty,
      borderColor: half ? markColor : letter ? c.filled : c.border,
    };
  });
  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(p.value, [0, 0.49, 0.5, 1], [c.text, c.text, '#ffffff', '#ffffff']),
  }));
  return (
    <Animated.View
      style={[
        { width: size, height: size, borderWidth: 2, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
    >
      <Animated.Text style={[{ fontSize: size * 0.5, fontWeight: '800' }, textStyle]}>{letter.toUpperCase()}</Animated.Text>
    </Animated.View>
  );
}

/**
 * Griglia dei tentativi: righe già provate (colorate), riga in scrittura, righe vuote.
 * `revealLast`: l'ultima riga provata si gira casella per casella; `shake` cambia valore per far tremare la riga in scrittura.
 */
export function WordBoard({
  guesses,
  answer,
  current,
  tile,
  revealLast,
  shake,
  showCurrent,
}: {
  guesses: string[];
  answer: string;
  current: string;
  tile: number;
  revealLast: boolean;
  shake: number;
  showCurrent: boolean;
}) {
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

  const gap = Math.max(4, Math.round(tile * 0.09));
  const rows = [];
  for (let r = 0; r < MAX_WORD_GUESSES; r++) {
    const g = guesses[r];
    if (g) {
      const marks = markGuess(g, answer);
      const reveal = revealLast && r === guesses.length - 1;
      rows.push(
        <View key={r} style={{ flexDirection: 'row', gap }}>
          {g.split('').map((l, i) => (
            <Tile key={i} letter={l} mark={marks[i]} size={tile} reveal={reveal} delay={i * 260} />
          ))}
        </View>,
      );
    } else if (r === guesses.length && showCurrent) {
      rows.push(
        <Animated.View key={r} style={[{ flexDirection: 'row', gap }, shakeStyle]}>
          {Array.from({ length: WORD_LENGTH }, (_, i) => (
            <Tile key={i} letter={current[i] ?? ''} size={tile} delay={0} />
          ))}
        </Animated.View>,
      );
    } else {
      rows.push(
        <View key={r} style={{ flexDirection: 'row', gap }}>
          {Array.from({ length: WORD_LENGTH }, (_, i) => (
            <Tile key={i} letter="" size={tile} delay={0} />
          ))}
        </View>,
      );
    }
  }
  return <View style={{ gap, alignItems: 'center' }}>{rows}</View>;
}

const ROWS = ['qwertyuiop', 'asdfghjkl', '>zxcvbnm<'];

/** Un tasto: si abbassa un attimo quando lo premi. */
function Key({
  k,
  width,
  height,
  bg,
  fg,
  onKey,
  onLongPress,
  label,
  children,
}: {
  k: string;
  width: number;
  height: number;
  bg: string;
  fg: string;
  onKey: (k: string) => void;
  onLongPress?: () => void;
  label: string;
  children?: React.ReactNode;
}) {
  const s = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onKey(k)}
      onLongPress={onLongPress}
      onPressIn={() => (s.value = withTiming(0.9, { duration: 60 }))}
      onPressOut={() => (s.value = withTiming(1, { duration: 120 }))}
      hitSlop={{ top: 3, bottom: 3 }}
    >
      <Animated.View
        style={[
          { width, height, borderRadius: 9, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' },
          style,
        ]}
      >
        {children ?? (
          <Text style={{ color: fg, fontWeight: '800', fontSize: Math.min(20, width * 0.55) }}>{k.toUpperCase()}</Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

/**
 * Tastiera del gioco, larga quanto lo schermo: i tasti prendono il colore delle lettere già provate
 * (verde, arancione, grigio scuro). `>` = invio, `<` = cancella (tenendolo premuto si cancella tutto).
 */
export function WordKeyboard({
  width,
  marks,
  onKey,
  canSend,
}: {
  width: number;
  marks: Record<string, LetterMark>;
  onKey: (k: string) => void;
  canSend: boolean;
}) {
  const c = useMarkColors();
  const { isDark, colors } = useTheme();
  const gap = 6;
  const unit = (width - 9 * gap) / 10;
  const keyH = Math.round(Math.min(58, Math.max(46, unit * 1.4)));
  const wide = unit * 1.5 + gap / 2;
  const base = isDark ? '#525252' : '#d4d4d8';
  return (
    <View style={{ gap: 8, alignItems: 'center' }}>
      {ROWS.map((row) => (
        <View key={row} style={{ flexDirection: 'row', gap }}>
          {row.split('').map((k) => {
            if (k === '>') {
              return (
                <Key
                  key={k}
                  k={k}
                  width={wide}
                  height={keyH}
                  bg={canSend ? colors.accent : base}
                  fg="#fff"
                  onKey={onKey}
                  label="Invio"
                >
                  <Ionicons name="return-down-back" size={24} color={canSend ? '#fff' : c.text} />
                </Key>
              );
            }
            if (k === '<') {
              return (
                <Key key={k} k={k} width={wide} height={keyH} bg={base} fg={c.text} onKey={onKey} onLongPress={() => onKey('<<')} label="Cancella">
                  <Ionicons name="backspace-outline" size={24} color={c.text} />
                </Key>
              );
            }
            const m = marks[k];
            return (
              <Key
                key={k}
                k={k}
                width={unit}
                height={keyH}
                bg={m ? c[m] : base}
                fg={m ? '#fff' : c.text}
                onKey={onKey}
                label={`${k.toUpperCase()}${m === 'right' ? ', al posto giusto' : m === 'present' ? ', presente' : m === 'absent' ? ', assente' : ''}`}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}
