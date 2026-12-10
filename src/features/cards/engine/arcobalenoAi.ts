/**
 * Computer dell'Arcobaleno.
 * - Facile: gioca una carta valida a caso, a volte si dimentica di dire «Ultima!» e di segnalare gli altri.
 * - Medio: tiene i jolly per quando servono, si libera prima delle carte che valgono di più.
 * - Difficile: attacca chi sta per chiudere (+2, salta, +4), resta sul colore di cui ha più carte e non si
 *   dimentica mai di dire «Ultima!» né di segnalare chi se ne dimentica.
 */
import type { Rng } from '@/features/game/engine/rng';
import type { AiLevel } from './deck';
import {
  ARCO_COLORS,
  ArcoAction,
  ArcoCard,
  ArcoColor,
  arcoColorOf,
  arcoLegalPlays,
  arcoNext,
  arcoPoints,
  arcoValueOf,
  ArcobalenoState,
  canCallLast,
  canCatch,
  isArcoWild,
} from './arcobaleno';

/** Probabilità di dire «Ultima!» in tempo e di segnalare chi non l'ha detto. */
const CALL_CHANCE: Record<AiLevel, number> = { easy: 0.6, medium: 0.9, hard: 1 };
const CATCH_CHANCE: Record<AiLevel, number> = { easy: 0.35, medium: 0.7, hard: 1 };

/** Colore di cui si hanno più carte (escluso `without`); a pari merito o senza carte colorate, a caso. */
export function bestArcoColor(hand: ArcoCard[], rng: Rng, without?: ArcoCard): ArcoColor {
  const count = (col: ArcoColor) => hand.filter((c) => c !== without && arcoColorOf(c) === col).length;
  const max = Math.max(...ARCO_COLORS.map(count));
  const best = ARCO_COLORS.filter((col) => count(col) === max);
  return best[Math.floor(rng() * best.length)];
}

export function chooseArcoAction(s: ArcobalenoState, p: number, level: AiLevel, rng: Rng): ArcoAction {
  // chi è rimasto con una carta senza dirlo: lo si segnala prima di giocare
  if (canCatch(s, p) && rng() < CATCH_CHANCE[level]) return { type: 'catch' };
  // «Ultima!» prima di giocare la penultima carta (se non se ne dimentica)
  if (canCallLast(s, p) && s.hands[p].length === 2 && rng() < CALL_CHANCE[level]) return { type: 'call' };

  const legal = arcoLegalPlays(s, p);
  if (s.drawn) {
    // la carta pescata si gioca (al livello facile a volte la tiene)
    if (!legal.includes(s.drawn) || (level === 'easy' && rng() < 0.2)) return { type: 'pass' };
    return playAction(s, p, s.drawn, level, rng);
  }
  if (legal.length === 0) return { type: 'draw' };
  if (level === 'easy') return playAction(s, p, legal[Math.floor(rng() * legal.length)], level, rng);

  const next = arcoNext(s, p);
  const threat = s.hands[next].length <= (level === 'hard' ? 2 : 1);
  const hand = s.hands[p];
  const colorCount = (col: string) => hand.filter((c) => arcoColorOf(c) === col).length;
  const score = (c: ArcoCard): number => {
    const v = arcoValueOf(c);
    let sc = 0;
    if (v === 'Q') sc = threat ? 60 : -40;
    else if (v === 'J') sc = threat ? 0 : -30;
    else if (v === 'P') sc = threat ? 45 : 12;
    else if (v === 'S' || v === 'I') sc = threat ? 35 : 10;
    else sc = arcoPoints(c); // ci si libera prima dei numeri alti
    // difficile: resta sul colore di cui ha più carte
    if (level === 'hard' && !isArcoWild(c)) sc += colorCount(arcoColorOf(c)) * 3;
    return sc + rng() * 0.5;
  };
  const best = legal.slice().sort((a, b) => score(b) - score(a))[0];
  return playAction(s, p, best, level, rng);
}

function playAction(s: ArcobalenoState, p: number, card: ArcoCard, level: AiLevel, rng: Rng): ArcoAction {
  if (!isArcoWild(card)) return { type: 'play', card };
  const color = level === 'easy' ? ARCO_COLORS[Math.floor(rng() * 4)] : bestArcoColor(s.hands[p], rng, card);
  return { type: 'play', card, color };
}
