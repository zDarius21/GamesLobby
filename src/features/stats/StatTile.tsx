import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { AppText, Card, IconName } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export function StatTile({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <Card className="min-h-28 flex-1 justify-between gap-2">
      <Ionicons name={icon} size={22} color={colors.accent} />
      <View>
        <AppText className="text-2xl font-bold tabular-nums">{value}</AppText>
        <AppText variant="caption">{label}</AppText>
      </View>
    </Card>
  );
}
