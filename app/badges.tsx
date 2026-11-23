import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { BADGES } from '@/features/badges/catalog';
import { useBadgeCheck } from '@/features/badges/useBadgeCheck';
import { myBadges } from '@/features/daily/api';
import { formatDate } from '@/lib/format';
import { AppText, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function BadgesScreen() {
  const { colors } = useTheme();
  const checkBadges = useBadgeCheck();
  const [earned, setEarned] = useState<Record<string, string> | null>(null);

  useFocusEffect(
    useCallback(() => {
      checkBadges()
        .then(() => myBadges())
        .then((list) => setEarned(Object.fromEntries(list.map((b) => [b.badge_id, b.earned_at]))))
        .catch(() => setEarned({}));
    }, [checkBadges]),
  );

  if (!earned) return <ActivityIndicator className="mt-16" color={colors.accent} />;
  const count = BADGES.filter((b) => earned[b.id]).length;

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <AppText variant="muted" className="py-4 text-center">
        {count} di {BADGES.length} sbloccati
      </AppText>
      <View className="flex-row flex-wrap justify-between gap-y-3">
        {BADGES.map((b) => {
          const at = earned[b.id];
          return (
            <View
              key={b.id}
              className="w-[48.5%] items-center gap-2 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900"
              style={{ opacity: at ? 1 : 0.45 }}
            >
              <View className="h-16 w-16 items-center justify-center rounded-full" style={{ backgroundColor: at ? b.color + '26' : 'transparent' }}>
                <Ionicons name={at ? b.icon : 'lock-closed'} size={34} color={at ? b.color : colors.muted} />
              </View>
              <AppText className="text-center font-semibold">{b.title}</AppText>
              <AppText variant="caption" className="text-center">
                {b.description}
              </AppText>
              {at && (
                <AppText variant="caption" className="font-medium">
                  {formatDate(at)}
                </AppText>
              )}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
