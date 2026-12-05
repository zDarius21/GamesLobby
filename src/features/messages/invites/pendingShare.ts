/**
 * Invito in sospeso: dal tasto «Gioca» di una chat si sceglie un gioco e si va a crearne la stanza; appena chi l'ha
 * creata è nella sala d'attesa di quel gioco, ShareToChat manda l'invito a quella chat. Solo in memoria, valido
 * 10 minuti; si cancella al cambio di account (store della chat, setUser).
 */
import { create } from 'zustand';
import type { InviteKind } from './games';

export const PENDING_SHARE_TTL_MS = 10 * 60 * 1000;

export interface PendingShare {
  conversationId: string;
  /** Nome già decifrato (gruppo) o «@username», per il messaggio «Invito inviato in …». */
  conversationName: string;
  /** Gioco scelto in GamePicker: tipo di stanza e id (gioco di carte, 'chess', 'sudoku' o gioco del giorno). */
  kind: InviteKind;
  game: string;
  setAt: number;
}

/** La sala d'attesa in cui si trova ShareToChat. */
export interface ShareTarget {
  kind: InviteKind;
  game: string;
  isHost: boolean;
}

/** Ancora valido? (non oltre 10 minuti, e non nel futuro se l'orologio è cambiato) */
export function isPendingValid(p: PendingShare | null, now: number = Date.now()): p is PendingShare {
  return !!p && now >= p.setAt && now - p.setAt <= PENDING_SHARE_TTL_MS;
}

/** Si manda da solo in questa sala d'attesa? Solo se valido, dello stesso gioco e se l'utente ha creato la stanza. */
export function matchesPending(p: PendingShare | null, target: ShareTarget, now: number = Date.now()): p is PendingShare {
  return isPendingValid(p, now) && target.isHost && p.kind === target.kind && p.game === target.game;
}

interface PendingShareState {
  pending: PendingShare | null;
  set: (conversationId: string, conversationName: string, kind: InviteKind, game: string) => void;
  clear: () => void;
  /**
   * Se l'invito vale per questa sala d'attesa lo restituisce e lo cancella (così parte una volta sola).
   * Altrimenti ritorna null e lo lascia lì finché non scade (uno scaduto si cancella).
   */
  takeFor: (target: ShareTarget) => PendingShare | null;
}

export const usePendingShare = create<PendingShareState>((set, get) => ({
  pending: null,
  set: (conversationId, conversationName, kind, game) =>
    set({ pending: { conversationId, conversationName, kind, game, setAt: Date.now() } }),
  clear: () => set({ pending: null }),
  takeFor: (target) => {
    const p = get().pending;
    if (!p) return null;
    if (!isPendingValid(p)) {
      set({ pending: null });
      return null;
    }
    if (!matchesPending(p, target)) return null;
    set({ pending: null });
    return p;
  },
}));
