import Ionicons from '@expo/vector-icons/Ionicons';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/ui/components';

/**
 * Partita a schermo intero: il tappeto verde copre tutto lo schermo e le barre di sistema
 * (stato e navigazione) sono nascoste; intestazione e punteggi stanno sopra il tavolo.
 */
export function TableShell({
  title,
  subtitle,
  onBack,
  onMenu,
  menuDisabled,
  scores,
  theme = 'felt',
  extra,
  children,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  onMenu: () => void;
  menuDisabled?: boolean;
  /** Punteggi da mostrare in alto (il primo è il tuo). */
  scores?: { label: string; value: number | string }[];
  /** `casino`: sala scura con moquette, per i giochi con un tavolo disegnato (poker). */
  theme?: 'felt' | 'casino';
  /** Tasti in più a destra, prima del menu (es. la chat). */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const bg = THEMES[theme];
  return (
    <View style={{ flex: 1, backgroundColor: bg.base }}>
      <StatusBar hidden />
      <NavigationBar hidden />
      {/* luce al centro del tavolo, per dare profondità al panno */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: '-20%',
          right: '-20%',
          top: '12%',
          bottom: '12%',
          borderRadius: 9999,
          backgroundColor: bg.glow,
          opacity: 0.55,
        }}
      />
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, paddingHorizontal: 12 }}>
        <View className="h-12 flex-row items-center justify-between">
          <RoundButton icon="chevron-back" label="Indietro" onPress={onBack} />
          <View className="flex-1 items-center px-2">
            <AppText className="text-base font-bold text-white" numberOfLines={1}>
              {title}
            </AppText>
            <AppText className="text-[11px] text-white/75" numberOfLines={1}>
              {subtitle}
            </AppText>
          </View>
          <View className="flex-row items-center gap-2">
            {extra}
            <RoundButton icon="ellipsis-horizontal" label="Opzioni partita" onPress={onMenu} disabled={menuDisabled} />
          </View>
        </View>

        {scores && scores.length > 0 && (
          <View className="mb-1 flex-row gap-1.5">
            {scores.map((sc, i) => (
              <View
                key={i}
                className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-full py-1 ${
                  i === 0 ? 'bg-white/20' : 'bg-black/20'
                }`}
              >
                <AppText className="text-[11px] text-white/80" numberOfLines={1}>
                  {sc.label}
                </AppText>
                <AppText className="text-sm font-bold tabular-nums text-white">{sc.value}</AppText>
              </View>
            ))}
          </View>
        )}

        <View className="flex-1 items-center">{children}</View>
      </SafeAreaView>
    </View>
  );
}

const THEMES = {
  felt: { base: '#065f46', glow: '#047857' },
  casino: { base: '#2a1012', glow: '#4a1c1f' },
} as const;

function RoundButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      className={`h-10 w-10 items-center justify-center rounded-full bg-black/20 active:opacity-60 ${disabled ? 'opacity-40' : ''}`}
    >
      <Ionicons name={icon} size={22} color="#fff" />
    </Pressable>
  );
}
