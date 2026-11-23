import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { MAX_LIVES } from '../types';

/** Cuori delle vite in Gara: pieni quelli rimasti, vuoti quelli persi. */
export function Lives({ mistakes, size = 20 }: { mistakes: number; size?: number }) {
  const left = Math.max(0, MAX_LIVES - mistakes);
  return (
    <View className="flex-row gap-0.5" accessibilityLabel={`${left} vite su ${MAX_LIVES}`}>
      {Array.from({ length: MAX_LIVES }, (_, k) => (
        <Ionicons key={k} name={k < left ? 'heart' : 'heart-outline'} size={size} color={k < left ? '#ef4444' : '#94a3b8'} />
      ))}
    </View>
  );
}
