import { memo, useCallback, useMemo, useRef } from 'react';
import { PixelRatio, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@/ui/theme';
import { PEERS, boxOf, colOf, rowOf } from '../engine/types';
import { hapticSelect } from '../haptics';

type CellTone = 'given' | 'user' | 'wrong' | 'hinted' | 'pending';
type CellBg = 'none' | 'related' | 'same' | 'selected' | 'wrong';

const BG: Record<CellBg, string> = {
  none: 'bg-white dark:bg-black',
  related: 'bg-slate-200 dark:bg-neutral-800',
  same: 'bg-blue-200 dark:bg-blue-900',
  selected: 'bg-blue-300 dark:bg-blue-700',
  wrong: 'bg-red-200 dark:bg-red-950',
};

const TONE: Record<CellTone, string> = {
  given: 'font-medium text-slate-900 dark:text-neutral-200',
  user: 'font-bold text-blue-700 dark:text-sky-300',
  wrong: 'text-red-600 dark:text-red-400',
  hinted: 'text-emerald-600 dark:text-emerald-400',
  pending: 'text-slate-400 dark:text-neutral-500',
};

export interface BoardViewProps {
  values: number[];
  notes: number[];
  /** Celle non modificabili mostrate come indizi. */
  given: boolean[];
  wrong: boolean[];
  hinted?: boolean[];
  /** In attesa di conferma dal server. */
  pending?: boolean[];
  /** Colore del testo per cella (es. colore del giocatore in Cooperativa). */
  colors?: (string | null)[];
  selected: number | null;
  onSelect: (i: number) => void;
}

interface CellProps {
  index: number;
  value: number;
  notes: number;
  tone: CellTone;
  bg: CellBg;
  color: string | null;
  size: number;
  highlightDigit: number;
  /** Note in conflitto (cifra già presente in riga, colonna o riquadro), bitmask. */
  badNotes: number;
  onPress: (i: number) => void;
}

const Cell = memo(function Cell({ index, value, notes, tone, bg, color, size, highlightDigit, badNotes, onPress }: CellProps) {
  const r = rowOf(index);
  const c = colOf(index);
  const noteSize = Math.max(8, Math.floor(size / 3.6));

  return (
    <Pressable
      onPress={() => onPress(index)}
      accessibilityLabel={`Riga ${r + 1}, colonna ${c + 1}${value ? `, ${value}` : ', vuota'}`}
      className={`items-center justify-center ${BG[bg]}`}
      style={{ width: size, height: size }}
    >
      {value ? (
        <Text
          className={TONE[tone]}
          style={[{ fontSize: size * 0.55 }, color && tone === 'user' ? { color, fontWeight: '600' } : null]}
        >
          {value}
        </Text>
      ) : notes ? (
        <View className="h-full w-full flex-row flex-wrap p-0.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
            const on = notes & (1 << d);
            const hl = on && d === highlightDigit;
            const bad = on && badNotes & (1 << d);
            return (
              <View key={d} className="items-center justify-center" style={{ width: '33.33%', height: '33.33%' }}>
                {on ? (
                  <Text
                    className={
                      bad
                        ? 'font-bold text-red-600 line-through dark:text-red-400'
                        : hl
                          ? 'font-bold text-blue-700 dark:text-sky-300'
                          : 'text-slate-500 dark:text-neutral-400'
                    }
                    style={{ fontSize: noteSize, lineHeight: noteSize + 1 }}
                  >
                    {d}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </Pressable>
  );
});

/**
 * Linee della griglia disegnate in uno strato sopra le celle (e non come bordi delle celle):
 * così tutte le celle hanno esattamente la stessa dimensione, le linee restano centrate
 * sui confini e si vedono anche sopra le celle evidenziate.
 */
const GridLines = memo(function GridLines({ size, thin, thick }: { size: number; thin: string; thick: string }) {
  const thinW = PixelRatio.roundToNearestPixel(1);
  const thickW = PixelRatio.roundToNearestPixel(2.5);
  const line = (k: number, w: number, color: string) => {
    const pos = PixelRatio.roundToNearestPixel(k * size - w / 2);
    return [
      <View key={`v${k}`} style={{ position: 'absolute', top: 0, bottom: 0, left: pos, width: w, backgroundColor: color }} />,
      <View key={`h${k}`} style={{ position: 'absolute', left: 0, right: 0, top: pos, height: w, backgroundColor: color }} />,
    ];
  };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: size * 9, height: size * 9 }}>
      {/* prima le sottili, poi le spesse che passano sopra gli incroci */}
      {[1, 2, 4, 5, 7, 8].flatMap((k) => line(k, thinW, thin))}
      {[3, 6].flatMap((k) => line(k, thickW, thick))}
    </View>
  );
});

/** Griglia 9×9 puramente presentazionale (usata da gioco singolo e multiplayer). */
export function BoardView({ values, notes, given, wrong, hinted, pending, colors, selected, onSelect }: BoardViewProps) {
  const { width } = useWindowDimensions();
  const { isDark } = useTheme();
  // Lato cella allineato ai pixel fisici: niente sfasamenti accumulati sulle 9 colonne.
  const size = PixelRatio.roundToNearestPixel(Math.floor(Math.min(width - 36, 520) / 9));
  const thin = isDark ? '#52525b' : '#cbd5e1';
  const thick = isDark ? '#d4d4d4' : '#334155';

  // Callback stabile: le celle memorizzate non si ridisegnano a ogni render.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const handlePress = useCallback((i: number) => {
    onSelectRef.current(i);
    hapticSelect();
  }, []);

  const cells = useMemo(() => {
    const selValue = selected !== null ? values[selected] : 0;
    return values.map((value, i) => {
      const isWrong = wrong[i];
      const tone: CellTone = given[i]
        ? 'given'
        : hinted?.[i]
          ? 'hinted'
          : isWrong
            ? 'wrong'
            : pending?.[i]
              ? 'pending'
              : 'user';
      let bg: CellBg = 'none';
      if (selected !== null) {
        if (i === selected) bg = 'selected';
        else if (isWrong && value === selValue) bg = 'wrong';
        else if (selValue && value === selValue) bg = 'same';
        else if (rowOf(i) === rowOf(selected) || colOf(i) === colOf(selected) || boxOf(i) === boxOf(selected))
          bg = 'related';
      }
      // Una nota è in conflitto se la stessa cifra è già nella riga, colonna o riquadro
      // (si considerano solo i numeri non sbagliati, per non dare indizi sulla soluzione).
      let badNotes = 0;
      if (!value && notes[i]) {
        for (const p of PEERS[i]) {
          const v = values[p];
          if (v && !wrong[p] && notes[i] & (1 << v)) badNotes |= 1 << v;
        }
      }
      return { value, notes: notes[i], tone, bg, color: colors?.[i] ?? null, selValue, badNotes };
    });
  }, [values, notes, given, wrong, hinted, pending, colors, selected]);

  return (
    <View className="self-center overflow-hidden rounded-lg" style={{ borderWidth: 2, borderColor: thick, width: size * 9 + 4 }}>
      <View className="flex-row flex-wrap" style={{ width: size * 9, height: size * 9 }}>
        {cells.map((c, i) => (
          <Cell
            key={i}
            index={i}
            value={c.value}
            notes={c.notes}
            tone={c.tone}
            bg={c.bg}
            color={c.color}
            size={size}
            highlightDigit={c.selValue}
            badNotes={c.badNotes}
            onPress={handlePress}
          />
        ))}
        <GridLines size={size} thin={thin} thick={thick} />
      </View>
    </View>
  );
}
