/** Giocatore automatico per Scopa e Scopone. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel, Card, makeCard, pick, rankOf, SUITS, suitOf } from './deck';
import {
  Accuso,
  ACCUSO_POINTS,
  accusingPlayers,
  applyScopaMove,
  captureOptions,
  legalScopaMoves,
  scopaTeam,
  ScopaMove,
  ScopaState,
} from './scopa';

export function chooseScopaMove(s: ScopaState, player: number, level: AiLevel, rng: Rng): ScopaMove {
  const moves = legalScopaMoves(s, player);
  if (moves.length === 1) return moves[0];
  if (level === 'easy') {
    // Il principiante prende quando può, ma senza ragionare su cosa lascia.
    const takes = moves.filter((m) => m.take.length);
    return pick(takes.length ? takes : moves, rng);
  }
  if (level === 'hard') return searchMove(s, player, moves, rng);
  return heuristicMove(s, player, moves, null, rng);
}

/** Scelta "a regole" (livello medio, e mossa dei giocatori simulati nella ricerca del difficile). */
function heuristicMove(s: ScopaState, player: number, moves: ScopaMove[], unseen: Card[] | null, rng: Rng): ScopaMove {
  if (moves.length === 1) return moves[0];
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

// ---------- Livello difficile: ricerca con simulazioni ----------

/**
 * Per ogni mossa immagina più volte le carte che non vede (mani degli altri e ordine del mazzo,
 * tenendo conto degli accusi convalidati, che sono scoperti), gioca la smazzata fino in fondo con il giocatore medio
 * e sceglie la mossa che in media porta più punti alla sua squadra.
 */
function searchMove(s: ScopaState, p: number, moves: ScopaMove[], rng: Rng): ScopaMove {
  const maxSamples = 80;
  const deadline = Date.now() + 250;
  const totals = moves.map(() => 0);
  for (let i = 0; i < maxSamples && (i < 20 || Date.now() < deadline); i++) {
    const world = determinize(s, p, rng);
    moves.forEach((m, k) => {
      totals[k] += handValue(rollout(applyScopaMove(world, p, m), rng), p);
    });
  }
  let best = 0;
  for (let k = 1; k < moves.length; k++) if (totals[k] > totals[best]) best = k;
  return moves[best];
}

function rollout(s: ScopaState, rng: Rng): ScopaState {
  let st = s;
  let guard = 0;
  while (st.phase === 'playing' && guard++ < 100) {
    st = applyScopaMove(st, st.turn, heuristicMove(st, st.turn, legalScopaMoves(st, st.turn), null, rng));
  }
  return st;
}

/** Punti della smazzata per la squadra di p meno quelli degli avversari, con piccoli spareggi. */
function handValue(s: ScopaState, p: number): number {
  const h = s.lastHand!;
  const t = scopaTeam(p);
  const o = 1 - t;
  return (
    h.points[t] - h.points[o] +
    0.03 * (h.cards[t] - h.cards[o]) +
    0.05 * (h.denari[t] - h.denari[o]) +
    0.005 * (h.primiera[t] - h.primiera[o])
  );
}

/** Un "mondo" possibile: mani degli altri e mazzo distribuiti a caso tra le carte non viste. */
function determinize(s: ScopaState, p: number, rng: Rng): ScopaState {
  const pool = unseenFor(s, p);
  // Scopa accusa: gli accusi convalidati sono scoperti e mostrano carte che l'avversario può avere ancora in mano
  // (solo se non sono già uscite: `pool` sono le carte non viste). Quelli in attesa degli altri non si conoscono.
  const forced = new Map<number, Card[]>();
  for (const a of s.lastAccusi ?? []) {
    if (a.player === p) continue;
    for (const c of a.cards) {
      const list = forced.get(a.player) ?? [];
      if (pool.includes(c) && !list.includes(c)) forced.set(a.player, [...list, c]);
    }
  }
  const forcedAll = [...forced.values()].flat();
  const bag = pool.filter((c) => !forcedAll.includes(c));
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  const hands = s.hands.map((h, q) => {
    if (q === p) return h;
    const mine = (forced.get(q) ?? []).slice(0, h.length);
    while (mine.length < h.length && bag.length) mine.push(bag.pop()!);
    return mine;
  });
  // Accusi in attesa: i miei restano; degli altri si sa solo che accusano, non le carte né quanti sono. Nel mondo
  // immaginato valgono come un accuso solo (3 punti se prendono in questa mano), senza carte vere.
  const accusing = accusingPlayers(s);
  const pendingAccusi: Accuso[] = [
    ...(s.pendingAccusi ?? []).filter((a) => a.player === p),
    ...accusing.flatMap((on, q) => (on && q !== p ? [{ player: q, cards: [UNKNOWN, UNKNOWN] as [Card, Card] }] : [])),
  ];
  return { ...s, hands, stock: bag.slice(0, s.stock.length), pendingAccusi };
}

/** Carta sconosciuta (accuso in attesa di un altro nel mondo immaginato). */
const UNKNOWN = '??' as Card;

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

/** Quanto vale un punto della partita nella valutazione (una scopa vale 10, il settebello 7). */
const POINT_VALUE = 8;

function evaluate(s: ScopaState, p: number, m: ScopaMove, unseen: Card[] | null): number {
  const accusa = s.game === 'scopa-accusa';
  let score = 0;
  // Nella Scopa accusa l'asso è prezioso: conviene non sprecarlo calandolo.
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
  // Scopa accusa: con accusi in attesa, una presa in questa mano li convalida (3 punti ciascuno).
  if (accusa && m.take.length) {
    score += (s.pendingAccusi ?? []).filter((a) => a.player === p).length * ACCUSO_POINTS * POINT_VALUE;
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
  // Scopa accusa: l'avversario con un asso può prendere tutta la tavola (se non c'è un asso).
  if (accusa && !tableAfter.some((c) => rankOf(c) === 1)) {
    const aces = unseen ? unseen.filter((c) => rankOf(c) === 1).length : 2;
    const u = Math.max(unseen?.length ?? 20, 1);
    const prob = 1 - Math.pow(1 - aces / u, oppCards);
    score -= prob * tableAfter.reduce((a, c) => a + cardValue(c), 0) * 0.8;
  }
  // Scopa accusa: se l'avversario che gioca dopo ha annunciato un accuso, una sua presa in questa mano gli vale
  // almeno 3 punti: meglio non lasciargli prese facili (non si sa quanti accusi ha: se ne conta uno).
  if (accusa && scopaTeam(next) !== scopaTeam(p) && accusingPlayers(s)[next] && oppCards > 0) {
    const ranks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((r) => captureOptions(tableAfter, makeCard(r, 'B'), true).length > 0);
    const k = unseen ? unseen.filter((c) => ranks.includes(rankOf(c))).length : ranks.length * 4;
    const u = Math.max(unseen?.length ?? 40, 1);
    const prob = 1 - Math.pow(1 - Math.min(k / u, 1), oppCards);
    score -= ACCUSO_POINTS * POINT_VALUE * prob;
  }
  // Settebello lasciato in tavola: prendibile da chiunque abbia un 7 (o una combinazione).
  if (tableAfter.includes('7D')) score -= 3;
  // Sette in tavola in generale sono appetibili.
  score -= tableAfter.filter((c) => rankOf(c) === 7 && c !== '7D').length * 0.4;
  return score;
}
