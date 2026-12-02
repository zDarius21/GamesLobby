import { Image, Pressable, View } from 'react-native';
import { TABLE_TEXTURES } from '../tableTextures';
import { AppText } from '@/ui/components';
import { TABLE_BACKGROUNDS, TableBackground, useCardPrefs } from '../prefs';

/** Scelta dello sfondo del tavolo, con un'anteprima di ogni panno. */
export function TablePicker() {
  const current = useCardPrefs((p) => p.tableBackground);
  const setBackground = useCardPrefs((p) => p.setTableBackground);
  return (
    <View className="flex-row flex-wrap gap-3">
      {(Object.keys(TABLE_BACKGROUNDS) as TableBackground[]).map((k) => {
        const bg = TABLE_BACKGROUNDS[k];
        const texture = TABLE_TEXTURES[k];
        const active = k === current;
        return (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Tavolo ${bg.label}`}
            onPress={() => setBackground(k)}
            style={{ width: '47%', flexGrow: 1 }}
            className={`items-center gap-2 rounded-3xl p-3 active:opacity-70 ${
              active ? 'border-2 border-indigo-600 bg-indigo-50 dark:border-sky-400 dark:bg-neutral-800' : 'border-2 border-transparent bg-slate-100 dark:bg-neutral-900'
            }`}
          >
            <View style={{ width: '100%', height: 56, borderRadius: 14, overflow: 'hidden', backgroundColor: bg.base }}>
              {bg.grain && (
                <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
                  {[0.07, -0.08, 0.05, -0.06, 0.08, -0.05].map((o, i) => (
                    <View key={i} style={{ flex: 1, backgroundColor: o > 0 ? `rgba(255,214,170,${o})` : `rgba(0,0,0,${-o})` }} />
                  ))}
                </View>
              )}
              {texture ? (
                <Image source={texture} resizeMode="cover" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} />
              ) : (
                <View
                  style={{ position: 'absolute', left: '10%', right: '10%', top: '18%', bottom: '18%', borderRadius: 999, backgroundColor: bg.glow, opacity: 0.55 }}
                />
              )}
              {/* due carte coperte, per farsi un'idea */}
              <View style={{ position: 'absolute', top: 12, left: '50%', marginLeft: -20, flexDirection: 'row' }}>
                {[0, 1].map((i) => (
                  <View
                    key={i}
                    style={{
                      width: 18,
                      height: 30,
                      borderRadius: 3,
                      marginLeft: i ? -6 : 0,
                      backgroundColor: '#f8fafc',
                      borderWidth: 1,
                      borderColor: '#94a3b8',
                      transform: [{ rotate: i ? '8deg' : '-6deg' }],
                    }}
                  />
                ))}
              </View>
            </View>
            <AppText className="font-semibold">{bg.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
