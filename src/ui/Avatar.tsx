import { Image, View } from 'react-native';
import { AppText } from './components';
import { useTheme } from './theme';

/**
 * Foto profilo (o iniziale). Con `online` definito mostra in basso a destra un pallino:
 * verde se l'utente è online, grigio se è offline.
 */
export function Avatar({
  url,
  name,
  size = 88,
  online,
}: {
  url?: string | null;
  name?: string | null;
  size?: number;
  online?: boolean;
}) {
  const { colors } = useTheme();
  const initial = (name ?? '?').charAt(0).toUpperCase();
  const pic = url ? (
    <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2 }} />
  ) : (
    <View
      className="items-center justify-center bg-indigo-100 dark:bg-neutral-800"
      style={{ width: size, height: size, borderRadius: size / 2 }}
    >
      <AppText className="font-bold text-indigo-700 dark:text-sky-200" style={{ fontSize: size * 0.4 }}>
        {initial}
      </AppText>
    </View>
  );
  if (online === undefined) return pic;

  const dot = Math.max(10, Math.round(size * 0.3));
  return (
    <View style={{ width: size, height: size }}>
      {pic}
      <View
        accessible
        accessibilityLabel={online ? 'Online' : 'Offline'}
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          width: dot,
          height: dot,
          borderRadius: dot / 2,
          borderWidth: 2,
          borderColor: colors.surface,
          backgroundColor: online ? '#22c55e' : '#94a3b8',
        }}
      />
    </View>
  );
}
