/**
 * Messaggi rapidi della chat delle stanze: si contano quelli mandati (salvati sul telefono) e i più usati
 * vanno per primi.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Frasi pronte, per scrivere al volo durante la partita (in quest'ordine finché non se ne usa nessuna). */
export const QUICK_MESSAGES = [
  'Ciao! 👋',
  'Bella! 👏',
  'Dai! 💪',
  'Ops 😅',
  'Che fortuna! 🍀',
  'Rivincita? 🔁',
  'GG 🤝',
  'Dio cane😡',
  'Sei insensato😲',
  'Talletni cangr',
  'Sculato',
];

interface QuickMessageStats {
  /** Quante volte è stata mandata ogni frase. */
  counts: Record<string, number>;
  /** Da chiamare a ogni messaggio inviato: conta solo se è uno dei messaggi rapidi. */
  recordSent: (body: string) => void;
}

export const useQuickMessageStats = create<QuickMessageStats>()(
  persist(
    (set) => ({
      counts: {},
      recordSent: (body) => {
        if (!QUICK_MESSAGES.includes(body)) return;
        set((s) => ({ counts: { ...s.counts, [body]: (s.counts[body] ?? 0) + 1 } }));
      },
    }),
    { name: 'chat.quick.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** Messaggi rapidi dal più mandato al meno; a parità resta l'ordine dell'elenco. */
export function sortQuickMessages(counts: Record<string, number>): string[] {
  return QUICK_MESSAGES.map((q, i) => ({ q, i, n: counts[q] ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.q);
}
