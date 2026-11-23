/** Giocatori automatici per Briscola, Tresette e Tresette a perdere. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel, Card, makeCard, pick, SUITS, suitOf } from './deck';
import { cardPoints, legalMoves, playCard, Play, resolveTrick, strength, teamOf, TrickState, trickWinner } from './trick';

export function chooseTrickCard(s: TrickState, player: number, level: AiLevel, rng: Rng): Card {
  const legal = legalMoves(s, player);
  if (legal.length === 1) return legal[0];
  if (level === 'easy') return pick(legal, rng);
  switch (s.game) {
    case 'briscola':
    case 'centocinquantuno':
      return briscolaAi(s, player, legal, level);
    case 'tresette':
      return tresetteAi(s, player, legal, level);
    default:
      return perdereAi(s, player, legal, level);
  }
}

// ---------- Memoria delle carte ----------

/** Carte che il giocatore non ha ancora visto (in mano agli altri o nel mazzo). */
function unseenCards(s: TrickState, player: number): Card[] {
  const seen = new Set<Card>([...s.hands[player], ...s.trick.map((p) => p.card), ...s.captured.flat()]);
  // la briscola scoperta è ancora sul tavolo finché c'è mazzo; poi è in mano a qualcuno
  if (s.trump && s.stock.length) seen.add(s.trump);
  const out: Card[] = [];
  for (const su of SUITS) for (let r = 1; r <= 10; r++) if (!seen.has(makeCard(r, su))) out.push(makeCard(r, su));
  return out;
}

/** La carta è la più forte ancora in gioco nel suo seme? */
function isTopOfSuit(s: TrickState, c: Card, unseen: Card[]): boolean {
  return unseen.every((u) => suitOf(u) !== suitOf(c) || strength(s.game, u) < strength(s.game, c));
}

const by = <T,>(arr: T[], f: (x: T) => number) => arr.reduce((a, b) => (f(b) < f(a) ? b : a));
const maxBy = <T,>(arr: T[], f: (x: T) => number) => arr.reduce((a, b) => (f(b) > f(a) ? b : a));

function beats(s: TrickState, trick: Play[], player: number, c: Card): boolean {
  return trickWinner(s, [...trick, { player, card: c }]) === player;
}

// ---------- Briscola ----------

function briscolaAi(s: TrickState, p: number, hand: Card[], level: AiLevel): Card {
  const trumpSuit = s.trump ? suitOf(s.trump) : null;
  const isTrump = (c: Card) => suitOf(c) === trumpSuit;
  const pts = (c: Card) => cardPoints('briscola', c);
  // Costo di "buttare" una carta: punti regalati, più il valore di tenersi una briscola.
  // 151: conviene tenersi Re e Cavallo dello stesso seme finché non si accusano.
  const declared = (su: string) => (s.marriages ?? []).some((m) => m.player === p && m.suit === su);
  const keepsMarriage = (c: Card) =>
    s.game === 'centocinquantuno' &&
    (c.startsWith('10') || c.startsWith('9')) &&
    !declared(suitOf(c)) &&
    hand.includes(`${c.startsWith('10') ? 9 : 10}${suitOf(c)}`);
  const cost = (c: Card) =>
    pts(c) + (isTrump(c) ? 5 + strength('briscola', c) : 0) + (keepsMarriage(c) ? (isTrump(c) ? 30 : 15) : 0);

  if (level === 'hard' && s.stock.length === 0 && s.numPlayers === 2) {
    return briscolaEndgame(s, p);
  }

  if (s.trick.length === 0) return by(hand, cost);

  const tablePts = s.trick.reduce((a, t) => a + pts(t.card), 0);
  const winners = hand.filter((c) => beats(s, s.trick, p, c));
  // Prendo con una carta dello stesso seme (non briscola): scelgo quella che vale di più.
  const sameSuitWins = winners.filter((c) => !isTrump(c));
  if (sameSuitWins.length) return maxBy(sameSuitWins, pts);
  const trumpWins = winners.filter(isTrump);
  if (trumpWins.length) {
    const lowTrump = by(trumpWins, (c) => strength('briscola', c));
    const lowIsCheap = pts(lowTrump) <= 4;
    if (tablePts >= 10 || (tablePts >= 3 && lowIsCheap) || (level === 'hard' && tablePts >= 2 && pts(lowTrump) === 0)) {
      return lowTrump;
    }
  }
  return by(hand, cost);
}

/** A mazzo finito le carte dell'avversario sono note: ricerca esaustiva. */
function briscolaEndgame(s: TrickState, p: number): Card {
  const opp = 1 - p;
  const known: TrickState = { ...s, hands: s.hands.map((h, i) => (i === opp ? unseenCards(s, p) : h)) };
  let bestCard = s.hands[p][0];
  let best = -Infinity;
  for (const c of legalMoves(known, p)) {
    const v = minimax(playCard(known, p, c), p);
    if (v > best) {
      best = v;
      bestCard = c;
    }
  }
  return bestCard;
}

function minimax(s: TrickState, me: number): number {
  if (s.phase === 'trickDone') {
    const winner = trickWinner(s, s.trick);
    const pts = s.trick.reduce((a, t) => a + cardPoints('briscola', t.card), 0);
    const sign = winner === me ? 1 : -1;
    const next = resolveTrick(s);
    if (next.phase !== 'playing') return sign * pts;
    return sign * pts + minimax(next, me);
  }
  const moves = legalMoves(s, s.turn);
  const vals = moves.map((c) => minimax(playCard(s, s.turn, c), me));
  return s.turn === me ? Math.max(...vals) : Math.min(...vals);
}

// ---------- Tresette (a coppie) ----------

function tresetteAi(s: TrickState, p: number, legal: Card[], level: AiLevel): Card {
  const st = (c: Card) => strength('tresette', c);
  const pts = (c: Card) => cardPoints('tresette', c);
  const unseen = level === 'hard' ? unseenCards(s, p) : null;
  const top = (c: Card) => (unseen ? isTopOfSuit(s, c, unseen) : c.startsWith('3'));
  const hand = s.hands[p];

  if (s.trick.length === 0) {
    // Gioco una carta sicura (la più alta rimasta nel seme), meglio se vale punti.
    const sure = legal.filter(top);
    if (sure.length) return maxBy(sure, (c) => pts(c) * 10 + st(c));
    // Altrimenti apro col seme più lungo con una carta bassa.
    const len = (c: Card) => hand.filter((h) => suitOf(h) === suitOf(c)).length;
    return by(legal, (c) => -len(c) * 20 + pts(c) * 5 + st(c));
  }

  const ledSuit = suitOf(s.trick[0].card);
  const current = trickWinner(s, s.trick);
  const partnerWinning = teamOf(s, current) === teamOf(s, p);
  const last = s.trick.length === s.numPlayers - 1;
  const winningCard = s.trick.find((t) => t.player === current)!.card;
  const partnerSafe =
    partnerWinning && (last || (unseen ? isTopOfSuit(s, winningCard, unseen) : st(winningCard) >= 9));
  const following = suitOf(legal[0]) === ledSuit;

  if (!following) {
    // Non ho il seme: se il compagno prende "carico" (do punti), altrimenti scarto liscio.
    return partnerSafe ? maxBy(legal, (c) => pts(c) * 10 - st(c)) : by(legal, (c) => pts(c) * 10 + st(c));
  }
  if (partnerWinning) {
    return partnerSafe ? maxBy(legal, (c) => pts(c) * 10 - st(c)) : by(legal, (c) => pts(c) * 10 + st(c));
  }
  const winners = legal.filter((c) => beats(s, s.trick, p, c));
  const tablePts = s.trick.reduce((a, t) => a + pts(t.card), 0);
  if (winners.length) {
    const lowWin = by(winners, st);
    if (last || top(lowWin) || tablePts >= 3) return last ? by(winners, st) : lowWin;
  }
  return by(legal, (c) => pts(c) * 10 + st(c));
}

// ---------- Tresette a perdere (ognuno per sé, vince chi fa meno punti) ----------

function perdereAi(s: TrickState, p: number, legal: Card[], level: AiLevel): Card {
  const st = (c: Card) => strength('tresette-perdere', c);
  const pts = (c: Card) => cardPoints('tresette-perdere', c);
  const unseen = level === 'hard' ? unseenCards(s, p) : null;

  if (s.trick.length === 0) {
    // Apro con la carta che ha più probabilità di essere superata.
    const higherOut = (c: Card) =>
      unseen ? unseen.filter((u) => suitOf(u) === suitOf(c) && st(u) > st(c)).length : 10 - st(c);
    return maxBy(legal, (c) => higherOut(c) * 10 - pts(c) * 4 - st(c));
  }

  const ledSuit = suitOf(s.trick[0].card);
  const following = suitOf(legal[0]) === ledSuit;
  if (!following) {
    // Non ho il seme: scarico la carta più pericolosa (punti, poi forza).
    return maxBy(legal, (c) => pts(c) * 10 + st(c));
  }
  const under = legal.filter((c) => !beats(s, s.trick, p, c));
  if (under.length) return maxBy(under, (c) => pts(c) * 10 + st(c));
  // Devo superare: se sono l'ultimo prendo comunque, quindi mi libero della carta più alta.
  const last = s.trick.length === s.numPlayers - 1;
  if (last) return maxBy(legal, (c) => st(c) - pts(c) * 3);
  return by(legal, st);
}
