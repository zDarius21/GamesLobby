/** Elenco delle chat di ShareToChat: corto (le 5 più recenti) o completo, sempre prima i gruppi e poi le 1 a 1. */

/** Quante chat si vedono prima di «Mostra tutte». */
export const SHARE_SHORT_LIST = 5;

/**
 * `list` è nell'ordine dello store (le più recenti prima). Corto: le 5 più recenti, poi riordinate con i gruppi
 * davanti; completo: tutti i gruppi e poi tutte le 1 a 1. `total` serve per «Mostra tutte (N)».
 */
export function shareRows<T extends { kind: 'direct' | 'group' }>(
  list: T[],
  showAll: boolean,
): { rows: T[]; total: number; hasMore: boolean } {
  const picked = showAll ? list : list.slice(0, SHARE_SHORT_LIST);
  const rows = [...picked.filter((c) => c.kind === 'group'), ...picked.filter((c) => c.kind === 'direct')];
  return { rows, total: list.length, hasMore: !showAll && list.length > SHARE_SHORT_LIST };
}
