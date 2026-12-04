import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

const FLASH = '#22c55e';

/**
 * Animazione della riga di un giocatore appena entrato in sala d'attesa: un piccolo "salto" (si ingrandisce
 * e torna com'era) e un lampo verde che svanisce. Parte ogni volta che `active` passa a true.
 * Con "Riduci movimento" attivo nel telefono Reanimated salta l'animazione.
 */
export function JoinPulse({ active, children }: { active: boolean; children: React.ReactNode }) {
  const scale = useSharedValue(1);
  const flash = useSharedValue(0);

  useEffect(() => {
    if (!active) return;
    scale.value = withSequence(withTiming(1.04, { duration: 140 }), withSpring(1, { damping: 8, stiffness: 180 }));
    flash.value = withSequence(withTiming(0.3, { duration: 140 }), withTiming(0, { duration: 1100 }));
  }, [active, scale, flash]);

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

  return (
    <Animated.View style={rowStyle}>
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, flashStyle]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // stesso raggio delle righe (rounded-2xl)
  flash: { borderRadius: 16, backgroundColor: FLASH },
});
