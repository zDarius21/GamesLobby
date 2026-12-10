import { ReactNode, useEffect } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Ingrandimento massimo. */
export const MAX_ZOOM = 4;

/**
 * Riquadro che si ingrandisce pizzicando con due dita (attorno al punto tra le dita) e, quando è
 * ingrandito, si sposta trascinando con un dito. I tocchi brevi arrivano al contenuto come sempre.
 * Cambiando `resetKey` torna come all'inizio.
 */
export function ZoomView({
  width,
  height,
  resetKey,
  onZoomChange,
  children,
}: {
  width: number;
  height: number;
  resetKey: string | number;
  /** Chiamata quando si passa da non ingrandito a ingrandito e viceversa. */
  onZoomChange?: (zoomed: boolean) => void;
  children: ReactNode;
}) {
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  // valori all'inizio del gesto: ingrandimento, spostamento e punto tra le dita
  const start = useSharedValue({ s: 1, x: 0, y: 0, fx: 0, fy: 0 });

  /** Lo spostamento non può portare il bordo del contenuto dentro il riquadro. */
  const clampT = (t: number, s: number, len: number) => {
    'worklet';
    const m = ((s - 1) * len) / 2;
    return Math.min(m, Math.max(-m, t));
  };

  const pinch = usePinchGesture({
    onActivate: (e) => {
      'worklet';
      start.value = { s: scale.value, x: tx.value, y: ty.value, fx: e.focalX - width / 2, fy: e.focalY - height / 2 };
    },
    onUpdate: (e) => {
      'worklet';
      const st = start.value;
      const s = Math.min(MAX_ZOOM, Math.max(1, st.s * e.scale));
      // il punto del contenuto che era tra le dita resta tra le dita (e le segue se si spostano)
      const fx = e.focalX - width / 2;
      const fy = e.focalY - height / 2;
      tx.value = clampT(fx - (s * (st.fx - st.x)) / st.s, s, width);
      ty.value = clampT(fy - (s * (st.fy - st.y)) / st.s, s, height);
      scale.value = s;
    },
  });

  const pan = usePanGesture({
    maxPointers: 1,
    minDistance: 8,
    onActivate: () => {
      'worklet';
      start.value = { ...start.value, x: tx.value, y: ty.value };
    },
    onUpdate: (e) => {
      'worklet';
      if (scale.value <= 1) return;
      tx.value = clampT(start.value.x + e.translationX, scale.value, width);
      ty.value = clampT(start.value.y + e.translationY, scale.value, height);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan);

  // nuova partita (o tasto per tornare al 100%): si torna come all'inizio
  useEffect(() => {
    scale.value = withTiming(1, { duration: 200 });
    tx.value = withTiming(0, { duration: 200 });
    ty.value = withTiming(0, { duration: 200 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  useAnimatedReaction(
    () => scale.value > 1.01,
    (zoomed, prev) => {
      if (onZoomChange && zoomed !== prev) scheduleOnRN(onZoomChange, zoomed);
    },
  );

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false} style={{ width, height, overflow: 'hidden', borderRadius: 6 }}>
        <Animated.View style={[{ width, height }, style]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}
