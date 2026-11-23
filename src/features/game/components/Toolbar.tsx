import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import type { IconName } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { MAX_HINTS } from '../engine/rules';
import { hapticFor, hapticSelect } from '../haptics';
import { useGameStore } from '../store/gameStore';

function Tool({
  icon,
  label,
  onPress,
  disabled,
  active,
  badge,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  badge?: string;
}) {
  const { colors } = useTheme();
  const color = active ? colors.accent : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-16 flex-1 items-center justify-center gap-1 rounded-2xl active:bg-slate-100 dark:active:bg-neutral-900 ${
        disabled ? 'opacity-35' : ''
      }`}
    >
      <View>
        <Ionicons name={icon} size={26} color={color} />
        {badge !== undefined && (
          <View
            className={`absolute -right-3 -top-1.5 min-w-5 items-center rounded-full px-1 ${
              active ? 'bg-indigo-600 dark:bg-sky-400' : 'bg-slate-400 dark:bg-neutral-700'
            }`}
          >
            <Text className="text-[10px] font-bold text-white dark:text-neutral-900">{badge}</Text>
          </View>
        )}
      </View>
      <Text
        className={`text-xs ${active ? 'font-semibold text-indigo-600 dark:text-sky-400' : 'text-slate-600 dark:text-neutral-300'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Toolbar() {
  const board = useGameStore((s) => s.session?.board);
  const noteMode = useGameStore((s) => s.noteMode);
  const { undo, redo, erase, hint, toggleNoteMode } = useGameStore.getState();
  if (!board) return null;
  const hintsLeft = MAX_HINTS - board.hintsUsed;

  return (
    <View className="flex-row">
      <Tool icon="arrow-undo-outline" label="Annulla" disabled={!board.past.length} onPress={() => { undo(); hapticSelect(); }} />
      <Tool icon="arrow-redo-outline" label="Ripeti" disabled={!board.future.length} onPress={() => { redo(); hapticSelect(); }} />
      <Tool icon="backspace-outline" label="Cancella" onPress={() => hapticFor(erase())} />
      <Tool
        icon="pencil-outline"
        label="Note"
        active={noteMode}
        badge={noteMode ? 'ON' : 'OFF'}
        onPress={() => { toggleNoteMode(); hapticSelect(); }}
      />
      <Tool
        icon="bulb-outline"
        label="Suggerimento"
        disabled={hintsLeft <= 0}
        badge={String(hintsLeft)}
        onPress={() => hapticFor(hint())}
      />
    </View>
  );
}
