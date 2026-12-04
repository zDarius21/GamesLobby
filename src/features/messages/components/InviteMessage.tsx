import { Text, View } from 'react-native';
import { useTheme } from '@/ui/theme';
import type { InvitePayload } from '../api';
import { clockTime } from '../format';

/**
 * Invito a giocare in una chat. Per ora una scheda semplice con il gioco e il codice della stanza:
 * il tasto «Entra» lo aggiunge il lavoro sugli inviti dalla chat.
 */
export function InviteMessage({
  payload,
  mine,
  username,
  showName,
  createdAt,
}: {
  payload: InvitePayload | null;
  mine: boolean;
  username: string | null;
  showName: boolean;
  createdAt: string;
}) {
  const { colors, isDark } = useTheme();
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: 4 }}>
      {showName && (
        <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginLeft: 6, marginBottom: 2 }}>
          @{username ?? 'qualcuno'}
        </Text>
      )}
      <View
        accessible
        accessibilityLabel={`Invito a ${payload?.label ?? 'giocare'}, codice ${payload?.code ?? ''}`}
        style={{
          maxWidth: '82%',
          borderRadius: 16,
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderWidth: 1,
          borderColor: isDark ? '#92400e' : '#fde68a',
          backgroundColor: isDark ? '#451a03' : '#fffbeb',
          gap: 2,
        }}
      >
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>🎮 Invito a {payload?.label ?? 'giocare'}</Text>
        {!!payload?.code && (
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            Codice <Text style={{ fontWeight: '700', letterSpacing: 1, color: colors.text }}>{payload.code}</Text>
          </Text>
        )}
        <Text style={{ color: colors.muted, fontSize: 10, alignSelf: 'flex-end', marginTop: 2 }}>{clockTime(createdAt)}</Text>
      </View>
    </View>
  );
}
