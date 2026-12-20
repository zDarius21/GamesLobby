/** Partite online: la mia mossa calcolata sul telefono, per mostrarla prima che risponda il server. */
import { applyMove, CardMove, CardState } from '../engine/auto';
import { HIDDEN } from '../engine/views';

/** Giochi in cui la mossa si può prevedere (vedi predictMove). */
const PREDICTABLE = new Set<CardState['kind']>(['trick', 'scopa', 'uno', 'burraco', 'scala40']);

/**
 * La partita dopo la mia mossa (io sono il posto 0 della vista), oppure null se dalla vista non si può sapere.
 * La vista ha le carte degli altri e il mazzo coperti, quindi non si prevede:
 * - una mossa che mi fa pescare dal mazzo (mi arriverebbe una carta coperta);
 * - una mossa che chiude la smazzata (i punti dipendono da carte che non vedo);
 * - poker e blackjack (carte comuni e banco escono dal mazzo).
 * Se pescano gli altri (UNO: +2, +4, penalità) le loro carte restano coperte: si vede solo quante sono.
 * Quando arriva la vista del server prende il posto di questa.
 */
export function predictMove(state: CardState, m: CardMove): CardState | null {
  if (!PREDICTABLE.has(state.kind)) return null;
  try {
    const next = applyMove(state, 0, m);
    if (next.phase === 'handOver' || next.phase === 'gameOver') return null;
    const mine: unknown = 'hands' in next ? next.hands[0] : null;
    if (!Array.isArray(mine) || mine.includes(HIDDEN)) return null;
    return next;
  } catch {
    // mossa non valida: la valuta comunque il server
    return null;
  }
}
