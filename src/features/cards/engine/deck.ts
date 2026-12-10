/**
 * Mazzo italiano da 40 carte. Una carta è una stringa "<valore><seme>", es. "7D" = sette di denari.
 * Valori 1–10: 1 = asso, 8 = fante, 9 = cavallo, 10 = re.
 * Semi: D denari, C coppe, S spade, B bastoni.
 */
import { Rng, shuffle } from '@/features/game/engine/rng';

export type Suit = 'D' | 'C' | 'S' | 'B';
export type Card = string;

export const SUITS: Suit[] = ['D', 'C', 'S', 'B'];
export const SUIT_NAMES: Record<Suit, string> = { D: 'Denari', C: 'Coppe', S: 'Spade', B: 'Bastoni' };

export const rankOf = (c: Card): number => parseInt(c.slice(0, -1), 10);
export const suitOf = (c: Card): Suit => c.slice(-1) as Suit;
export const makeCard = (rank: number, suit: Suit): Card => `${rank}${suit}`;

const RANK_NAMES = ['', 'Asso', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Fante', 'Cavallo', 'Re'];
export const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', 'F', 'C', 'R'];

export function cardName(c: Card): string {
  return `${RANK_NAMES[rankOf(c)]} di ${SUIT_NAMES[suitOf(c)].toLowerCase()}`;
}

export function newDeck(rng: Rng): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) for (let r = 1; r <= 10; r++) deck.push(makeCard(r, s));
  return shuffle(deck, rng);
}

/** Come mostrare le carte in mano: raggruppate per seme o in fila per valore. */
export type HandOrder = 'suit' | 'rank';

/** Ordina una mano per seme e poi per valore (o, con `by: 'rank'`, per valore e poi per seme). */
export function sortHand(hand: Card[], strength?: (c: Card) => number, by: HandOrder = 'suit'): Card[] {
  const so = (c: Card) => SUITS.indexOf(suitOf(c));
  const st = strength ?? rankOf;
  return hand.slice().sort((a, b) => (by === 'rank' ? st(a) - st(b) || so(a) - so(b) : so(a) - so(b) || st(a) - st(b)));
}

export type AiLevel = 'easy' | 'medium' | 'hard';
export const AI_LEVELS: AiLevel[] = ['easy', 'medium', 'hard'];
export const AI_LEVEL_LABELS: Record<AiLevel, string> = { easy: 'Facile', medium: 'Medio', hard: 'Difficile' };

export type CardGameId =
  | 'briscola'
  | 'centocinquantuno'
  | 'scopa'
  | 'scopa-accusa'
  | 'scopone'
  | 'tresette'
  | 'tresette-perdere'
  | 'scala40'
  | 'burraco'
  | 'arcobaleno'
  | 'texas'
  | 'blackjack';

export function pick<T>(arr: T[], rng: Rng): T {
  return arr[Math.floor(rng() * arr.length)];
}
