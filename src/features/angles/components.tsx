import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';
import { useTheme } from '@/ui/theme';
import { AngleHint, hintFor } from './engine';

const HINT_COLORS: Record<AngleHint, string> = { ok: '#16a34a', up: '#d97706', down: '#2563eb' };
export const hintColor = (h: AngleHint) => HINT_COLORS[h];

/**
 * Lato che parte dal vertice (al centro) con direzione `deg` (gradi, in senso antiorario, 0 = verso destra).
 * È una barra lunga il doppio, centrata sul vertice e ruotata attorno al suo centro: se ne colora solo metà.
 */
function Ray({
  cx,
  cy,
  length,
  deg,
  color,
  thickness,
  dashed,
}: {
  cx: number;
  cy: number;
  length: number;
  deg: number;
  color: string;
  thickness: number;
  dashed?: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: cx - length,
        top: cy - thickness / 2,
        width: length * 2,
        height: thickness,
        flexDirection: 'row',
        transform: [{ rotate: `${-deg}deg` }],
      }}
    >
      <View style={{ width: length }} />
      {dashed ? (
        <View style={{ width: length, flexDirection: 'row', justifyContent: 'space-between' }}>
          {Array.from({ length: Math.max(4, Math.floor(length / 12)) }, (_, i) => (
            <View key={i} style={{ width: 7, height: thickness, borderRadius: thickness, backgroundColor: color }} />
          ))}
        </View>
      ) : (
        <View style={{ width: length, height: thickness, borderRadius: thickness, backgroundColor: color }} />
      )}
    </View>
  );
}

/** Puntini lungo l'arco tra due direzioni (antiorario da `from` per `sweep` gradi). */
function Arc({ cx, cy, r, from, sweep, color }: { cx: number; cy: number; r: number; from: number; sweep: number; color: string }) {
  const n = Math.max(4, Math.round(sweep / 7));
  return (
    <>
      {Array.from({ length: n + 1 }, (_, i) => {
        const a = ((from + (sweep * i) / n) * Math.PI) / 180;
        return (
          <View
            key={i}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: cx + r * Math.cos(a) - 2,
              top: cy - r * Math.sin(a) - 2,
              width: 4,
              height: 4,
              borderRadius: 2,
              backgroundColor: color,
            }}
          />
        );
      })}
    </>
  );
}

/**
 * Il disegno: due lati con l'arco dell'angolo da indovinare; i tentativi come lati tratteggiati colorati
 * (arancione = serve di più, blu = di meno, verde = giusto). A fine partita si vede anche il valore.
 */
export function AngleFigure({
  angle,
  rotation,
  guesses,
  size,
  showValue,
}: {
  angle: number;
  rotation: number;
  guesses: number[];
  size: number;
  showValue: boolean;
}) {
  const { colors, isDark } = useTheme();
  const f = useAnimFactor();
  const c = size / 2;
  const len = size * 0.44;
  const ink = isDark ? '#f5f5f5' : '#0f172a';
  const mid = ((rotation + angle / 2) * Math.PI) / 180;
  return (
    <View
      accessibilityLabel={showValue ? `Angolo di ${angle} gradi` : 'Angolo da indovinare'}
      style={{ width: size, height: size, borderRadius: 24, backgroundColor: isDark ? '#171717' : '#f1f5f9', overflow: 'hidden' }}
    >
      <Arc cx={c} cy={c} r={size * 0.12} from={rotation} sweep={angle} color={colors.accent} />
      {guesses.map((g, i) => (
        <Animated.View key={`${i}-${g}`} entering={FadeIn.duration(300 * f)} style={{ position: 'absolute', inset: 0 }} pointerEvents="none">
          <Ray cx={c} cy={c} length={len * 0.92} deg={rotation + g} color={hintColor(hintFor(g, angle))} thickness={3} dashed />
        </Animated.View>
      ))}
      <Ray cx={c} cy={c} length={len} deg={rotation} color={ink} thickness={5} />
      <Ray cx={c} cy={c} length={len} deg={rotation + angle} color={ink} thickness={5} />
      <View style={{ position: 'absolute', left: c - 6, top: c - 6, width: 12, height: 12, borderRadius: 6, backgroundColor: ink }} />
      {showValue && (
        <Animated.View
          entering={FadeIn.duration(300 * f)}
          style={{
            position: 'absolute',
            left: c + Math.cos(mid) * size * 0.24 - 32,
            top: c - Math.sin(mid) * size * 0.24 - 16,
            width: 64,
            height: 32,
            borderRadius: 16,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{angle}°</Text>
        </Animated.View>
      )}
    </View>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '<', '0', '>'];

/** Tastierino per scrivere i gradi. `>` = invio, `<` = cancella. */
export function DegreePad({ width, onKey, canSend }: { width: number; onKey: (k: string) => void; canSend: boolean }) {
  const { colors, isDark } = useTheme();
  const gap = 8;
  const w = (width - 2 * gap) / 3;
  return (
    <View style={{ width, flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {KEYS.map((k) => {
        const send = k === '>';
        return (
          <Pressable
            key={k}
            accessibilityRole="button"
            accessibilityLabel={k === '<' ? 'Cancella' : send ? 'Invia' : k}
            onPress={() => onKey(k)}
            disabled={send && !canSend}
            style={({ pressed }) => ({
              width: w,
              height: 50,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: send ? colors.accent : isDark ? '#262626' : '#e2e8f0',
              opacity: pressed ? 0.7 : send && !canSend ? 0.4 : 1,
            })}
          >
            {k === '<' ? (
              <Ionicons name="backspace-outline" size={24} color={colors.text} />
            ) : send ? (
              <Ionicons name="checkmark" size={26} color="#fff" />
            ) : (
              <Text style={{ fontSize: 22, fontWeight: '700', color: colors.text }}>{k}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
