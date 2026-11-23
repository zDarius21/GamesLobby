import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { digitCounts } from '../engine/rules';
import { hapticFor } from '../haptics';
import { useGameStore } from '../store/gameStore';

/** Tastierino 1–9: `counts[d]` = quante volte la cifra d è già piazzata correttamente. */
export function NumberPadView({
  counts,
  noteMode,
  onDigit,
}: {
  counts: number[];
  noteMode: boolean;
  onDigit: (d: number) => void;
}) {
  return (
    <View className="flex-row justify-between gap-1">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
        const done = counts[d] >= 9;
        return (
          <Pressable
            key={d}
            disabled={done}
            accessibilityRole="button"
            accessibilityLabel={noteMode ? `Nota ${d}` : `Inserisci ${d}`}
            onPress={() => onDigit(d)}
            className={`h-16 flex-1 items-center justify-center rounded-xl active:bg-slate-200 dark:active:bg-neutral-800 ${
              done ? 'opacity-0' : ''
            }`}
          >
            <Text
              className={
                noteMode
                  ? 'text-2xl text-slate-500 dark:text-neutral-400'
                  : 'text-3xl font-semibold text-blue-700 dark:text-sky-300'
              }
            >
              {d}
            </Text>
            <Text className="text-[10px] text-slate-400 dark:text-neutral-500">{9 - counts[d]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function NumberPad() {
  const board = useGameStore((s) => s.session?.board);
  const noteMode = useGameStore((s) => s.noteMode);
  const input = useGameStore((s) => s.input);
  const counts = useMemo(() => (board ? digitCounts(board) : new Array(10).fill(0)), [board]);
  return <NumberPadView counts={counts} noteMode={noteMode} onDigit={(d) => hapticFor(input(d))} />;
}
