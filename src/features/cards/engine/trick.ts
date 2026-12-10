/**
 * Giochi "a prese" (si gioca una carta a testa, il più forte prende): Briscola, 151 (briscola con
 * 5 carte e accuse Re+Cavallo), Tresette, Tresette a perdere. Logica pura e immutabile: ogni funzione restituisce un nuovo stato.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import { Card, newDeck, rankOf, Suit, SUITS, suitOf } from './deck';

export type TrickGame = 'briscola' | 'centocinquantuno' | 'tresette' | 'tresette-perdere';

/** Giochi con briscola (seme di briscola, pesca dal mazzo, punti 11/10/4/3/2). */
export const hasTrump = (g: TrickGame) => g === 'briscola' || g === 'centocinquantuno';

/** Accusa del 151: Re e Cavallo dello stesso seme in mano. */
export interface Marriage {
  player: number;
  suit: Suit;
  points: number;
}

/** Accuso del Tresette, dichiarato alla distribuzione. */
export interface TresetteAccuso {
  player: number;
  /** napoletana = Asso, Due e Tre dello stesso seme; tris/poker = tre o quattro Assi, Due o Tre. */
  kind: 'napoletana' | 'tris' | 'poker';
  cards: Card[];
  points: number;
}

/**
 * Tresette a coppie: segnale al compagno di chi apre la presa.
 * busso = ho ancora il Tre o il Due di questo seme, prendi e torna; striscio = ne ho ancora, ma solo carte dal Re
 * in giù (niente Asso, Due o Tre: si "striscia" una carta liscia);
 * volo = era l'ultima di questo seme.
 */
export type TresetteSignal = 'busso' | 'striscio' | 'volo';
export const TRESETTE_SIGNALS: TresetteSignal[] = ['busso', 'striscio', 'volo'];

export interface Play {
  player: number;
  card: Card;
  /** Tresette a coppie: segnale dato aprendo la presa. */
  signal?: TresetteSignal;
}

export interface TrickHandResult {
  /** Punti presi in questa smazzata, per squadra (o giocatore). */
  points: number[];
  /** Punti grezzi delle carte (Briscola: punti; Tresette: terzi di punto). */
  raw: number[];
  lastTrickTeam: number;
  /** Tresette a perdere: chi ha preso tutti i punti ("cappotto"), altrimenti null. */
  cappotto: number | null;
  /** 151 e Tresette: punti delle accuse. */
  accuse?: number[];
}

export interface TrickState {
  kind: 'trick';
  game: TrickGame;
  numPlayers: number;
  hands: Card[][];
  /** Carte ancora da pescare (Briscola). L'ultima è la briscola scoperta. */
  stock: Card[];
  trump: Card | null;
  trick: Play[];
  leader: number;
  turn: number;
  captured: Card[][];
  lastTrick: Play[] | null;
  lastTrickWinner: number | null;
  phase: 'playing' | 'trickDone' | 'handOver' | 'gameOver';
  dealer: number;
  handNo: number;
  /** Punteggio della partita per squadra (Briscola/Tresette a perdere: per giocatore). */
  scores: number[];
  target: number;
  lastHand: TrickHandResult | null;
  seed: number;
  /** Briscola: smazzate da vincere per aggiudicarsi la partita (1 = secca, 2 = 2 su 3, 3 = 3 su 5). */
  matchWins?: number;
  /** Briscola a più smazzate: smazzate vinte da ciascuno (o da ciascuna coppia). */
  handWins?: number[];
  /** 151: accuse fatte in questa smazzata. */
  marriages?: Marriage[];
  /** 151: accuse dell'ultima presa (da mostrare). */
  lastMarriages?: Marriage[];
  /** 151: scambio appena fatto del 7 di briscola con la briscola scoperta (da mostrare). */
  lastSwap?: { player: number; card: Card } | null;
  /** Tresette: accusi della smazzata in corso (fatti alla distribuzione). */
  accusi?: TresetteAccuso[];
  /** Semi che ogni giocatore ha dimostrato di non avere (non ha risposto quando era obbligato). */
  voids?: Suit[][];
  /** Tresette in due: carte appena pescate, mostrate a tutti (da far vedere sul tavolo). */
  lastDraws?: Play[] | null;
  /** Tresette in due: carte pescate (quindi note a tutti) ancora in mano a ciascun giocatore. */
  shown?: Card[][];
  /** Tresette in due: carte rimischiate e ridate con l'ammonto (cambia il mazzo della smazzata). */
  redeals?: number;
  /** Tresette in due: chi ha appena ammontato (da mostrare a inizio smazzata). */
  lastAmmonto?: { player: number; thirds: number } | null;
}

// ---------- Valori delle carte ----------

/** Forza di presa: più alto = più forte. */
const BRISCOLA_ORDER = [0, 10, 1, 9, 2, 3, 4, 5, 6, 7, 8]; // A > 3 > R > C > F > 7 > 6 > 5 > 4 > 2
const TRESETTE_ORDER = [0, 8, 9, 10, 1, 2, 3, 4, 5, 6, 7]; // 3 > 2 > A > R > C > F > 7 > 6 > 5 > 4

export function strength(game: TrickGame, c: Card): number {
  return (hasTrump(game) ? BRISCOLA_ORDER : TRESETTE_ORDER)[rankOf(c)];
}

const BRISCOLA_POINTS = [0, 11, 0, 10, 0, 0, 0, 0, 2, 3, 4];
/** Tresette: punti in terzi (asso = 3 terzi = 1 punto; 2, 3 e figure = 1 terzo). */
const TRESETTE_THIRDS = [0, 3, 1, 1, 0, 0, 0, 0, 1, 1, 1];

/** Tresette a perdere: l'asso di bastoni vale 11 punti (33 terzi). */
export const ASSO_BASTONI = '1B';

export function cardPoints(game: TrickGame, c: Card): number {
  if (game === 'tresette-perdere' && c === ASSO_BASTONI) return 33;
  return (hasTrump(game) ? BRISCOLA_POINTS : TRESETTE_THIRDS)[rankOf(c)];
}

/** Si gioca a coppie (0 e 2 contro 1 e 3): Tresette e Briscola in quattro. */
export const playsInTeams = (s: Pick<TrickState, 'game' | 'numPlayers'>) =>
  s.numPlayers === 4 && (s.game === 'tresette' || s.game === 'briscola');

export function numTeams(s: Pick<TrickState, 'game' | 'numPlayers'>): number {
  return playsInTeams(s) ? 2 : s.numPlayers;
}
export function teamOf(s: Pick<TrickState, 'game' | 'numPlayers'>, player: number): number {
  return playsInTeams(s) ? player % 2 : player;
}

/** Numeri di giocatori possibili (il primo è quello predefinito). */
export function trickPlayerOptions(game: TrickGame): number[] {
  if (game === 'briscola') return [2, 4];
  if (game === 'centocinquantuno') return [2];
  return [4, 2];
}

/**
 * Lunghezza della partita a scelta (il primo è il valore predefinito):
 * Briscola secca o al meglio di più smazzate, Tresette e Tresette a perdere ai 21 o ai 31.
 */
export function trickGoalOptions(game: TrickGame): { value: number; label: string }[] {
  if (game === 'briscola') {
    return [
      { value: 1, label: 'Secca' },
      { value: 2, label: '2 su 3' },
      { value: 3, label: '3 su 5' },
    ];
  }
  if (game === 'tresette' || game === 'tresette-perdere') {
    return [
      { value: 21, label: 'Ai 21' },
      { value: 31, label: 'Ai 31' },
    ];
  }
  return [];
}

/** Briscola giocata al meglio di più smazzate? */
export const isBriscolaMatch = (s: Pick<TrickState, 'game' | 'matchWins'>) => s.game === 'briscola' && (s.matchWins ?? 1) > 1;

// ---------- Creazione e smazzata ----------

export function createTrickGame(game: TrickGame, seed: number, players?: number, goal?: number): TrickState {
  const options = trickPlayerOptions(game);
  const numPlayers = players && options.includes(players) ? players : options[0];
  const goals = trickGoalOptions(game).map((g) => g.value);
  const chosen = goal !== undefined && goals.includes(goal) ? goal : goals[0];
  const teams = numTeams({ game, numPlayers });
  const base: TrickState = {
    kind: 'trick',
    game,
    numPlayers,
    hands: [],
    stock: [],
    trump: null,
    trick: [],
    leader: 0,
    turn: 0,
    captured: [],
    lastTrick: null,
    lastTrickWinner: null,
    phase: 'playing',
    dealer: Math.floor(mulberry32(seed)() * numPlayers),
    handNo: 0,
    scores: new Array(teams).fill(0),
    target: game === 'briscola' ? 61 : game === 'centocinquantuno' ? 151 : (chosen ?? 21),
    lastHand: null,
    seed,
    ...(game === 'briscola' && chosen > 1 ? { matchWins: chosen, handWins: new Array(teams).fill(0) } : {}),
  };
  return deal(base);
}

function deal(s: TrickState): TrickState {
  const handNo = s.handNo + 1;
  const deck = newDeck(mulberry32((s.seed + handNo * 7919 + (s.redeals ?? 0) * 104729) >>> 0));
  const n = s.numPlayers;
  const perHand = s.game === 'briscola' ? 3 : s.game === 'centocinquantuno' ? 5 : 10;
  const hands: Card[][] = [];
  for (let p = 0; p < n; p++) hands.push(deck.slice(p * perHand, (p + 1) * perHand));
  const rest = deck.slice(n * perHand);
  const leader = (s.dealer + 1) % n;
  return declareMarriages({
    ...s,
    hands,
    // la briscola è la prima carta dopo la distribuzione, messa scoperta in fondo al mazzo;
    // nel Tresette in due le carte che restano formano il mazzo da cui si pesca
    stock: hasTrump(s.game) ? [...rest.slice(1), rest[0]] : rest,
    trump: hasTrump(s.game) ? rest[0] : null,
    marriages: [],
    lastMarriages: [],
    lastSwap: null,
    accusi: s.game === 'tresette' ? hands.flatMap((h, p) => findTresetteAccusi(h, p)) : [],
    voids: hands.map(() => []),
    lastDraws: null,
    lastAmmonto: null,
    shown: hands.map(() => []),
    trick: [],
    leader,
    turn: leader,
    captured: hands.map(() => []),
    lastTrick: null,
    lastTrickWinner: null,
    phase: 'playing',
    handNo,
  });
}

// ---------- Ammonto (Tresette in due) ----------

/** Punti massimi (in terzi) per poter ammontare: 1 punto e un terzo. */
export const AMMONTO_MAX_THIRDS = 4;

/** Punti in mano in terzi (Tresette). */
export const handThirds = (hand: Card[]) => hand.reduce((sum, c) => sum + TRESETTE_THIRDS[rankOf(c)], 0);

/**
 * Tresette in due: chi ha in mano al massimo 1 punto e ⅓ può chiedere di rimischiare e ridare le carte,
 * finché non ha giocato la sua prima carta della smazzata.
 */
export function canAmmontare(s: TrickState, player: number): boolean {
  return (
    s.game === 'tresette' &&
    s.numPlayers === 2 &&
    s.phase === 'playing' &&
    s.captured.every((c) => c.length === 0) &&
    !s.trick.some((t) => t.player === player) &&
    s.hands[player].length === 10 &&
    handThirds(s.hands[player]) <= AMMONTO_MAX_THIRDS
  );
}

/** Rimischia e ridà le carte della stessa smazzata (stesso mazziere, punteggi invariati). */
export function ammontare(s: TrickState, player: number): TrickState {
  if (!canAmmontare(s, player)) throw new Error('Puoi ammontare solo con al massimo 1 punto e ⅓, prima di giocare');
  const thirds = handThirds(s.hands[player]);
  const redealt = deal({ ...s, handNo: s.handNo - 1, redeals: (s.redeals ?? 0) + 1 });
  return { ...redealt, lastAmmonto: { player, thirds } };
}

/** Tresette: accusi presenti in una mano (napoletane, tre o quattro Assi/Due/Tre). */
export function findTresetteAccusi(hand: Card[], player: number): TresetteAccuso[] {
  const out: TresetteAccuso[] = [];
  for (const su of SUITS) {
    const nap = [`1${su}`, `2${su}`, `3${su}`];
    if (nap.every((c) => hand.includes(c))) out.push({ player, kind: 'napoletana', cards: nap, points: 3 });
  }
  for (const r of [1, 2, 3]) {
    const same = hand.filter((c) => rankOf(c) === r);
    if (same.length >= 3) out.push({ player, kind: same.length === 4 ? 'poker' : 'tris', cards: same, points: same.length });
  }
  return out;
}

/**
 * 151: accusa in automatico le coppie Re+Cavallo dello stesso seme appena un giocatore le ha in mano
 * (alla distribuzione, dopo la pescata o dopo lo scambio del 7). Ogni seme si accusa una volta sola.
 * Le accuse nuove vanno in `lastMarriages` (da mostrare).
 */
function declareMarriages(s: TrickState): TrickState {
  if (s.game !== 'centocinquantuno') return s;
  const done = s.marriages ?? [];
  const fresh: Marriage[] = [];
  s.hands.forEach((hand, player) => {
    for (const su of SUITS) {
      if (done.some((m) => m.player === player && m.suit === su)) continue;
      if (hand.includes(`10${su}`) && hand.includes(`9${su}`)) {
        fresh.push({ player, suit: su, points: s.trump && suitOf(s.trump) === su ? 40 : 20 });
      }
    }
  });
  return { ...s, marriages: [...done, ...fresh], lastMarriages: fresh };
}

// ---------- Mosse ----------

export function legalMoves(s: TrickState, player: number): Card[] {
  const hand = s.hands[player];
  if (s.trick.length === 0) return hand;
  // Briscola: nessun obbligo. 151: obblighi solo a mazzo finito.
  if (s.game === 'briscola' || (s.game === 'centocinquantuno' && s.stock.length > 0)) return hand;
  const led = suitOf(s.trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  if (follow.length) return follow;
  // 151 a mazzo finito: se non hai il seme devi giocare briscola, se ce l'hai.
  if (s.game === 'centocinquantuno' && s.trump) {
    const trumps = hand.filter((c) => suitOf(c) === suitOf(s.trump!));
    if (trumps.length) return trumps;
  }
  return hand;
}

/** Il 7 del seme di briscola. */
export const sevenOfTrump = (s: Pick<TrickState, 'trump'>): Card | null => (s.trump ? `7${suitOf(s.trump)}` : null);

/**
 * 151: chi ha il 7 di briscola, nel suo turno e prima di giocare, può scambiarlo con la briscola
 * scoperta sotto il mazzo. Non si può più all'ultima pescata (restano solo 2 carte).
 */
export function canSwapSeven(s: TrickState, player: number): boolean {
  const seven = sevenOfTrump(s);
  return (
    s.game === 'centocinquantuno' &&
    s.phase === 'playing' &&
    s.turn === player &&
    !s.trick.some((t) => t.player === player) &&
    s.stock.length > 2 &&
    !!seven &&
    s.trump !== seven &&
    s.hands[player].includes(seven)
  );
}

export function swapSeven(s: TrickState, player: number): TrickState {
  if (!canSwapSeven(s, player)) throw new Error('Non puoi scambiare il 7 adesso');
  const seven = sevenOfTrump(s)!;
  const faceUp = s.trump!;
  const hands = s.hands.map((h, i) => (i === player ? h.map((c) => (c === seven ? faceUp : c)) : h));
  const stock = [...s.stock.slice(0, -1), seven];
  // se il Re o il Cavallo di briscola presi completano una coppia, si accusa subito
  const swapped = declareMarriages({ ...s, hands, stock, trump: seven, lastSwap: { player, card: faceUp } });
  return swapped.lastMarriages?.length ? swapped : { ...swapped, lastMarriages: s.lastMarriages };
}

/** Chi sta vincendo la presa (anche se incompleta). */
export function trickWinner(s: Pick<TrickState, 'game' | 'trump'>, trick: Play[]): number {
  const trumpSuit = s.trump ? suitOf(s.trump) : null;
  let best = trick[0];
  for (const p of trick.slice(1)) {
    const bs = suitOf(best.card);
    const ps = suitOf(p.card);
    if (ps === bs) {
      if (strength(s.game, p.card) > strength(s.game, best.card)) best = p;
    } else if (trumpSuit && ps === trumpSuit) {
      best = p;
    }
  }
  return best.player;
}

/**
 * Tresette a coppie: chi apre la presa può dare un segnale al compagno, una volta, giocando la carta.
 * Non alla prima presa della smazzata (è quella degli accusi).
 */
export function canSignal(s: TrickState, player: number): boolean {
  return (
    s.game === 'tresette' &&
    s.numPlayers === 4 &&
    s.phase === 'playing' &&
    s.turn === player &&
    s.trick.length === 0 &&
    s.captured.some((c) => c.length > 0)
  );
}

/** Segnali che si possono dare giocando `card`, in base alle altre carte dello stesso seme in mano. */
export function signalsFor(s: TrickState, player: number, card: Card): TresetteSignal[] {
  if (!canSignal(s, player) || !s.hands[player].includes(card)) return [];
  const rest = s.hands[player].filter((c) => c !== card && suitOf(c) === suitOf(card));
  const out: TresetteSignal[] = [];
  if (rest.some((c) => rankOf(c) === 3 || rankOf(c) === 2)) out.push('busso');
  // striscio: tutte le carte del seme (quella giocata e le altre) vanno dal Re in giù, e ne resta almeno un'altra
  const plain = (c: Card) => rankOf(c) >= 4;
  if (rest.length >= 1 && plain(card) && rest.every(plain)) out.push('striscio');
  if (rest.length === 0) out.push('volo');
  return out;
}

export function playCard(s: TrickState, player: number, card: Card, signal?: TresetteSignal): TrickState {
  if (s.phase !== 'playing' || s.turn !== player) throw new Error('Non è il tuo turno');
  if (!legalMoves(s, player).includes(card)) throw new Error('Mossa non valida');
  if (signal && !signalsFor(s, player, card).includes(signal)) throw new Error('Segnale non valido con questa carta');
  const hands = s.hands.map((h, i) => (i === player ? h.filter((c) => c !== card) : h));
  const trick: Play[] = [...s.trick, signal ? { player, card, signal } : { player, card }];
  const voids = trackVoids(s, player, card);
  // una carta pescata e mostrata, una volta giocata, non è più "da ricordare"
  const shown = s.shown?.some((c) => c.includes(card)) ? s.shown.map((c, i) => (i === player ? c.filter((x) => x !== card) : c)) : s.shown;
  if (trick.length === s.numPlayers) return { ...s, hands, trick, voids, shown, phase: 'trickDone' };
  return { ...s, hands, trick, voids, shown, turn: (player + 1) % s.numPlayers };
}

/** Se il giocatore non risponde quando era obbligato, si sa che non ha quel seme (e nel 151 nemmeno briscole). */
function trackVoids(s: TrickState, player: number, card: Card): Suit[][] | undefined {
  // finché si pesca, chi non ha un seme può ancora riceverlo: si registra solo a mazzo finito
  if (!s.trick.length || s.stock.length > 0) return s.voids;
  const obliged = s.game === 'tresette' || s.game === 'tresette-perdere' || s.game === 'centocinquantuno';
  const led = suitOf(s.trick[0].card);
  if (!obliged || suitOf(card) === led) return s.voids;
  const add: Suit[] = [led];
  if (s.game === 'centocinquantuno' && s.trump && suitOf(card) !== suitOf(s.trump)) add.push(suitOf(s.trump));
  const voids = (s.voids ?? s.hands.map(() => [])).map((v) => v.slice());
  for (const su of add) if (!voids[player].includes(su)) voids[player].push(su);
  return voids;
}

/** Chiude la presa completa: assegna le carte, pesca (Briscola) e passa alla presa successiva. */
export function resolveTrick(s: TrickState): TrickState {
  if (s.phase !== 'trickDone') return s;
  const winner = trickWinner(s, s.trick);
  const captured = s.captured.map((c, i) => (i === winner ? [...c, ...s.trick.map((p) => p.card)] : c));
  let hands = s.hands;
  let stock = s.stock;
  const draws: Play[] = [];
  if (stock.length) {
    hands = hands.map((h) => h.slice());
    stock = stock.slice();
    for (let k = 0; k < s.numPlayers; k++) {
      const p = (winner + k) % s.numPlayers;
      const c = stock.shift();
      if (c) {
        hands[p].push(c);
        draws.push({ player: p, card: c });
      }
    }
  }
  // Tresette in due: la carta pescata si mostra all'avversario.
  const showDraws = !hasTrump(s.game) && draws.length > 0;
  const shown = showDraws
    ? (s.shown ?? s.hands.map(() => [])).map((c, p) => [...c, ...draws.filter((d) => d.player === p).map((d) => d.card)])
    : s.shown;
  const next = declareMarriages({
    ...s,
    hands,
    stock,
    captured,
    trick: [],
    lastTrick: s.trick,
    lastTrickWinner: winner,
    leader: winner,
    turn: winner,
    phase: 'playing',
    lastMarriages: [],
    lastSwap: null,
    lastDraws: showDraws ? draws : null,
    shown,
  });
  // Il punteggio si conta solo a fine smazzata: la partita non si chiude mai a metà.
  return hands.every((h) => h.length === 0) ? endHand(next) : next;
}

function endHand(s: TrickState): TrickState {
  const teams = numTeams(s);
  const raw = new Array(teams).fill(0);
  s.captured.forEach((cards, p) => {
    for (const c of cards) raw[teamOf(s, p)] += cardPoints(s.game, c);
  });
  const lastTrickTeam = teamOf(s, s.lastTrickWinner ?? 0);
  let points: number[];
  let cappotto: number | null = null;
  let accuse: number[] | undefined;
  if (s.game === 'briscola') {
    points = raw.slice();
  } else if (s.game === 'centocinquantuno') {
    accuse = accusePoints(s);
    points = raw.map((v, i) => v + accuse![i]);
  } else {
    points = raw.map((t, i) => Math.floor(t / 3) + (i === lastTrickTeam ? 1 : 0));
    if (s.game === 'tresette') {
      accuse = new Array(teams).fill(0);
      for (const a of s.accusi ?? []) accuse[teamOf(s, a.player)] += a.points;
      points = points.map((v, i) => v + accuse![i]);
    }
    if (s.game === 'tresette-perdere') {
      // Cappotto: chi prende tutte le carte che valgono non prende nulla, gli altri tutti i punti della smazzata.
      const total = raw.reduce((a, b) => a + b, 0);
      const all = raw.findIndex((t) => t === total);
      if (all >= 0) {
        cappotto = all;
        const handPoints = Math.floor(total / 3) + 1;
        points = points.map((_, i) => (i === all ? 0 : handPoints));
      }
    }
  }
  const scores = s.game === 'briscola' ? points : s.scores.map((v, i) => v + points[i]);
  // Briscola al meglio di più smazzate: la smazzata la vince chi supera la metà dei punti (a 60 pari non conta).
  let handWins = s.handWins;
  if (isBriscolaMatch(s)) {
    const half = raw.reduce((a, b) => a + b, 0) / 2;
    const w = points.findIndex((p) => p > half);
    handWins = (s.handWins ?? points.map(() => 0)).map((v, i) => (i === w ? v + 1 : v));
  }
  const lastHand: TrickHandResult = { points, raw, lastTrickTeam, cappotto, accuse };
  const next: TrickState = { ...s, scores, handWins, lastHand };
  return { ...next, phase: isGameOver(next) ? 'gameOver' : 'handOver' };
}

function accusePoints(s: TrickState): number[] {
  const acc = new Array(s.numPlayers).fill(0);
  for (const m of s.marriages ?? []) acc[m.player] += m.points;
  return acc;
}

function isGameOver(s: TrickState): boolean {
  const { game, scores, target } = s;
  if (game === 'briscola') {
    // secca: una smazzata; altrimenti finché qualcuno non ne ha vinte abbastanza
    return isBriscolaMatch(s) ? Math.max(...(s.handWins ?? [0])) >= s.matchWins! : true;
  }
  const max = Math.max(...scores);
  if (max < target) return false;
  if (game === 'tresette' || game === 'centocinquantuno') return scores[0] !== scores[1]; // in parità si continua
  return true;
}

export function nextHand(s: TrickState): TrickState {
  if (s.phase !== 'handOver') return s;
  return deal({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

/** Risultato per il giocatore umano (posto 0). */
export function trickOutcome(s: TrickState): 'won' | 'lost' | 'draw' {
  if (isBriscolaMatch(s)) return (s.handWins?.[0] ?? 0) >= s.matchWins! ? 'won' : 'lost';
  if (s.game === 'briscola') return s.scores[0] > 60 ? 'won' : s.scores[0] === 60 ? 'draw' : 'lost';
  if (s.game === 'tresette' || s.game === 'centocinquantuno') return s.scores[0] > s.scores[1] ? 'won' : 'lost';
  const min = Math.min(...s.scores);
  const winners = s.scores.filter((v) => v === min).length;
  if (s.scores[0] !== min) return 'lost';
  return winners > 1 ? 'draw' : 'won';
}

/** Formatta i terzi di punto del Tresette: 7 → "2⅓". */
export function formatThirds(t: number): string {
  const whole = Math.floor(t / 3);
  const frac = ['', '⅓', '⅔'][t % 3];
  return whole === 0 && frac ? frac : `${whole}${frac}`;
}
