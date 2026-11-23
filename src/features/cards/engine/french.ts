/**
 * Mazzo francese. Carta = "<valore><seme><copia>": valore 1–13 (1 = asso, 11 J, 12 Q, 13 K),
 * seme H cuori, D quadri, C fiori, S picche; la copia distingue i doppioni con più mazzi.
 * Jolly: "0X<n>".
 */
import { Rng, shuffle } from '@/features/game/engine/rng';

export type FSuit = 'H' | 'D' | 'C' | 'S' | 'X';
export type FCard = string;

export const FRENCH_SUITS: Exclude<FSuit, 'X'>[] = ['H', 'D', 'C', 'S'];
export const FSUIT_NAMES: Record<FSuit, string> = { H: 'cuori', D: 'quadri', C: 'fiori', S: 'picche', X: 'jolly' };
export const FRANK_LABELS = ['★', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const fRank = (c: FCard): number => parseInt(c, 10);
export const fSuit = (c: FCard): FSuit => c.charAt(c.length - 2) as FSuit;
export const isJoker = (c: FCard) => fSuit(c) === 'X';

export function fCardName(c: FCard): string {
  if (isJoker(c)) return 'Jolly';
  const names = ['', 'Asso', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove', 'Dieci', 'Jack', 'Donna', 'Re'];
  return `${names[fRank(c)]} di ${FSUIT_NAMES[fSuit(c)]}`;
}

export function newFrenchDeck(rng: Rng, copies = 1, jokers = 0): FCard[] {
  const deck: FCard[] = [];
  for (let k = 0; k < copies; k++) for (const s of FRENCH_SUITS) for (let r = 1; r <= 13; r++) deck.push(`${r}${s}${k}`);
  for (let j = 0; j < jokers; j++) deck.push(`0X${j}`);
  return shuffle(deck, rng);
}

export function sortFrench(hand: FCard[], bySuit = true): FCard[] {
  const so = (c: FCard) => (isJoker(c) ? 9 : FRENCH_SUITS.indexOf(fSuit(c) as Exclude<FSuit, 'X'>));
  const ro = (c: FCard) => (isJoker(c) ? 99 : fRank(c));
  return hand
    .slice()
    .sort((a, b) => (bySuit ? so(a) - so(b) || ro(a) - ro(b) : ro(a) - ro(b) || so(a) - so(b)) || a.localeCompare(b));
}
