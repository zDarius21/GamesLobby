import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, View } from 'react-native';
import { formatTime } from '@/lib/format';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { DIFFICULTY_LABELS } from '../engine/types';
import type { GameSession } from '../types';

/**
 * Copre la griglia durante la pausa (così non si può "studiare" il puzzle col timer fermo).
 * `onExit`: esce lasciando la partita in pausa, da riprendere dopo; `onAbandon`: la chiude.
 */
export function PauseOverlay({
  onResume,
  onExit,
  onAbandon,
  abandonLabel,
}: {
  onResume: () => void;
  onExit: () => void;
  onAbandon: () => void;
  abandonLabel: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="absolute inset-0 items-center justify-center gap-4 rounded-lg bg-white dark:bg-black">
      <Ionicons name="pause-circle-outline" size={64} color={colors.muted} />
      <AppText variant="heading">Partita in pausa</AppText>
      <Button title="Riprendi" icon="play" onPress={onResume} className="w-56" />
      <Button title="Esci e riprendi dopo" icon="exit-outline" variant="secondary" onPress={onExit} className="w-56" />
      <Button title={abandonLabel} icon="flag-outline" variant="danger" onPress={onAbandon} className="w-56" />
    </View>
  );
}

export function WinModal({
  session,
  onNewGame,
  onHome,
}: {
  session: GameSession;
  onNewGame: () => void;
  onHome: () => void;
}) {
  const { colors } = useTheme();
  const stats = [
    { label: 'Tempo', value: formatTime(session.elapsedMs) },
    { label: 'Errori', value: String(session.board.mistakes) },
    { label: 'Suggerimenti', value: String(session.board.hintsUsed) },
  ];
  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm items-center gap-5 rounded-3xl bg-white p-6 dark:bg-neutral-900">
          <Ionicons name="trophy" size={56} color={colors.accent} />
          <View className="items-center gap-1">
            <AppText variant="title">Complimenti!</AppText>
            <AppText variant="muted">Sudoku {DIFFICULTY_LABELS[session.difficulty]} completato</AppText>
          </View>
          <View className="w-full flex-row gap-2">
            {stats.map((s) => (
              <View key={s.label} className="flex-1 items-center rounded-2xl bg-slate-100 py-3 dark:bg-neutral-800">
                <AppText variant="heading">{s.value}</AppText>
                <AppText variant="caption">{s.label}</AppText>
              </View>
            ))}
          </View>
          <View className="w-full gap-2">
            <Button title="Nuova partita" icon="refresh" onPress={onNewGame} />
            <Button title="Torna alla home" variant="secondary" onPress={onHome} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
