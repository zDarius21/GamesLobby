import { useCallback, useEffect, useState } from 'react';

/** Secondi da aspettare prima di poter invitare di nuovo la stessa persona. */
export const REINVITE_SECONDS = 20;

/**
 * Inviti agli amici dalle sale d'attesa: dopo un invito il tasto resta spento per {@link REINVITE_SECONDS}
 * secondi (con il conto alla rovescia), poi si può invitare di nuovo.
 */
export function useInviteCooldown() {
  const [until, setUntil] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const counting = Object.values(until).some((t) => t > now);

  // il conto alla rovescia gira solo finché c'è un invito in attesa
  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [counting]);

  const mark = useCallback((userId: string) => {
    const t = Date.now();
    setNow(t);
    setUntil((u) => ({ ...u, [userId]: t + REINVITE_SECONDS * 1000 }));
  }, []);

  /** Secondi che mancano per poter invitare di nuovo (0: si può). */
  const secondsLeft = (userId: string) => Math.max(0, Math.ceil(((until[userId] ?? 0) - now) / 1000));

  return {
    mark,
    secondsLeft,
    /** Testo del tasto: «Invita», «Invitato · 15s» o «Invita di nuovo». */
    label: (userId: string) => {
      const s = secondsLeft(userId);
      if (s > 0) return `Invitato · ${s}s`;
      return userId in until ? 'Invita di nuovo' : 'Invita';
    },
  };
}
