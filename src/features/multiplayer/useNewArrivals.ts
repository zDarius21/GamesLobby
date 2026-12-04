import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';

/** Per quanto resta "appena entrato" un giocatore (deve coprire l'animazione di JoinPulse). */
const FRESH_MS = 1500;

/**
 * Sala d'attesa: chi è appena entrato. Quando nella lista compare un giocatore nuovo (diverso da me)
 * il telefono vibra e il suo id resta nell'insieme restituito per circa un secondo e mezzo, così la sua
 * riga può animarsi. Al primo caricamento della lista non succede niente: chi c'era già non è "nuovo".
 */
export function useNewArrivals(userIds: readonly string[], me: string): ReadonlySet<string> {
  const prev = useRef<Set<string> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const key = [...userIds].sort().join(',');

  useEffect(() => {
    const now = new Set(key ? key.split(',') : []);
    const before = prev.current;
    prev.current = now;
    if (!before) return;
    const arrived = [...now].filter((id) => id !== me && !before.has(id));
    if (arrived.length === 0) return;

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setFresh((s) => new Set([...s, ...arrived]));
    timers.current.push(
      setTimeout(() => {
        setFresh((s) => {
          const next = new Set(s);
          arrived.forEach((id) => next.delete(id));
          return next;
        });
      }, FRESH_MS),
    );
  }, [key, me]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  return fresh;
}
