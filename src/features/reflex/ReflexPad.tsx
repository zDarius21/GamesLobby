import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { toTry, type ReflexTry } from './engine';

const safe = (p: Promise<void>) => p.catch(() => {});
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const LOOK = {
  idle: { bg: '#4f46e5', icon: 'flash-outline' as const },
  waiting: { bg: '#dc2626', icon: 'hourglass-outline' as const },
  go: { bg: '#16a34a', icon: 'hand-left-outline' as const },
  busy: { bg: '#475569', icon: 'cloud-upload-outline' as const },
};

/**
 * Il riquadro del test: tocca per iniziare → rosso (aspetta) → verde dopo `wait` ms (tocca subito!).
 * Il tempo si misura dal tocco appena il dito appoggia (onTouchStart), non quando si alza.
 * Toccare durante il rosso è una partenza anticipata (risultato null).
 * `title` / `subtitle`: cosa scrivere mentre si aspetta di iniziare (es. il tempo del round prima).
 */
export function ReflexPad({
  wait,
  title,
  subtitle,
  busy,
  onResult,
}: {
  wait: number;
  title: string;
  subtitle: string;
  /** Risultato in invio (online): il riquadro non si tocca. */
  busy?: boolean;
  onResult: (t: ReflexTry) => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'waiting' | 'go'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const goAt = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  // il tempo parte quando il verde è davvero sullo schermo (il fotogramma dopo il cambio di colore)
  useEffect(() => {
    if (phase !== 'go') return;
    const id = requestAnimationFrame(() => {
      goAt.current = now();
    });
    return () => cancelAnimationFrame(id);
  }, [phase]);

  const touch = () => {
    if (busy) return;
    if (phase === 'idle') {
      setPhase('waiting');
      timer.current = setTimeout(() => {
        goAt.current = now();
        setPhase('go');
      }, wait);
      return;
    }
    if (phase === 'waiting') {
      if (timer.current) clearTimeout(timer.current);
      setPhase('idle');
      safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
      onResult(null);
      return;
    }
    const t = toTry(now() - goAt.current);
    setPhase('idle');
    safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    onResult(t);
  };

  const look = busy ? LOOK.busy : LOOK[phase];
  const big = busy ? 'Invio…' : phase === 'waiting' ? 'Aspetta il verde…' : phase === 'go' ? 'TOCCA!' : title;
  const small = busy ? '' : phase === 'waiting' ? 'Se tocchi adesso parti troppo presto' : phase === 'go' ? '' : subtitle;

  return (
    <View
      onTouchStart={touch}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${big}. ${small}`}
      style={{ flex: 1, borderRadius: 28, backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}
    >
      <Ionicons name={look.icon} size={phase === 'go' ? 72 : 56} color="rgba(255,255,255,0.9)" />
      <Text style={{ color: '#fff', fontSize: phase === 'go' ? 44 : 32, fontWeight: '900', textAlign: 'center' }}>{big}</Text>
      {!!small && <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 16, textAlign: 'center' }}>{small}</Text>}
    </View>
  );
}
