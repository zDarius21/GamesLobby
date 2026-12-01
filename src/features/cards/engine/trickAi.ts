/** Giocatori automatici per Briscola, 151, Tresette e Tresette a perdere. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel, Card, makeCard, pick, SUITS, suitOf } from './deck';
import {
  cardPoints,
  hasTrump,
  legalMoves,
  playCard,
  Play,
  resolveTrick,
  strength,
  teamOf,
  TrickState,
  trickWinner,
} from './trick';

export function chooseTrickCard(s: TrickState, player: number, level: AiLevel, rng: Rng): Card {
  const legal = legalMoves(s, player);
  if (legal.length === 1) return legal[0];
  if (level === 'easy') return pick(legal, rng);
  if (level === 'hard') return searchCard(s, player, legal, rng);
  return heuristicCard(s, player, legal, level);
}

/** Scelta "a regole" (livello medio, e mossa dei giocatori simulati nella ricerca del difficile). */
function heuristicCard(s: TrickState, player: number, legal: Card[], level: AiLevel): Card {
  if (legal.length === 1) return legal[0];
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

  if (s.trick.length === 0) return by(hand, cost);

  // Briscola in quattro: se la presa è già del compagno non la supero; se gioco per ultimo
  // gli "carico" la carta che vale di più (senza sprecare briscole).
  if (teamOf(s, trickWinner(s, s.trick)) === teamOf(s, p) && s.trick.length > 0) {
    if (s.trick.length === s.numPlayers - 1) {
      const plain = hand.filter((c) => !isTrump(c));
      if (plain.length) return maxBy(plain, (c) => pts(c) * 10 - strength('briscola', c));
    }
    return by(hand, cost);
  }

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
  const hands = [0, 1].map((i) => (i === opp ? unseenCards(s, p) : s.hands[i].slice()));
  const trumpSuit = s.trump ? suitOf(s.trump) : null;
  const obliged = s.game === 'centocinquantuno'; // 151: a mazzo finito si risponde al seme o si gioca briscola
  const pts = (c: Card) => cardPoints('briscola', c);
  const st = (c: Card) => strength('briscola', c);
  const legal = (hand: Card[], lead: Card | null) => {
    if (!lead || !obliged) return hand.slice();
    const follow = hand.filter((c) => suitOf(c) === suitOf(lead));
    if (follow.length) return follow;
    const trumps = hand.filter((c) => suitOf(c) === trumpSuit);
    return trumps.length ? trumps : hand.slice();
  };
  const secondWins = (lead: Card, c: Card) =>
    suitOf(c) === suitOf(lead) ? st(c) > st(lead) : suitOf(c) === trumpSuit;

  // valore (punti miei − punti suoi) delle prese che restano, con potatura alfa-beta
  const search = (turn: number, lead: Card | null, leadPlayer: number, alpha: number, beta: number): number => {
    if (!lead && hands[0].length === 0 && hands[1].length === 0) return 0;
    const maximizing = turn === p;
    let best = maximizing ? -Infinity : Infinity;
    for (const c of legal(hands[turn], lead)) {
      const idx = hands[turn].indexOf(c);
      hands[turn].splice(idx, 1);
      let v: number;
      if (!lead) v = search(1 - turn, c, turn, alpha, beta);
      else {
        const winner = secondWins(lead, c) ? turn : leadPlayer;
        const gain = pts(lead) + pts(c);
        v = (winner === p ? gain : -gain) + search(winner, null, winner, alpha, beta);
      }
      hands[turn].splice(idx, 0, c);
      if (maximizing) {
        if (v > best) best = v;
        if (best > alpha) alpha = best;
      } else {
        if (v < best) best = v;
        if (best < beta) beta = best;
      }
      if (alpha >= beta) break;
    }
    return best;
  };

  const lead = s.trick.length ? s.trick[0].card : null;
  const leadPlayer = s.trick.length ? s.trick[0].player : p;
  let bestCard = s.hands[p][0];
  let best = -Infinity;
  for (const c of legal(hands[p], lead)) {
    const idx = hands[p].indexOf(c);
    hands[p].splice(idx, 1);
    let v: number;
    if (!lead) v = search(opp, c, p, -Infinity, Infinity);
    else {
      const winner = secondWins(lead, c) ? p : leadPlayer;
      const gain = pts(lead) + pts(c);
      v = (winner === p ? gain : -gain) + search(winner, null, winner, -Infinity, Infinity);
    }
    hands[p].splice(idx, 0, c);
    if (v > best) {
      best = v;
      bestCard = c;
    }
  }
  return bestCard;
}

// ---------- Livello difficile: ricerca con simulazioni ----------

/**
 * Per ogni mossa possibile immagina più volte le carte che non vede (compatibili con quello che sa:
 * carte uscite, semi che gli altri non hanno, accuse dichiarate), gioca la smazzata fino in fondo con
 * il giocatore "medio" per tutti e sceglie la mossa che in media rende di più.
 * A Briscola/151 a mazzo finito le carte sono tutte note: ricerca esatta.
 */
function searchCard(s: TrickState, p: number, legal: Card[], rng: Rng): Card {
  if (hasTrump(s.game) && s.numPlayers === 2 && s.stock.length === 0) return briscolaEndgame(s, p);
  // tante simulazioni quante ne stanno in circa un quarto di secondo (minimo 24)
  const maxSamples = s.numPlayers === 2 ? 120 : 60;
  const deadline = Date.now() + 250;
  const totals = legal.map(() => 0);
  for (let i = 0; i < maxSamples && (i < 24 || Date.now() < deadline); i++) {
    const world = determinize(s, p, rng);
    legal.forEach((c, k) => {
      totals[k] += handValue(rollout(playCard(world, p, c)), p);
    });
  }
  let best = 0;
  for (let k = 1; k < legal.length; k++) if (totals[k] > totals[best]) best = k;
  return legal[best];
}

/** Gioca la smazzata fino alla fine con il giocatore medio. */
function rollout(s: TrickState): TrickState {
  let st = s;
  let guard = 0;
  while ((st.phase === 'playing' || st.phase === 'trickDone') && guard++ < 200) {
    if (st.phase === 'trickDone') st = resolveTrick(st);
    else st = playCard(st, st.turn, heuristicCard(st, st.turn, legalMoves(st, st.turn), 'medium'));
  }
  return st;
}

/** Quanto rende la smazzata finita per il giocatore p (più alto = meglio). */
function handValue(s: TrickState, p: number): number {
  const h = s.lastHand!;
  if (s.game === 'briscola' || s.game === 'centocinquantuno') {
    const t = teamOf(s, p);
    return h.points[t] - h.points[1 - t];
  }
  if (s.game === 'tresette') {
    const t = teamOf(s, p);
    const v = (team: number) => h.raw[team] + (h.lastTrickTeam === team ? 3 : 0) + (h.accuse?.[team] ?? 0) * 3;
    return v(t) - v(1 - t);
  }
  // Tresette a perdere: meno punti si prendono meglio è.
  const others = h.points.filter((_, i) => i !== p);
  return others.reduce((a, b) => a + b, 0) / others.length - h.points[p] - h.raw[p] / 30;
}

/** Un "mondo" possibile: distribuisce a caso le carte che p non vede, rispettando ciò che si sa. */
function determinize(s: TrickState, p: number, rng: Rng): TrickState {
  const seen = new Set<Card>([...s.hands[p], ...s.trick.map((t) => t.card), ...s.captured.flat()]);
  const trumpInStock = !!s.trump && s.stock.length > 0;
  if (trumpInStock) seen.add(s.trump!);
  const pool: Card[] = [];
  for (const su of SUITS) for (let r = 1; r <= 10; r++) if (!seen.has(makeCard(r, su))) pool.push(makeCard(r, su));

  // carte sicuramente in mano a qualcuno: le accuse del 151 non ancora giocate
  // e, nel Tresette in due, le carte pescate (mostrate a tutti)
  const forced = new Map<number, Card[]>();
  (s.shown ?? []).forEach((cards, q) => {
    if (q === p) return;
    const known = cards.filter((c) => pool.includes(c));
    if (known.length) forced.set(q, known);
  });
  for (const m of s.marriages ?? []) {
    if (m.player === p) continue;
    for (const c of [`10${m.suit}`, `9${m.suit}`]) {
      if (pool.includes(c)) forced.set(m.player, [...(forced.get(m.player) ?? []), c]);
    }
  }
  const others = s.hands.map((_, i) => i).filter((i) => i !== p);
  const stockHidden = trumpInStock ? s.stock.length - 1 : s.stock.length;
  const voids = s.voids ?? [];

  for (let attempt = 0; attempt < 12; attempt++) {
    const bag = pool.filter((c) => !others.some((q) => forced.get(q)?.includes(c)));
    shuffleInPlace(bag, rng);
    const hands = s.hands.map((h) => h.slice());
    let ok = true;
    // prima chi ha più vincoli
    const order = others.slice().sort((a, b) => (voids[b]?.length ?? 0) - (voids[a]?.length ?? 0));
    for (const q of order) {
      const need = s.hands[q].length;
      const mine = (forced.get(q) ?? []).slice(0, need);
      const allowed = (c: Card) => attempt >= 10 || !(voids[q] ?? []).includes(suitOf(c));
      for (let i = 0; i < bag.length && mine.length < need; ) {
        if (allowed(bag[i])) mine.push(bag.splice(i, 1)[0]);
        else i++;
      }
      if (mine.length < need) {
        ok = false;
        break;
      }
      hands[q] = mine;
    }
    if (!ok || bag.length < stockHidden) continue;
    const stock = bag.slice(0, stockHidden);
    if (trumpInStock) stock.push(s.trump!);
    return { ...s, hands, stock };
  }
  return s; // non dovrebbe succedere: si gioca con quello che si ha
}

function shuffleInPlace<T>(a: T[], rng: Rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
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
