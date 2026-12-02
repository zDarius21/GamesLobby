import { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useAnimFactor } from '@/ui/animationSpeed';
import { COUNTRY_BOXES } from './countryBoxes';
import { countryOf, proximity } from './engine';

// Cartina generata da scripts/build-world-map.js (tenere allineati i valori).
const MAP = require('../../../assets/flags/world-map.png');
const MAP_W = 2048;
const MAP_H = 808;
const LAT_TOP = 84;
const LAT_BOTTOM = -58;

/** Posizione sulla cartina (0..1) di un punto. */
const toMap = (lat: number, lng: number) => ({
  x: (lng + 180) / 360,
  y: (LAT_TOP - Math.max(LAT_BOTTOM, Math.min(LAT_TOP, lat))) / (LAT_TOP - LAT_BOTTOM),
});

function proxColor(p: number): string {
  if (p >= 90) return '#d97706';
  if (p >= 70) return '#f59e0b';
  return '#64748b';
}

/** Spillo dello stato da indovinare, con un alone che pulsa. */
function Pin({ x, y }: { x: number; y: number }) {
  const f = useAnimFactor();
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1400 * f, easing: Easing.out(Easing.quad) }), -1, false);
  }, [pulse, f]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.6 * (1 - pulse.value),
    transform: [{ scale: 0.6 + pulse.value * 1.8 }],
  }));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x - 22, top: y - 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: '#dc2626' }, ring]} />
      <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: '#dc2626', borderWidth: 3, borderColor: '#fff' }} />
    </View>
  );
}

/**
 * Dove si trova lo stato: cartina ingrandita sulla sua zona, con lo spillo e i puntini degli stati provati.
 * Toccandola si passa al mondo intero e viceversa.
 */
export function LocationMap({ code, guesses = [], width, height }: { code: string; guesses?: string[]; width: number; height: number }) {
  const f = useAnimFactor();
  const [world, setWorld] = useState(false);
  const c = countryOf(code);
  const [w, s, e, n] = COUNTRY_BOXES[code] ?? [c.lng - 1, c.lat - 1, c.lng + 1, c.lat + 1];

  // Quanti gradi di longitudine si vedono: abbastanza per lo stato intero e un po' di contorno.
  // (In questa proiezione un grado è largo uguale in orizzontale e in verticale.)
  const aspect = width / height;
  const span = world ? 360 : Math.min(360, Math.max(24, (e - w) * 2.6, (n - s) * 2.6 * aspect));
  const imgW = (width * 360) / span;
  const imgH = (imgW * MAP_H) / MAP_W;
  const p = toMap(c.lat, c.lng);
  // centrata sullo stato, senza uscire dalla cartina
  const left = Math.min(0, Math.max(width - imgW, width / 2 - p.x * imgW));
  const top = imgH <= height ? (height - imgH) / 2 : Math.min(0, Math.max(height - imgH, height / 2 - p.y * imgH));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Cartina: ${c.name}. Tocca per ${world ? 'ingrandire' : 'vedere il mondo intero'}`}
      onPress={() => setWorld((v) => !v)}
    >
      <View style={{ width, height, borderRadius: 16, overflow: 'hidden', backgroundColor: '#aacdeb' }}>
        <Animated.View key={world ? 'mondo' : 'zona'} entering={FadeIn.duration(300 * f)} style={{ width, height }}>
          <Image source={MAP} style={{ position: 'absolute', left, top, width: imgW, height: imgH }} resizeMode="stretch" />
          {guesses
            .filter((g) => g !== code)
            .map((g) => {
              const gc = countryOf(g);
              const q = toMap(gc.lat, gc.lng);
              const x = left + q.x * imgW;
              const y = top + q.y * imgH;
              if (x < -6 || y < -6 || x > width + 6 || y > height + 6) return null;
              return (
                <View
                  key={g}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: x - 5,
                    top: y - 5,
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: proxColor(proximity(gc, c)),
                    borderWidth: 1.5,
                    borderColor: '#fff',
                  }}
                />
              );
            })}
          <Pin x={left + p.x * imgW} y={top + p.y * imgH} />
        </Animated.View>
        <View
          pointerEvents="none"
          style={{ position: 'absolute', right: 8, bottom: 8, borderRadius: 999, backgroundColor: 'rgba(15,23,42,0.7)', paddingHorizontal: 10, paddingVertical: 4 }}
        >
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '600' }}>{world ? 'Tocca per ingrandire' : 'Tocca per il mondo intero'}</Text>
        </View>
      </View>
    </Pressable>
  );
}
