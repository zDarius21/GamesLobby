import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '@/ui/theme';
import { clockTime, UNREADABLE_TEXT } from '../format';
import type { ChatMessage } from '../store';

/** Bolla di un messaggio di testo, nello stile della chat delle stanze. */
export function MessageBubble({
  message,
  mine,
  showName,
  onRetry,
}: {
  message: ChatMessage;
  mine: boolean;
  showName: boolean;
  onRetry?: () => void;
}) {
  const { colors, isDark } = useTheme();
  const otherBubble = isDark ? '#262626' : '#f1f5f9';
  const failed = message.status === 'failed';
  const unreadable = message.text === null;
  const bg = failed ? (isDark ? '#7f1d1d' : '#fee2e2') : mine ? '#4f46e5' : otherBubble;
  const fg = failed ? colors.text : mine ? '#fff' : colors.text;
  const meta = failed ? colors.danger : mine ? 'rgba(255,255,255,0.7)' : colors.muted;

  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: showName ? 6 : 2 }}>
      {showName && (
        <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginLeft: 6, marginBottom: 2 }}>
          @{message.username ?? 'qualcuno'}
        </Text>
      )}
      <View style={{ maxWidth: '82%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: bg }}>
        <Text
          selectable={!unreadable}
          style={{ color: unreadable ? (mine ? 'rgba(255,255,255,0.8)' : colors.muted) : fg, fontSize: 15, fontStyle: unreadable ? 'italic' : 'normal' }}
        >
          {unreadable ? UNREADABLE_TEXT : message.text}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, marginTop: 2 }}>
          {message.status === 'pending' && (
            <Ionicons name="time-outline" size={11} color={meta} accessibilityLabel="In invio" />
          )}
          {failed && <Ionicons name="alert-circle" size={12} color={colors.danger} accessibilityLabel="Non inviato" />}
          <Text style={{ color: meta, fontSize: 10 }}>{clockTime(message.created_at)}</Text>
        </View>
      </View>
      {failed && (
        <Pressable accessibilityRole="button" accessibilityLabel="Riprova a inviare" onPress={onRetry} hitSlop={8}>
          <Text style={{ color: colors.danger, fontSize: 12, marginTop: 3, marginRight: 4 }}>
            {message.error ?? 'Non inviato'} · <Text style={{ fontWeight: '700' }}>Riprova</Text>
          </Text>
        </Pressable>
      )}
    </View>
  );
}

/** Messaggio di sistema (gruppo creato, membro aggiunto…): centrato e grigio. */
export function SystemLine({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', marginVertical: 6 }}>
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', paddingHorizontal: 24 }}>{text}</Text>
    </View>
  );
}

/** Separatore del giorno. */
export function DaySeparator({ label }: { label: string }) {
  const { colors, isDark } = useTheme();
  return (
    <View style={{ alignItems: 'center', marginVertical: 10 }}>
      <Text
        style={{
          color: colors.muted,
          fontSize: 12,
          fontWeight: '600',
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderRadius: 999,
          backgroundColor: isDark ? '#171717' : '#f1f5f9',
          overflow: 'hidden',
        }}
      >
        {label}
      </Text>
    </View>
  );
}
