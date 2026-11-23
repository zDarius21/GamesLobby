/** Giocatore automatico per Scopa e Scopone. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel, Card, makeCard, pick, rankOf, SUITS, suitOf } from './deck';
import { legalScopaMoves, ScopaMove, ScopaState } from './scopa';

export function chooseScopaMove(s: ScopaState, player: number, level: AiLevel, rng: Rng): ScopaMove {
  const moves = legalScopaMoves(s, player);
  if (moves.length === 1) return moves[0];
  if (level === 'easy') {
    // Il principiante prende quando può, ma senza ragionare su cosa lascia.
    const takes = moves.filter((m) => m.take.length);
    return pick(takes.length ? takes : moves, rng);
  }
  const unseen = level === 'hard' ? unseenFor(s, player) : null;
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    const v = evaluate(s, player, m, unseen) + rng() * 0.05;
    if (v > bestScore) {
      bestScore = v;
      best = m;
    }
  }
  return best;
}

function unseenFor(s: ScopaState, player: number): Card[] {
  const seen = new Set<Card>([...s.hands[player], ...s.table, ...s.captured.flat()]);
  const out: Card[] = [];
  for (const su of SUITS) for (let r = 1; r <= 10; r++) if (!seen.has(makeCard(r, su))) out.push(makeCard(r, su));
  return out;
}

function cardValue(c: Card): number {
  let v = 0.25; // conta per "carte"
  if (suitOf(c) === 'D') v += 0.6; // denari
  if (c === '7D') v += 7; // settebello
  const r = rankOf(c);
  if (r === 7) v += 1.2; // primiera
  else if (r === 6) v += 0.5;
  else if (r === 1) v += 0.3;
  return v;
}

function evaluate(s: ScopaState, p: number, m: ScopaMove, unseen: Card[] | null): number {
  const accusa = s.game === 'scopa-accusa';
  let score = 0;
  // Nella Scopa d'accusa l'asso è prezioso: conviene non sprecarlo calandolo.
  if (accusa && rankOf(m.card) === 1 && !m.take.length) score -= 2;
  let tableAfter: Card[];
  if (m.take.length) {
    score += cardValue(m.card) + m.take.reduce((a, c) => a + cardValue(c), 0);
    tableAfter = s.table.filter((c) => !m.take.includes(c));
    const lastPlay = s.stock.length === 0 && s.hands.every((h, i) => (i === p ? h.length === 1 : h.length === 0));
    const aceSweep = accusa && rankOf(m.card) === 1 && !m.take.some((c) => rankOf(c) === 1);
    if (tableAfter.length === 0 && !lastPlay && !aceSweep) score += 10;
  } else {
    // Calare una carta "regala" il suo valore a chi la prenderà.
    score -= cardValue(m.card) * 0.8;
    tableAfter = [...s.table, m.card];
  }
  if (tableAfter.length === 0) return score;

  // Rischio di scopa per l'avversario che gioca subito dopo.
  const next = (p + 1) % s.numPlayers;
  const oppCards = s.hands[next].length;
  const sum = tableAfter.reduce((a, c) => a + rankOf(c), 0);
  if (sum <= 10 && oppCards > 0) {
    let prob = 0.75;
    if (unseen) {
      const k = unseen.filter((c) => rankOf(c) === sum).length;
      const u = Math.max(unseen.length, 1);
      prob = 1 - Math.pow(1 - k / u, oppCards);
    }
    score -= 9 * prob;
  }
  // Scopa d'accusa: l'avversario con un asso può prendere tutta la tavola (se non c'è un asso).
  if (accusa && !tableAfter.some((c) => rankOf(c) === 1)) {
    const aces = unseen ? unseen.filter((c) => rankOf(c) === 1).length : 2;
    const u = Math.max(unseen?.length ?? 20, 1);
    const prob = 1 - Math.pow(1 - aces / u, oppCards);
    score -= prob * tableAfter.reduce((a, c) => a + cardValue(c), 0) * 0.8;
  }
  // Settebello lasciato in tavola: prendibile da chiunque abbia un 7 (o una combinazione).
  if (tableAfter.includes('7D')) score -= 3;
  // Sette in tavola in generale sono appetibili.
  score -= tableAfter.filter((c) => rankOf(c) === 7 && c !== '7D').length * 0.4;
  return score;
}
