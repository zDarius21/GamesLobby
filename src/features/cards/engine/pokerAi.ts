/** Giocatori automatici di Texas Hold'em: decidono in base alla probabilità di vincere e alle quote del piatto. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel } from './deck';
import { FCard, fRank, fSuit, newFrenchDeck } from './french';
import { estimateEquity, evaluate, minRaiseTo, PokerAction, PokerState, potSize, toCall } from './poker';

const SIMS: Record<AiLevel, number> = { easy: 60, medium: 160, hard: 400 };
const BLUFF: Record<AiLevel, number> = { easy: 0.12, medium: 0.06, hard: 0.09 };
const CALL_MARGIN: Record<AiLevel, number> = { easy: -0.12, medium: 0.04, hard: 0.02 };

export function choosePokerAction(s: PokerState, p: number, level: AiLevel, rng: Rng): PokerAction {
  const me = s.players[p];
  const call = toCall(s, p);
  const pot = potSize(s);
  const opps = s.players.filter((x, i) => i !== p && !x.folded && !x.out).length;
  // Il difficile stima le mani degli avversari in base a quanto hanno puntato.
  let eq = level === 'hard' ? rangeEquity(s, p, SIMS[level], rng) : estimateEquity(s, p, SIMS[level], rng);
  if (level === 'easy') eq += (rng() - 0.5) * 0.3;
  const rel = eq * (opps + 1); // > 1: meglio della media del tavolo
  const potOdds = call / (pot + call || 1);

  const raise = (fraction: number): PokerAction => {
    const to = Math.max(minRaiseTo(s), s.currentBet + Math.round((pot * fraction) / 5) * 5);
    if (s.currentBet >= me.bet + me.chips) return { type: 'call' };
    return { type: 'raise', to: Math.min(to, me.bet + me.chips) };
  };

  if (call === 0) {
    if (rel > 1.6 || (rel > 1.2 && rng() < 0.35)) return raise(0.5 + rng() * 0.4);
    if (rng() < BLUFF[level]) return raise(0.5);
    return { type: 'check' };
  }
  // Mano molto forte: rilancio (a volte si limita a vedere per non spaventare).
  if (rel > 2.1 && rng() < 0.75) return raise(0.7 + rng() * 0.5);
  if (eq >= potOdds + CALL_MARGIN[level]) {
    // Con all-in grossi serve una mano davvero buona.
    if (call > me.chips * 0.6 && level !== 'easy' && rel < 1.3) return { type: 'fold' };
    return { type: 'call' };
  }
  if (level === 'easy' && rng() < 0.2) return { type: 'call' };
  return { type: 'fold' };
}

// ---------- Livello difficile ----------

/** Forza delle due carte iniziali (formula di Chen, da circa -1 a 20). */
export function preflopScore(a: FCard, b: FCard): number {
  const hr = (c: FCard) => (fRank(c) === 1 ? 14 : fRank(c));
  const hi = Math.max(hr(a), hr(b));
  const lo = Math.min(hr(a), hr(b));
  const base = (r: number) => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2);
  if (hi === lo) return Math.max(5, base(hi) * 2);
  let sc = base(hi);
  if (fSuit(a) === fSuit(b)) sc += 2;
  const gap = hi - lo - 1;
  sc -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && hi < 12) sc += 1;
  return Math.ceil(sc);
}

/** Probabilità che un avversario abbia queste carte, dato quanto ha messo nel piatto. */
function rangeWeight(score: number, invested: number): number {
  if (invested <= 1) return 1; // solo il buio o niente: qualsiasi mano
  if (invested <= 4) return score >= 6 ? 1 : 0.35;
  if (invested <= 12) return score >= 8 ? 1 : score >= 6 ? 0.5 : 0.15;
  return score >= 9 ? 1 : score >= 7 ? 0.4 : 0.08;
}

/**
 * Probabilità di vincere contro le mani che gli avversari hanno *verosimilmente*:
 * chi ha messo molte fiches nel piatto ha di solito carte migliori.
 */
function rangeEquity(s: PokerState, p: number, iterations: number, rng: Rng): number {
  const me = s.players[p];
  const opps = s.players.map((_, i) => i).filter((i) => i !== p && !s.players[i].folded && !s.players[i].out);
  if (opps.length === 0) return 1;
  const known = new Set([...me.hole, ...s.board]);
  const pool = newFrenchDeck(() => 0.5).filter((c) => !known.has(c));
  const invested = opps.map((q) => s.players[q].total / s.bigBlind);
  let wins = 0;
  for (let it = 0; it < iterations; it++) {
    const deck = pool.slice();
    let n = deck.length;
    const draw = () => {
      const j = Math.floor(rng() * n);
      const c = deck[j];
      deck[j] = deck[--n];
      return c;
    };
    const holes: FCard[][] = [];
    for (let k = 0; k < opps.length; k++) {
      let h: FCard[] = [];
      for (let tries = 0; tries < 12; tries++) {
        const a = draw();
        const b = draw();
        h = [a, b];
        if (tries === 11 || rng() < rangeWeight(preflopScore(a, b), invested[k])) break;
        deck[n++] = a; // rimetto le carte scartate
        deck[n++] = b;
      }
      holes.push(h);
    }
    const board = s.board.slice();
    while (board.length < 5) board.push(draw());
    const mine = evaluate([...me.hole, ...board]).score;
    let best = 0;
    for (const h of holes) best = Math.max(best, evaluate([...h, ...board]).score);
    if (mine > best) wins += 1;
    else if (mine === best) wins += 0.5;
  }
  return wins / iterations;
}
