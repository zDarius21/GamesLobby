import { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/** Tasto delle tastiere dei giochi: si abbassa un attimo quando lo premi. */
export function KeyButton({
  width,
  height,
  bg,
  fg,
  text,
  onPress,
  onLongPress,
  label,
  disabled,
  fontSize,
  children,
}: {
  width: number;
  height: number;
  bg: string;
  fg: string;
  /** Scritta del tasto (in alternativa a `children`, es. un'icona). */
  text?: string;
  onPress: () => void;
  onLongPress?: () => void;
  label: string;
  disabled?: boolean;
  fontSize?: number;
  children?: ReactNode;
}) {
  const s = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      onPressIn={() => (s.value = withTiming(0.9, { duration: 60 }))}
      onPressOut={() => (s.value = withTiming(1, { duration: 120 }))}
      hitSlop={{ top: 3, bottom: 3 }}
    >
      <Animated.View
        style={[
          { width, height, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' },
          style,
        ]}
      >
        {children ?? (
          <Text
            numberOfLines={1}
            style={{ width, textAlign: 'center', color: fg, fontWeight: '800', fontSize: fontSize ?? Math.min(20, width * 0.55) }}
          >
            {text}
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

/** Messaggio breve sopra il gioco (errori, avvisi): colori fissi, leggibile in tema chiaro e scuro. */
export function Toast({ message, tone = 'info' }: { message: string | null; tone?: 'info' | 'error' }) {
  if (!message) return null;
  return (
    <View
      style={{
        borderRadius: 999,
        paddingHorizontal: 14,
        paddingVertical: 6,
        backgroundColor: tone === 'error' ? '#dc2626' : '#1e293b',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.15)',
      }}
    >
      <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 }} numberOfLines={2}>
        {message}
      </Text>
    </View>
  );
}
