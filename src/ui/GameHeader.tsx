import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { AppText } from './components';
import { useTheme } from './theme';

/** Intestazione del menu di un gioco, con il ritorno alla lobby. */
export function GameHeader({ title, subtitle }: { title: string; subtitle: string }) {
  const { colors } = useTheme();
  return (
    <View className="pb-6 pt-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Torna ai giochi"
        hitSlop={8}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        className="-ml-1 mb-2 min-h-11 flex-row items-center gap-1 self-start active:opacity-60"
      >
        <Ionicons name="chevron-back" size={22} color={colors.accent} />
        <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Giochi</AppText>
      </Pressable>
      <AppText variant="title">{title}</AppText>
      <AppText variant="muted">{subtitle}</AppText>
    </View>
  );
}
