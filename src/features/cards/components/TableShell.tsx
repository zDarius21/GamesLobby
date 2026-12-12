import Ionicons from '@expo/vector-icons/Ionicons';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { TABLE_TEXTURES } from '../tableTextures';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/ui/components';
import { TABLE_BACKGROUNDS, useCardPrefs } from '../prefs';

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
  const background = useCardPrefs((p) => p.tableBackground);
  const bg = theme === 'felt' ? (TABLE_BACKGROUNDS[background] ?? TABLE_BACKGROUNDS.verde) : THEMES[theme];
  const texture = theme === 'felt' ? TABLE_TEXTURES[background] : undefined;
  return (
    <View style={{ flex: 1, backgroundColor: bg.base }}>
      <StatusBar hidden />
      <NavigationBar hidden />
      {'grain' in bg && bg.grain && <WoodGrain />}
      {/* texture: stirata a tutto schermo (così la cucitura della pelle resta sempre visibile) */}
      {texture && (
        <Image source={texture} resizeMode="stretch" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, width: '100%', height: '100%' }} />
      )}
      {/* luce al centro del tavolo, per dare profondità al panno */}
      {!texture && (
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
      )}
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
          // con più di 4 giocatori (Arcobaleno online) i punteggi vanno su due righe
          <View className="mb-1 flex-row flex-wrap gap-1.5">
            {scores.map((sc, i) => (
              <View
                key={i}
                style={scores.length > 4 ? { flexBasis: '23%' } : undefined}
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

/** Venature del legno: strisce orizzontali appena più chiare o più scure. */
function WoodGrain() {
  const bands = [0.06, -0.08, 0.04, -0.05, 0.09, -0.04, 0.05, -0.09, 0.03, -0.06, 0.07, -0.05, 0.04, -0.07];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      {bands.map((o, i) => (
        <View
          key={i}
          style={{
            flex: i % 3 === 0 ? 1.6 : 1,
            backgroundColor: o > 0 ? `rgba(255,214,170,${o})` : `rgba(0,0,0,${-o})`,
          }}
        />
      ))}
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
