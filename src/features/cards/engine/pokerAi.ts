/** Giocatori automatici di Texas Hold'em: decidono in base alla probabilità di vincere e alle quote del piatto. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel } from './deck';
import { estimateEquity, minRaiseTo, PokerAction, PokerState, potSize, toCall } from './poker';

const SIMS: Record<AiLevel, number> = { easy: 60, medium: 160, hard: 400 };
const BLUFF: Record<AiLevel, number> = { easy: 0.12, medium: 0.06, hard: 0.09 };
const CALL_MARGIN: Record<AiLevel, number> = { easy: -0.12, medium: 0.04, hard: 0.02 };

export function choosePokerAction(s: PokerState, p: number, level: AiLevel, rng: Rng): PokerAction {
  const me = s.players[p];
  const call = toCall(s, p);
  const pot = potSize(s);
  const opps = s.players.filter((x, i) => i !== p && !x.folded && !x.out).length;
  let eq = estimateEquity(s, p, SIMS[level], rng);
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
