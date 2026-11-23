import { Image, View } from 'react-native';
import { AppText } from './components';

export function Avatar({ url, name, size = 88 }: { url?: string | null; name?: string | null; size?: number }) {
  const initial = (name ?? '?').charAt(0).toUpperCase();
  return url ? (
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
}
