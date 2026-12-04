/**
 * Invito in sospeso: dal tasto «Gioca» di una chat si sceglie un gioco e si va a crearne la stanza; appena si è nella
 * sala d'attesa, ShareToChat manda l'invito a quella chat. Solo in memoria, valido 10 minuti.
 */
import { create } from 'zustand';

export const PENDING_SHARE_TTL_MS = 10 * 60 * 1000;

export interface PendingShare {
  conversationId: string;
  /** Nome già decifrato (gruppo) o «@username», per il messaggio «Invito inviato in …». */
  conversationName: string;
  setAt: number;
}

/** Ancora valido? (non oltre 10 minuti, e non nel futuro se l'orologio è cambiato) */
export function isPendingValid(p: PendingShare | null, now: number = Date.now()): p is PendingShare {
  return !!p && now >= p.setAt && now - p.setAt <= PENDING_SHARE_TTL_MS;
}

interface PendingShareState {
  pending: PendingShare | null;
  set: (conversationId: string, conversationName: string) => void;
  clear: () => void;
  /** Ritorna l'invito valido e lo cancella (così si manda una volta sola); null se non c'è o è scaduto. */
  take: () => PendingShare | null;
}

export const usePendingShare = create<PendingShareState>((set, get) => ({
  pending: null,
  set: (conversationId, conversationName) => set({ pending: { conversationId, conversationName, setAt: Date.now() } }),
  clear: () => set({ pending: null }),
  take: () => {
    const p = get().pending;
    if (p) set({ pending: null });
    return isPendingValid(p) ? p : null;
  },
}));
