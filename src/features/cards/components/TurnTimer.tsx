import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Secondi per tirare una carta nei giochi a prese e nella Scopa; allo scadere se ne tira una a caso. */
export const TURN_SECONDS = 15;
/** Negli ultimi secondi la barra diventa rossa. */
const WARN_SECONDS = 3;

interface TurnTimerPrefs {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
}

export const useTurnTimerPrefs = create<TurnTimerPrefs>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (enabled) => set({ enabled }),
    }),
    { name: 'turn-timer.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** Scelta a caso (per la carta tirata allo scadere del tempo). */
export const pickRandom = <T,>(arr: T[]): T | undefined => (arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined);

/**
 * Conto alla rovescia del turno: una barra che si accorcia (rossa negli ultimi 3 secondi) e i secondi rimasti.
 * `turnKey`: cambia a ogni turno del giocatore, null quando non tocca a lui. Allo scadere chiama `onExpire` una volta.
 * Occupa sempre lo stesso spazio, così la mano non salta su e giù.
 */
export function TurnTimer({ turnKey, onExpire }: { turnKey: string | null; onExpire: () => void }) {
  const enabled = useTurnTimerPrefs((p) => p.enabled);
  const progress = useSharedValue(1);
  const [left, setLeft] = useState(TURN_SECONDS);
  const expire = useRef(onExpire);
  expire.current = onExpire;

  useEffect(() => {
    cancelAnimation(progress);
    progress.value = 1;
    if (!enabled || !turnKey) return;
    progress.value = withTiming(0, { duration: TURN_SECONDS * 1000, easing: Easing.linear });
    setLeft(TURN_SECONDS);
    const start = Date.now();
    const tick = setInterval(() => setLeft(Math.max(0, TURN_SECONDS - Math.floor((Date.now() - start) / 1000))), 250);
    const t = setTimeout(() => expire.current(), TURN_SECONDS * 1000);
    return () => {
      clearInterval(tick);
      clearTimeout(t);
    };
  }, [turnKey, enabled, progress]);

  const bar = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
    backgroundColor: progress.value < WARN_SECONDS / TURN_SECONDS ? '#ef4444' : '#fbbf24',
  }));

  if (!enabled) return null;
  return (
    <View style={{ width: '100%', height: 16, justifyContent: 'center', paddingHorizontal: 6 }}>
      {turnKey && (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          accessibilityLabel={`${left} secondi per tirare una carta`}
          accessibilityLiveRegion="none"
        >
          <View style={{ flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.3)' }}>
            <Animated.View style={[{ height: 6, borderRadius: 3 }, bar]} />
          </View>
          <Text style={{ width: 22, color: left <= WARN_SECONDS ? '#fca5a5' : '#fff', fontSize: 13, fontWeight: '800', textAlign: 'right' }}>{left}</Text>
        </View>
      )}
    </View>
  );
}
