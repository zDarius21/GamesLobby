/**
 * Solitari a piramide. Le carte sono in una piramide (fila r con r+1 carte), le altre nel mazzo.
 * Si tolgono le coppie di carte libere (nessuna carta sopra di loro, o la cima degli scarti) che sommate fanno
 * il numero del gioco, e il Re da solo. Si vince svuotando la piramide.
 * - Piramide con le carte francesi: 7 file (28 carte, 24 nel mazzo), coppie da 13 (A = 1, J = 11, Q = 12, K = 13).
 * - Piramide con le carte italiane: 6 file (21 carte, 19 nel mazzo) o 7 nella modalità Grande, coppie da 10
 *   (Asso = 1, Fante = 8, Cavallo = 9, Re = 10). Nella modalità Coperta le carte della piramide restano coperte
 *   finché non diventano libere.
 */
import { newDeck, rankOf } from '@/features/cards/engine/deck';
import { FCard, fRank, newFrenchDeck } from '@/features/cards/engine/french';
import { mulberry32, Rng } from '@/features/game/engine/rng';

export const PYRAMID_TITLE = 'Solitario a piramide';
export const ITALIAN_PYRAMID_TITLE = 'Piramide italiana';

export interface PyramidModeInfo {
  label: string;
  description: string;
  /** Quante volte si gira il mazzo (null: quante volte vuoi). */
  passes: number | null;
  /** File della piramide. */
  rows: number;
  /** Le carte della piramide sono coperte finché non diventano libere. */
  faceDown?: boolean;
}

export type PyramidMode = 'classic' | 'relaxed';
export const PYRAMID_MODE_IDS: PyramidMode[] = ['classic', 'relaxed'];
export const PYRAMID_MODES: Record<PyramidMode, PyramidModeInfo> = {
  classic: { label: 'Classica', description: 'il mazzo si gira 3 volte', passes: 3, rows: 7 },
  relaxed: { label: 'Rilassata', description: 'il mazzo si gira quante volte vuoi', passes: null, rows: 7 },
};

// Con le 40 carte italiane una piramide di 7 file lascia solo 12 carte nel mazzo: anche giocando alla perfezione
// si vince circa una smazzata su 4. Con 6 file se ne vincono circa 4 su 5, come con le francesi.
export type ItalianPyramidMode = 'classic' | 'relaxed' | 'big' | 'hidden';
export const ITALIAN_PYRAMID_MODE_IDS: ItalianPyramidMode[] = ['classic', 'relaxed', 'hidden', 'big'];
export const ITALIAN_PYRAMID_MODES: Record<ItalianPyramidMode, PyramidModeInfo> = {
  classic: { label: 'Classica', description: '6 file, il mazzo si gira 3 volte', passes: 3, rows: 6 },
  relaxed: { label: 'Rilassata', description: '6 file, il mazzo si gira quante volte vuoi', passes: null, rows: 6 },
  big: { label: 'Grande', description: '7 file, il mazzo si gira quante volte vuoi: molto più difficile', passes: null, rows: 7 },
  hidden: {
    label: 'Coperta',
    description: '6 file di carte coperte che si scoprono quando diventano libere, il mazzo si gira 3 volte',
    passes: 3,
    rows: 6,
    faceDown: true,
  },
};

export const PYRAMID_ROWS = 7;
export const PYRAMID_SIZE = 28;

export interface PyramidState<M extends string = PyramidMode> {
  mode: M;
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
/** File di una piramide di `size` carte. */
export const rowsFor = (size: number) => Math.round((Math.sqrt(8 * size + 1) - 1) / 2);

/** Le due carte che coprono il posto i (nessuna per l'ultima fila). */
export function coveredBy(i: number, rows = PYRAMID_ROWS): number[] {
  const r = rowOf(i);
  if (r >= rows - 1) return [];
  const c = i - indexOf(r, 0);
  return [indexOf(r + 1, c), indexOf(r + 1, c + 1)];
}

const sameRef = (a: PyramidRef, b: PyramidRef) => a.kind === b.kind && (a.kind === 'waste' || a.i === (b as { i: number }).i);

/** Regole di un solitario a piramide: mazzo, valore delle carte e somma delle coppie (il Re la fa da solo). */
export interface PyramidVariant<M extends string> {
  modes: Record<M, PyramidModeInfo>;
  newDeck: (rng: Rng) => FCard[];
  rank: (c: FCard) => number;
  target: number;
}

export function pyramidGame<M extends string>(v: PyramidVariant<M>) {
  type S = PyramidState<M>;
  const { rank, target } = v;

  const deal = (mode: M, seed: number): S => {
    const deck = v.newDeck(mulberry32(seed));
    const size = indexOf(v.modes[mode].rows, 0);
    return { mode, pyramid: deck.slice(0, size), stock: deck.slice(size), waste: [], pass: 1 };
  };

  const isFree = (s: S, i: number) => {
    const rows = rowsFor(s.pyramid.length);
    return s.pyramid[i] != null && coveredBy(i, rows).every((j) => s.pyramid[j] == null);
  };

  /** La carta della piramide va mostrata coperta (modalità Coperta e carta non ancora libera). */
  const isFaceDown = (s: S, i: number) => !!v.modes[s.mode]?.faceDown && s.pyramid[i] != null && !isFree(s, i);

  const cardAt = (s: S, ref: PyramidRef): FCard | null => {
    if (ref.kind === 'waste') return s.waste.at(-1) ?? null;
    return isFree(s, ref.i) ? s.pyramid[ref.i] : null;
  };

  /** Si possono togliere insieme: un Re da solo o due carte libere che fanno la somma giusta. */
  const canRemove = (s: S, refs: PyramidRef[]): boolean => {
    const cards = refs.map((r) => cardAt(s, r));
    if (cards.some((c) => c == null)) return false;
    if (refs.length === 1) return rank(cards[0]!) === target;
    if (refs.length !== 2 || sameRef(refs[0], refs[1])) return false;
    return rank(cards[0]!) + rank(cards[1]!) === target;
  };

  const remove = (s: S, refs: PyramidRef[]): S => {
    if (!canRemove(s, refs)) return s;
    const pyramid = s.pyramid.slice();
    let waste = s.waste;
    for (const r of refs) {
      if (r.kind === 'pyramid') pyramid[r.i] = null;
      else waste = waste.slice(0, -1);
    }
    return { ...s, pyramid, waste };
  };

  const redealsLeft = (s: S) => {
    const passes = v.modes[s.mode]?.passes ?? null;
    return passes === null || s.pass < passes;
  };
  /** Mazzo finito ma si può girare di nuovo. */
  const canRedeal = (s: S) => s.stock.length === 0 && s.waste.length > 0 && redealsLeft(s);
  const canDraw = (s: S) => s.stock.length > 0 || canRedeal(s);

  /** Gira una carta dal mazzo agli scarti; a mazzo finito rigira gli scarti (se si può ancora). */
  const draw = (s: S): S => {
    if (s.stock.length > 0) return { ...s, stock: s.stock.slice(0, -1), waste: [...s.waste, s.stock.at(-1)!] };
    if (canRedeal(s)) return { ...s, stock: s.waste.slice().reverse(), waste: [], pass: s.pass + 1 };
    return s;
  };

  const isWon = (s: S) => s.pyramid.every((c) => c == null);

  /** Carte che si possono toccare adesso. */
  const freeRefs = (s: S): PyramidRef[] => {
    const out: PyramidRef[] = [];
    for (let i = 0; i < s.pyramid.length; i++) if (isFree(s, i)) out.push({ kind: 'pyramid', i });
    if (s.waste.length) out.push({ kind: 'waste' });
    return out;
  };

  /** Una mossa che toglie carte adesso (o null). */
  const findRemoval = (s: S): PyramidRef[] | null => {
    const refs = freeRefs(s);
    for (const r of refs) if (canRemove(s, [r])) return [r];
    for (let a = 0; a < refs.length; a++) for (let b = a + 1; b < refs.length; b++) if (canRemove(s, [refs[a], refs[b]])) return [refs[a], refs[b]];
    return null;
  };

  /**
   * La partita può ancora andare avanti: c'è una coppia da togliere adesso, oppure nel mazzo (o negli scarti,
   * se si può ancora girare il mazzo) c'è un Re o una carta che fa la somma con una carta libera della piramide.
   * Girare carte che non servono a niente non conta.
   */
  const hasMoves = (s: S): boolean => {
    if (isWon(s)) return false;
    if (findRemoval(s)) return true;
    const reachable = [...s.stock, ...(redealsLeft(s) ? s.waste.slice(0, -1) : [])];
    const freeRanks = freeRefs(s)
      .filter((r) => r.kind === 'pyramid')
      .map((r) => rank(cardAt(s, r)!));
    return reachable.some((c) => rank(c) === target || freeRanks.includes(target - rank(c)));
  };

  const cardsLeft = (s: S) => s.pyramid.filter((c) => c != null).length;

  return {
    modes: v.modes,
    rank,
    target,
    deal,
    isFree,
    isFaceDown,
    cardAt,
    canRemove,
    remove,
    redealsLeft,
    canRedeal,
    canDraw,
    draw,
    isWon,
    freeRefs,
    findRemoval,
    hasMoves,
    cardsLeft,
  };
}

export type PyramidGame<M extends string> = ReturnType<typeof pyramidGame<M>>;

/** Piramide con le carte francesi: coppie da 13. */
export const FRENCH_PYRAMID = pyramidGame<PyramidMode>({ modes: PYRAMID_MODES, newDeck: (rng) => newFrenchDeck(rng), rank: fRank, target: 13 });
/** Piramide con le carte italiane: coppie da 10. */
export const ITALIAN_PYRAMID = pyramidGame<ItalianPyramidMode>({ modes: ITALIAN_PYRAMID_MODES, newDeck, rank: rankOf, target: 10 });

export const {
  deal: dealPyramid,
  isFree,
  cardAt,
  canRemove,
  remove,
  redealsLeft,
  canRedeal,
  canDraw,
  draw,
  isWon,
  freeRefs,
  findRemoval,
  hasMoves,
  cardsLeft,
} = FRENCH_PYRAMID;
