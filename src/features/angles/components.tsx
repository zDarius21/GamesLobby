import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, View } from 'react-native';
import { KeyButton } from '@/ui/KeyButton';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';
import { useTheme } from '@/ui/theme';
import { AngleHint, closeness, hintFor, MAX_ANGLE_GUESSES } from './engine';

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

/** I tentativi in fila: valore, freccia (più alto / più basso) e vicinanza; le caselle vuote sono numerate. */
export function AngleGuessRow({ guesses, angle }: { guesses: number[]; angle: number }) {
  const f = useAnimFactor();
  const { isDark } = useTheme();
  return (
    <View className="my-2 flex-row justify-center gap-2">
      {Array.from({ length: MAX_ANGLE_GUESSES }, (_, i) => {
        const g = guesses[i];
        if (g === undefined) {
          return (
            <View
              key={i}
              className="h-14 flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-neutral-700"
            >
              <Text style={{ color: isDark ? '#737373' : '#94a3b8', fontWeight: '700' }}>{i + 1}</Text>
            </View>
          );
        }
        const h = hintFor(g, angle);
        return (
          <Animated.View
            key={i}
            entering={FadeIn.duration(250 * f)}
            className="h-14 flex-1 items-center justify-center rounded-2xl"
            style={{ backgroundColor: hintColor(h) }}
          >
            <View className="flex-row items-center gap-1">
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{g}°</Text>
              <Ionicons name={h === 'ok' ? 'checkmark' : h === 'up' ? 'arrow-up' : 'arrow-down'} size={18} color="#fff" />
            </View>
            {/* la vicinanza serve solo per i tentativi sbagliati */}
            {h !== 'ok' && (
              <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '600' }}>{closeness(g, angle)}%</Text>
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['<', '0', '>'],
];

/**
 * Tastierino per scrivere i gradi, largo quanto lo schermo, con il valore scritto sopra.
 * `>` = invio, `<` = cancella (tenendolo premuto si cancella tutto).
 */
export function DegreePad({
  width,
  value,
  onKey,
  canSend,
  keyHeight = 56,
}: {
  width: number;
  value: string;
  onKey: (k: string) => void;
  canSend: boolean;
  keyHeight?: number;
}) {
  const { colors, isDark } = useTheme();
  const gap = 8;
  const w = (width - 2 * gap) / 3;
  const base = isDark ? '#404040' : '#e2e8f0';
  const text = isDark ? '#fafafa' : '#0f172a';
  return (
    <View style={{ width, gap }}>
      {/* valore scritto */}
      <View
        style={{
          height: 58,
          borderRadius: 16,
          borderWidth: 2,
          borderColor: colors.accent,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isDark ? '#171717' : '#ffffff',
        }}
      >
        <Text style={{ fontSize: 32, fontWeight: '800', color: value ? text : isDark ? '#525252' : '#94a3b8', fontVariant: ['tabular-nums'] }}>
          {value || '0'}
        </Text>
        <Text style={{ fontSize: 32, fontWeight: '800', color: isDark ? '#737373' : '#94a3b8' }}>°</Text>
      </View>
      {ROWS.map((row) => (
        <View key={row.join('')} style={{ flexDirection: 'row', gap }}>
          {row.map((k) =>
            k === '<' ? (
              <KeyButton
                key={k}
                width={w}
                height={keyHeight}
                bg={base}
                fg={text}
                onPress={() => onKey('<')}
                onLongPress={() => onKey('<<')}
                label="Cancella"
              >
                <Ionicons name="backspace-outline" size={26} color={text} />
              </KeyButton>
            ) : k === '>' ? (
              <KeyButton
                key={k}
                width={w}
                height={keyHeight}
                bg={canSend ? colors.accent : base}
                fg="#fff"
                onPress={() => onKey('>')}
                disabled={!canSend}
                label="Invia"
              >
                <Ionicons name="checkmark" size={30} color={canSend ? '#fff' : isDark ? '#737373' : '#94a3b8'} />
              </KeyButton>
            ) : (
              <KeyButton key={k} width={w} height={keyHeight} bg={base} fg={text} text={k} fontSize={26} onPress={() => onKey(k)} label={k} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}
