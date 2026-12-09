/** Ordine delle carte in mano scelto dal giocatore (trascinandole), indipendente dallo stato della partita. */

/**
 * Mette le carte della mano nell'ordine scelto: quelle già ordinate restano al loro posto,
 * quelle nuove (appena pescate) vanno in fondo, a destra.
 */
export function applyOrder<T>(order: readonly T[], hand: readonly T[]): T[] {
  const inHand = new Set(hand);
  const known = new Set(order);
  return [...order.filter((c) => inHand.has(c)), ...hand.filter((c) => !known.has(c))];
}

/** Sposta `card` alla posizione `index` della lista. */
export function moveCard<T>(list: readonly T[], card: T, index: number): T[] {
  const rest = list.filter((c) => c !== card);
  const i = Math.max(0, Math.min(rest.length, index));
  return [...rest.slice(0, i), card, ...rest.slice(i)];
}

/** Indice del punto più vicino a `p` (per sapere su quale posto della mano si sta lasciando la carta). */
export function nearestSlot(slots: readonly { x: number; y: number }[], p: { x: number; y: number }): number {
  let best = 0;
  let bestD = Infinity;
  slots.forEach((s, i) => {
    const d = (s.x - p.x) ** 2 + (s.y - p.y) ** 2;
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}
