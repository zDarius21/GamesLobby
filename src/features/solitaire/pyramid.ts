/**
 * Solitario a piramide: 28 carte in una piramide di 7 file, le altre 24 nel mazzo.
 * Si tolgono le coppie che fanno 13 (A = 1, J = 11, Q = 12) e i Re da soli, usando le carte libere
 * della piramide (nessuna carta sopra di loro) e la carta in cima agli scarti. Si vince svuotando la piramide.
 */
import { FCard, fRank, newFrenchDeck } from '@/features/cards/engine/french';
import { mulberry32 } from '@/features/game/engine/rng';

export const PYRAMID_TITLE = 'Solitario a piramide';

export type PyramidMode = 'classic' | 'relaxed';
export const PYRAMID_MODE_IDS: PyramidMode[] = ['classic', 'relaxed'];
export const PYRAMID_MODES: Record<PyramidMode, { label: string; description: string; passes: number | null }> = {
  classic: { label: 'Classica', description: 'il mazzo si gira 3 volte', passes: 3 },
  relaxed: { label: 'Rilassata', description: 'il mazzo si gira quante volte vuoi', passes: null },
};

export const PYRAMID_ROWS = 7;
export const PYRAMID_SIZE = 28;

export interface PyramidState {
  mode: PyramidMode;
  /** Carte della piramide per fila (fila r, posto c → r·(r+1)/2 + c); null: già tolta. */
  pyramid: (FCard | null)[];
  /** Mazzo coperto: la cima è l'ultima. */
  stock: FCard[];
  /** Scarti scoperti: la cima è l'ultima. */
  waste: FCard[];
  /** Giro del mazzo in corso (da 1). */
  pass: number;
}

/** Carta che si può toccare: un posto della piramide o la cima degli scarti. */
export type PyramidRef = { kind: 'pyramid'; i: number } | { kind: 'waste' };

export const rowOf = (i: number) => {
  let r = 0;
  while (((r + 1) * (r + 2)) / 2 <= i) r++;
  return r;
};
export const indexOf = (r: number, c: number) => (r * (r + 1)) / 2 + c;

/** Le due carte che coprono il posto i (nessuna per l'ultima fila). */
export function coveredBy(i: number): number[] {
  const r = rowOf(i);
  if (r === PYRAMID_ROWS - 1) return [];
  const c = i - indexOf(r, 0);
  return [indexOf(r + 1, c), indexOf(r + 1, c + 1)];
}

export function dealPyramid(mode: PyramidMode, seed: number): PyramidState {
  const deck = newFrenchDeck(mulberry32(seed));
  return { mode, pyramid: deck.slice(0, PYRAMID_SIZE), stock: deck.slice(PYRAMID_SIZE), waste: [], pass: 1 };
}

export const isFree = (s: PyramidState, i: number) => s.pyramid[i] != null && coveredBy(i).every((j) => s.pyramid[j] == null);

export function cardAt(s: PyramidState, ref: PyramidRef): FCard | null {
  if (ref.kind === 'waste') return s.waste.at(-1) ?? null;
  return isFree(s, ref.i) ? s.pyramid[ref.i] : null;
}

const sameRef = (a: PyramidRef, b: PyramidRef) => a.kind === b.kind && (a.kind === 'waste' || a.i === (b as { i: number }).i);

/** Si possono togliere insieme: un Re da solo o due carte libere che fanno 13. */
export function canRemove(s: PyramidState, refs: PyramidRef[]): boolean {
  const cards = refs.map((r) => cardAt(s, r));
  if (cards.some((c) => c == null)) return false;
  if (refs.length === 1) return fRank(cards[0]!) === 13;
  if (refs.length !== 2 || sameRef(refs[0], refs[1])) return false;
  return fRank(cards[0]!) + fRank(cards[1]!) === 13;
}

export function remove(s: PyramidState, refs: PyramidRef[]): PyramidState {
  if (!canRemove(s, refs)) return s;
  const pyramid = s.pyramid.slice();
  let waste = s.waste;
  for (const r of refs) {
    if (r.kind === 'pyramid') pyramid[r.i] = null;
    else waste = waste.slice(0, -1);
  }
  return { ...s, pyramid, waste };
}

export const redealsLeft = (s: PyramidState) => {
  const passes = PYRAMID_MODES[s.mode].passes;
  return passes === null || s.pass < passes;
};
/** Mazzo finito ma si può girare di nuovo. */
export const canRedeal = (s: PyramidState) => s.stock.length === 0 && s.waste.length > 0 && redealsLeft(s);
export const canDraw = (s: PyramidState) => s.stock.length > 0 || canRedeal(s);

/** Gira una carta dal mazzo agli scarti; a mazzo finito rigira gli scarti (se si può ancora). */
export function draw(s: PyramidState): PyramidState {
  if (s.stock.length > 0) return { ...s, stock: s.stock.slice(0, -1), waste: [...s.waste, s.stock.at(-1)!] };
  if (canRedeal(s)) return { ...s, stock: s.waste.slice().reverse(), waste: [], pass: s.pass + 1 };
  return s;
}

export const isWon = (s: PyramidState) => s.pyramid.every((c) => c == null);

/** Carte che si possono toccare adesso. */
export function freeRefs(s: PyramidState): PyramidRef[] {
  const out: PyramidRef[] = [];
  for (let i = 0; i < PYRAMID_SIZE; i++) if (isFree(s, i)) out.push({ kind: 'pyramid', i });
  if (s.waste.length) out.push({ kind: 'waste' });
  return out;
}

/** Una mossa che toglie carte adesso (o null). */
export function findRemoval(s: PyramidState): PyramidRef[] | null {
  const refs = freeRefs(s);
  for (const r of refs) if (canRemove(s, [r])) return [r];
  for (let a = 0; a < refs.length; a++) for (let b = a + 1; b < refs.length; b++) if (canRemove(s, [refs[a], refs[b]])) return [refs[a], refs[b]];
  return null;
}

/**
 * La partita può ancora andare avanti: c'è una coppia da togliere adesso, oppure nel mazzo (o negli scarti,
 * se si può ancora girare il mazzo) c'è un Re o una carta che fa 13 con una carta libera della piramide.
 * Girare carte che non servono a niente non conta.
 */
export function hasMoves(s: PyramidState): boolean {
  if (isWon(s)) return false;
  if (findRemoval(s)) return true;
  const reachable = [...s.stock, ...(redealsLeft(s) ? s.waste.slice(0, -1) : [])];
  const freeRanks = freeRefs(s)
    .filter((r) => r.kind === 'pyramid')
    .map((r) => fRank(cardAt(s, r)!));
  return reachable.some((c) => fRank(c) === 13 || freeRanks.includes(13 - fRank(c)));
}

export const cardsLeft = (s: PyramidState) => s.pyramid.filter((c) => c != null).length;
