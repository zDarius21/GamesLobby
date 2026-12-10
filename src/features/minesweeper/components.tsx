import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { memo, useCallback, useRef } from 'react';
import { Image, Modal, Pressable, Text, View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { CellState, formatTime, MinesState } from './engine';
import { MINES_THEME_LABELS, MINES_THEMES, MinesTheme, useMinesStore } from './store';
import { TILE_IMAGES } from './tileImages';

/** Colori dei numeri da 1 a 8 per ogni tema. */
const NUMBER_COLORS: Record<MinesTheme, string[]> = {
  classico: ['#0000f5', '#007b00', '#f00000', '#00007b', '#7b0000', '#007b7b', '#000000', '#7b7b7b'],
  prato: ['#1976d2', '#388e3c', '#d32f2f', '#7b1fa2', '#ff8f00', '#0097a7', '#424242', '#9e9e9e'],
  notte: ['#60a5fa', '#4ade80', '#f87171', '#c084fc', '#fbbf24', '#22d3ee', '#e5e7eb', '#94a3b8'],
};
const FLAG_COLOR: Record<MinesTheme, string> = { classico: '#e00000', prato: '#f4511e', notte: '#f87171' };
/** Colore della mina scoperta. */
const MINE_COLOR: Record<MinesTheme, string> = { classico: '#111827', prato: '#111827', notte: '#f1f5f9' };

interface CellProps {
  index: number;
  /** Tono della casella (si alternano a scacchiera). */
  tone: 0 | 1;
  state: CellState;
  mine: boolean;
  adj: number;
  /** Partita persa: si mostrano le bandierine sbagliate. */
  lost: boolean;
  exploded: boolean;
  size: number;
  theme: MinesTheme;
  onPress: (i: number) => void;
  onLongPress: (i: number) => void;
}

const Cell = memo(function Cell({ index, tone, state, mine, adj, lost, exploded, size, theme, onPress, onLongPress }: CellProps) {
  const tiles = TILE_IMAGES[theme] ?? TILE_IMAGES.classico;
  const open = state === 'open';
  const icon = size * 0.62;
  let content: React.ReactNode = null;
  if (state === 'flag') {
    content =
      lost && !mine ? (
        <MaterialCommunityIcons name="close-thick" size={icon} color="#b91c1c" />
      ) : (
        <MaterialCommunityIcons name="flag-variant" size={icon} color={FLAG_COLOR[theme]} />
      );
  } else if (open && mine) {
    content = <MaterialCommunityIcons name="mine" size={icon} color={MINE_COLOR[theme]} />;
  } else if (open && adj > 0) {
    content = (
      <Text style={{ fontSize: size * 0.62, lineHeight: size * 0.8, fontWeight: '800', color: NUMBER_COLORS[theme][adj - 1] }}>{adj}</Text>
    );
  }
  return (
    <Pressable
      onPress={() => onPress(index)}
      onLongPress={() => onLongPress(index)}
      delayLongPress={280}
      accessibilityLabel={state === 'flag' ? 'Bandierina' : open ? (mine ? 'Mina' : adj ? `${adj}` : 'Vuota') : 'Coperta'}
      style={{ width: size, height: size }}
    >
      <Image source={open ? tiles.open[tone] : tiles.hidden[tone]} style={{ position: 'absolute', width: size, height: size }} />
      {exploded && <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(239, 68, 68, 0.85)' }} />}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{content}</View>
    </Pressable>
  );
});

/** Il campo: tocco per scoprire (o mettere la bandierina in modalità bandierina), tocco lungo per la bandierina. */
export function MinesBoard({
  state,
  size,
  theme,
  onPress,
  onLongPress,
}: {
  state: MinesState;
  /** Lato di una casella. */
  size: number;
  theme: MinesTheme;
  onPress: (i: number) => void;
  onLongPress: (i: number) => void;
}) {
  // funzioni stabili: le caselle si ridisegnano solo quando cambiano
  const press = useRef(onPress);
  const long = useRef(onLongPress);
  press.current = onPress;
  long.current = onLongPress;
  const handlePress = useCallback((i: number) => press.current(i), []);
  const handleLong = useCallback((i: number) => long.current(i), []);
  const lost = state.status === 'lost';
  return (
    <View
      accessibilityLabel="Campo minato"
      style={{ width: size * state.cols, height: size * state.rows, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 6, overflow: 'hidden' }}
    >
      {state.cell.map((c, i) => (
        <Cell
          key={i}
          index={i}
          tone={((Math.floor(i / state.cols) + (i % state.cols)) % 2) as 0 | 1}
          state={c}
          mine={state.status !== 'ready' && state.mine[i]}
          adj={state.adj[i]}
          lost={lost}
          exploded={state.exploded === i}
          size={size}
          theme={theme}
          onPress={handlePress}
          onLongPress={handleLong}
        />
      ))}
    </View>
  );
}

/** Scelta del tema delle caselle, con un'anteprima 3×3 (coperte, scoperte, un numero e una bandierina). */
export function MinesThemePicker() {
  const theme = useMinesStore((s) => s.theme);
  const setTheme = useMinesStore((s) => s.setTheme);
  const SQ = 22;
  const preview: { open: boolean; n?: number; flag?: boolean }[] = [
    { open: false },
    { open: false, flag: true },
    { open: false },
    { open: true, n: 1 },
    { open: true, n: 2 },
    { open: false },
    { open: true },
    { open: true, n: 1 },
    { open: true, n: 3 },
  ];
  return (
    <View className="flex-row gap-3">
      {MINES_THEMES.map((t) => {
        const active = t === theme;
        const tiles = TILE_IMAGES[t];
        return (
          <Pressable
            key={t}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={MINES_THEME_LABELS[t]}
            onPress={() => setTheme(t)}
            className={`flex-1 items-center gap-2 rounded-3xl p-3 active:opacity-70 ${
              active
                ? 'border-2 border-indigo-600 bg-indigo-50 dark:border-sky-400 dark:bg-neutral-800'
                : 'border-2 border-transparent bg-slate-100 dark:bg-neutral-900'
            }`}
          >
            <View style={{ width: SQ * 3, height: SQ * 3, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 6, overflow: 'hidden' }}>
              {preview.map((p, i) => (
                <View key={i} style={{ width: SQ, height: SQ, alignItems: 'center', justifyContent: 'center' }}>
                  <Image source={(p.open ? tiles.open : tiles.hidden)[i % 2]} style={{ position: 'absolute', width: SQ, height: SQ }} />
                  {p.flag && <MaterialCommunityIcons name="flag-variant" size={SQ * 0.62} color={FLAG_COLOR[t]} />}
                  {p.n && <Text style={{ fontSize: SQ * 0.62, fontWeight: '800', color: NUMBER_COLORS[t][p.n - 1] }}>{p.n}</Text>}
                </View>
              ))}
            </View>
            <AppText className="font-semibold">{MINES_THEME_LABELS[t]}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Riepilogo di fine partita. */
export function MinesResultModal({
  won,
  ms,
  record,
  onNew,
  onMenu,
  onClose,
}: {
  won: boolean;
  ms: number;
  /** Nuovo tempo migliore. */
  record: boolean;
  onNew: () => void;
  onMenu: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm items-center gap-2 rounded-3xl bg-white p-6 dark:bg-neutral-900">
          {won ? <Ionicons name="trophy" size={48} color="#f59e0b" /> : <MaterialCommunityIcons name="mine" size={48} color={colors.muted} />}
          <AppText variant="title" className="text-center">
            {won ? 'Campo sminato!' : 'Boom! Hai perso'}
          </AppText>
          <AppText variant="muted" className="text-center">
            {won ? `Tempo ${formatTime(ms)}${record ? ' · nuovo record!' : ''}` : `Dopo ${formatTime(ms)}`}
          </AppText>
          <Button title="Nuova partita" onPress={onNew} className="mt-3 self-stretch" />
          <Button title="Torna al menu" variant="secondary" onPress={onMenu} className="self-stretch" />
          <Pressable accessibilityRole="button" onPress={onClose} className="min-h-11 justify-center">
            <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Guarda il campo</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
