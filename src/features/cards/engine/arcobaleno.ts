/**
 * Arcobaleno: gioco a perdere le carte con un mazzo di 108 carte a quattro colori, da 2 a 8 giocatori
 * (sul telefono contro il computer fino a 4, online fino a 8).
 *
 * Carta = "<colore><valore><copia>":
 * - colore R rosso, G giallo, V verde, B blu; N per i jolly (senza colore);
 * - valore 0–9, S salta, I inverti, P pesca due; per i jolly J (cambia colore) e Q (pesca quattro);
 * - la copia distingue i doppioni (ogni colore ha uno 0 e due carte per ogni altro valore, più 4 J e 4 Q).
 *
 * Si ricevono 7 carte. A turno si gioca una carta dello stesso colore o dello stesso valore di quella in cima agli
 * scarti, oppure un jolly (che sceglie il colore); il +4 si può giocare solo senza carte del colore richiesto.
 * Chi non gioca pesca una carta: se si può giocare può tirarla subito, altrimenti passa il turno.
 * Chi resta con una carta deve dire «Ultima!»: se non lo fa, finché il giocatore successivo non ha mosso, chiunque
 * può segnalarlo e lui pesca 2 carte. Chi finisce le carte vince la smazzata e prende i punti di quelle rimaste agli
 * altri (numeri il loro valore, carte azione 20, jolly 50). Vince la partita chi arriva per primo all'obiettivo.
 */
import { mulberry32, shuffle } from '@/features/game/engine/rng';

export type ArcoColor = 'R' | 'G' | 'V' | 'B';
export type ArcoCard = string;

export const ARCO_COLORS: ArcoColor[] = ['R', 'G', 'V', 'B'];
export const ARCO_COLOR_NAMES: Record<ArcoColor, string> = { R: 'Rosso', G: 'Giallo', V: 'Verde', B: 'Blu' };

export const ARCO_HAND = 7;
/** Giocatori al massimo (8 × 7 carte lasciano comunque 52 carte nel mazzo). */
export const ARCO_MAX_PLAYERS = 8;
/** Lunghezze di partita a scelta (punti da raggiungere). */
export const ARCO_GOALS = [500, 300, 150];
/** Carte da pescare per chi viene sorpreso senza aver detto «Ultima!». */
export const CAUGHT_PENALTY = 2;

export const arcoColorOf = (c: ArcoCard) => c.charAt(0) as ArcoColor | 'N';
export const arcoValueOf = (c: ArcoCard) => c.charAt(1);
export const isArcoWild = (c: ArcoCard) => arcoColorOf(c) === 'N';
export const isArcoNumber = (c: ArcoCard) => /\d/.test(arcoValueOf(c));
export const isArcoAction = (c: ArcoCard) => !isArcoWild(c) && !isArcoNumber(c);

const VALUE_NAMES: Record<string, string> = { S: 'Salta', I: 'Inverti', P: '+2', J: 'Jolly', Q: 'Jolly +4' };

export function arcoCardName(c: ArcoCard): string {
  const v = arcoValueOf(c);
  if (isArcoWild(c)) return VALUE_NAMES[v];
  const color = ARCO_COLOR_NAMES[arcoColorOf(c) as ArcoColor].toLowerCase();
  return `${VALUE_NAMES[v] ?? v} ${color}`;
}

/** Punti di una carta rimasta in mano: numeri il loro valore, carte azione 20, jolly 50. */
export function arcoPoints(c: ArcoCard): number {
  if (isArcoWild(c)) return 50;
  if (isArcoAction(c)) return 20;
  return Number(arcoValueOf(c));
}

export function newArcoDeck(): ArcoCard[] {
  const deck: ArcoCard[] = [];
  for (const col of ARCO_COLORS) {
    deck.push(`${col}00`);
    for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'I', 'P']) deck.push(`${col}${v}0`, `${col}${v}1`);
  }
  for (let k = 0; k < 4; k++) deck.push(`NJ${k}`, `NQ${k}`);
  return deck;
}

/** Ordine della mano: per colore (rosso, giallo, verde, blu, jolly) e poi per valore. */
export function sortArcoHand(hand: ArcoCard[]): ArcoCard[] {
  const order = '0123456789SIPJQ';
  const co = (c: ArcoCard) => (isArcoWild(c) ? 9 : ARCO_COLORS.indexOf(arcoColorOf(c) as ArcoColor));
  return hand.slice().sort((a, b) => co(a) - co(b) || order.indexOf(arcoValueOf(a)) - order.indexOf(arcoValueOf(b)) || a.localeCompare(b));
}

// ---------- Stato ----------

export type ArcoEventType =
  /** «Ultima!» detto da `player`. */
  | 'call'
  /** `player` ha sorpreso `target` senza «Ultima!»: `target` pesca `count` carte. */
  | 'caught'
  | 'skip'
  | 'reverse'
  /** `target` pesca `count` carte per un +2 o un +4 giocato da `player`. */
  | 'drawPenalty'
  /** `player` ha giocato un jolly e scelto `color`. */
  | 'color'
  /** `player` ha pescato una carta (e, se non la può giocare, passa). */
  | 'draw'
  | 'pass';

export interface ArcoEvent {
  /** Numero progressivo (cambia a ogni evento: serve per mostrare gli avvisi una volta sola). */
  no: number;
  type: ArcoEventType;
  player: number;
  target?: number;
  count?: number;
  color?: ArcoColor;
}

export interface ArcoHandResult {
  /** Chi ha finito le carte. */
  winner: number;
  /** Per giocatore: punti delle carte rimaste in mano. */
  left: number[];
  /** Per giocatore: punti presi nella smazzata (solo chi ha vinto). */
  points: number[];
}

export interface ArcobalenoState {
  kind: 'arcobaleno';
  game: 'arcobaleno';
  numPlayers: number;
  hands: ArcoCard[][];
  stock: ArcoCard[];
  /** Scarti: l'ultima è quella in cima. */
  discard: ArcoCard[];
  /** Colore da seguire (quello della carta in cima, o quello scelto col jolly). */
  color: ArcoColor;
  /** Verso del giro: 1 = come i posti (antiorario), -1 = al contrario. */
  direction: 1 | -1;
  turn: number;
  phase: 'playing' | 'handOver' | 'gameOver';
  /** Carta appena pescata da chi è di turno, che si può giocare: la tira o passa. */
  drawn: ArcoCard | null;
  /** Per giocatore: ha detto «Ultima!» (vale finché ha una o due carte). */
  called: boolean[];
  /** Chi è rimasto con una carta senza dire «Ultima!»: gli altri possono segnalarlo fino alla prossima mossa. */
  exposed: number | null;
  /** Chi ha giocato la carta in cima agli scarti (-1: carta girata dal mazzo). */
  lastPlayer: number;
  lastEvent: ArcoEvent | null;
  eventNo: number;
  dealer: number;
  handNo: number;
  scores: number[];
  target: number;
  lastHand: ArcoHandResult | null;
  seed: number;
}

export type ArcoAction =
  | { type: 'play'; card: ArcoCard; color?: ArcoColor }
  | { type: 'draw' }
  | { type: 'pass' }
  /** «Ultima!»: con due carte prima di giocare la penultima, o con una carta se non l'hai ancora detto. */
  | { type: 'call' }
  /** Segnala chi è rimasto con una carta senza dire «Ultima!». */
  | { type: 'catch' };

// ---------- Creazione ----------

export function createArcobalenoGame(seed: number, players = 4, target = ARCO_GOALS[0]): ArcobalenoState {
  const n = players >= 2 && players <= ARCO_MAX_PLAYERS ? players : 4;
  return deal({
    kind: 'arcobaleno',
    game: 'arcobaleno',
    numPlayers: n,
    hands: [],
    stock: [],
    discard: [],
    color: 'R',
    direction: 1,
    turn: 0,
    phase: 'playing',
    drawn: null,
    called: Array(n).fill(false),
    exposed: null,
    lastPlayer: -1,
    lastEvent: null,
    eventNo: 0,
    dealer: Math.floor(mulberry32(seed)() * n),
    handNo: 0,
    scores: Array(n).fill(0),
    target: ARCO_GOALS.includes(target) ? target : ARCO_GOALS[0],
    lastHand: null,
    seed,
  });
}

function deal(s: ArcobalenoState): ArcobalenoState {
  const handNo = s.handNo + 1;
  const n = s.numPlayers;
  const deck = shuffle(newArcoDeck(), mulberry32((s.seed + handNo * 7919) >>> 0));
  const hands = Array.from({ length: n }, (_, p) => deck.slice(p * ARCO_HAND, (p + 1) * ARCO_HAND));
  const stock = deck.slice(n * ARCO_HAND);
  // la prima carta scoperta è sempre un numero: le altre tornano in fondo al mazzo
  let first = stock.pop()!;
  while (!isArcoNumber(first)) {
    stock.unshift(first);
    first = stock.pop()!;
  }
  return {
    ...s,
    hands,
    stock,
    discard: [first],
    color: arcoColorOf(first) as ArcoColor,
    direction: 1,
    turn: (s.dealer + 1) % n,
    phase: 'playing',
    drawn: null,
    called: Array(n).fill(false),
    exposed: null,
    lastPlayer: -1,
    lastEvent: null,
    handNo,
  };
}

// ---------- Regole ----------

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const arcoTop = (s: ArcobalenoState): ArcoCard => s.discard[s.discard.length - 1];

/** Posto che viene `steps` turni dopo `p`, nel verso del giro. */
export function arcoNext(s: Pick<ArcobalenoState, 'numPlayers' | 'direction'>, p: number, steps = 1): number {
  const n = s.numPlayers;
  return (((p + s.direction * steps) % n) + n) % n;
}

/** La carta si può mettere sopra gli scarti (senza contare la regola del +4)? */
function matches(s: ArcobalenoState, c: ArcoCard): boolean {
  if (isArcoWild(c)) return true;
  if (arcoColorOf(c) === s.color) return true;
  const top = arcoTop(s);
  return !isArcoWild(top) && arcoValueOf(top) === arcoValueOf(c);
}

/** Il giocatore ha carte del colore da seguire? (il +4 si gioca solo senza) */
const hasColor = (s: ArcobalenoState, p: number) => s.hands[p].some((c) => !isArcoWild(c) && arcoColorOf(c) === s.color);

/** Perché la carta non si può giocare adesso (null: si può). */
export function arcoPlayError(s: ArcobalenoState, p: number, c: ArcoCard): string | null {
  if (s.phase !== 'playing' || s.turn !== p) return 'Non è il tuo turno';
  if (!s.hands[p].includes(c)) return 'Non hai questa carta';
  if (s.drawn && c !== s.drawn) return 'Puoi giocare solo la carta che hai pescato, oppure passare';
  if (!matches(s, c)) return `Serve una carta ${ARCO_COLOR_NAMES[s.color].toLowerCase()} o dello stesso valore`;
  if (arcoValueOf(c) === 'Q' && hasColor(s, p)) {
    return `Il +4 si gioca solo se non hai carte ${ARCO_COLOR_NAMES[s.color].toLowerCase()}`;
  }
  return null;
}

/** Carte che il giocatore può giocare adesso. */
export function arcoLegalPlays(s: ArcobalenoState, p: number): ArcoCard[] {
  if (s.phase !== 'playing' || s.turn !== p) return [];
  return s.hands[p].filter((c) => arcoPlayError(s, p, c) === null);
}

/** Si può dire «Ultima!» adesso? */
export function canCallLast(s: ArcobalenoState, p: number): boolean {
  if (s.phase !== 'playing' || s.called[p]) return false;
  const left = s.hands[p].length;
  // con una carta, se non l'hai detto (finché nessuno ti ha sorpreso)
  if (left === 1) return s.exposed === p;
  // con due carte, nel tuo turno, prima di giocare la penultima
  return left === 2 && s.turn === p && arcoLegalPlays(s, p).length > 0;
}

/** Si può segnalare chi non ha detto «Ultima!»? */
export const canCatch = (s: ArcobalenoState, p: number) => s.phase === 'playing' && s.exposed !== null && s.exposed !== p;

// ---------- Azioni ----------

/** Copia modificabile dello stato. */
function clone(s: ArcobalenoState): ArcobalenoState {
  return {
    ...s,
    hands: s.hands.map((h) => h.slice()),
    stock: s.stock.slice(),
    discard: s.discard.slice(),
    called: s.called.slice(),
  };
}

function event(t: ArcobalenoState, e: Omit<ArcoEvent, 'no'>) {
  t.eventNo += 1;
  t.lastEvent = { ...e, no: t.eventNo };
}

/** Pesca fino a `k` carte (se il mazzo finisce si rimescolano gli scarti tranne quello in cima). Restituisce le carte. */
function drawInto(t: ArcobalenoState, p: number, k: number): ArcoCard[] {
  const got: ArcoCard[] = [];
  for (let i = 0; i < k; i++) {
    if (t.stock.length === 0) {
      if (t.discard.length <= 1) break;
      const top = t.discard.pop()!;
      t.stock = shuffle(t.discard, mulberry32((t.seed + t.handNo * 131 + t.eventNo * 977 + i) >>> 0));
      t.discard = [top];
    }
    const c = t.stock.pop()!;
    t.hands[p].push(c);
    got.push(c);
  }
  // chi pesca deve dire di nuovo «Ultima!» quando torna a restare con una carta
  if (got.length) t.called[p] = false;
  return got;
}

/** Chiude la smazzata: chi ha finito le carte prende i punti di quelle rimaste agli altri. */
function endHand(t: ArcobalenoState, winner: number): ArcobalenoState {
  const left = t.hands.map((h) => h.reduce((a, c) => a + arcoPoints(c), 0));
  const total = left.reduce((a, b) => a + b, 0);
  const points = t.hands.map((_, p) => (p === winner ? total : 0));
  const scores = t.scores.map((v, p) => v + points[p]);
  return {
    ...t,
    scores,
    turn: -1,
    drawn: null,
    exposed: null,
    lastHand: { winner, left, points },
    phase: scores[winner] >= t.target ? 'gameOver' : 'handOver',
  };
}

function play(s: ArcobalenoState, p: number, card: ArcoCard, chosen?: ArcoColor): ArcobalenoState {
  const err = arcoPlayError(s, p, card);
  check(!err, err!);
  const wild = isArcoWild(card);
  check(!wild || (chosen && ARCO_COLORS.includes(chosen)), 'Scegli un colore');
  const t = clone(s);
  t.hands[p] = t.hands[p].filter((c) => c !== card);
  t.discard.push(card);
  t.color = wild ? chosen! : (arcoColorOf(card) as ArcoColor);
  t.drawn = null;
  t.exposed = null;
  t.lastPlayer = p;
  t.lastEvent = null;
  t.eventNo += 1;
  const left = t.hands[p].length;
  if (left === 1 && !t.called[p]) t.exposed = p;
  if (left !== 1) t.called[p] = false;

  const v = arcoValueOf(card);
  if (wild) event(t, { type: 'color', player: p, color: t.color });
  let next = arcoNext(t, p);
  if (v === 'S') {
    event(t, { type: 'skip', player: p, target: next });
    next = arcoNext(t, p, 2);
  } else if (v === 'I') {
    t.direction = t.direction === 1 ? -1 : 1;
    event(t, { type: 'reverse', player: p });
    // in due l'inverti fa saltare il turno all'altro
    next = t.numPlayers === 2 ? p : arcoNext(t, p);
  } else if (v === 'P' || v === 'Q') {
    const victim = next;
    const count = v === 'P' ? 2 : 4;
    drawInto(t, victim, count);
    event(t, { type: 'drawPenalty', player: p, target: victim, count, color: wild ? t.color : undefined });
    next = arcoNext(t, victim);
  }
  if (left === 0) return endHand(t, p);
  t.turn = next;
  return t;
}

function draw(s: ArcobalenoState, p: number): ArcobalenoState {
  check(s.phase === 'playing' && s.turn === p, 'Non è il tuo turno');
  check(!s.drawn, 'Hai già pescato: gioca la carta pescata oppure passa');
  const t = clone(s);
  t.exposed = null;
  const [c] = drawInto(t, p, 1);
  if (c && arcoPlayError(t, p, c) === null) {
    t.drawn = c;
    event(t, { type: 'draw', player: p, count: 1 });
    return t;
  }
  // carta che non si può giocare (o mazzo vuoto): il turno passa
  event(t, { type: 'draw', player: p, count: c ? 1 : 0 });
  t.turn = arcoNext(t, p);
  return t;
}

function pass(s: ArcobalenoState, p: number): ArcobalenoState {
  check(s.phase === 'playing' && s.turn === p, 'Non è il tuo turno');
  check(!!s.drawn, 'Prima devi pescare una carta');
  const t = clone(s);
  t.drawn = null;
  t.exposed = null;
  event(t, { type: 'pass', player: p });
  t.turn = arcoNext(t, p);
  return t;
}

function callLast(s: ArcobalenoState, p: number): ArcobalenoState {
  check(canCallLast(s, p), s.called[p] ? "Hai già detto «Ultima!»" : "Puoi dire «Ultima!» solo quando stai per restare con una carta");
  const t = clone(s);
  t.called[p] = true;
  if (t.exposed === p) t.exposed = null;
  event(t, { type: 'call', player: p });
  return t;
}

function catchLast(s: ArcobalenoState, p: number): ArcobalenoState {
  check(canCatch(s, p), 'Non c\'è nessuno da segnalare');
  const t = clone(s);
  const target = t.exposed!;
  t.exposed = null;
  const got = drawInto(t, target, CAUGHT_PENALTY);
  event(t, { type: 'caught', player: p, target, count: got.length });
  return t;
}

/** Applica l'azione del giocatore `p` (lancia un errore se non è valida). */
export function arcobalenoAct(s: ArcobalenoState, p: number, a: ArcoAction): ArcobalenoState {
  switch (a.type) {
    case 'play':
      return play(s, p, a.card, a.color);
    case 'draw':
      return draw(s, p);
    case 'pass':
      return pass(s, p);
    case 'call':
      return callLast(s, p);
    case 'catch':
      return catchLast(s, p);
  }
}

export function nextArcobalenoHand(s: ArcobalenoState): ArcobalenoState {
  if (s.phase !== 'handOver') return s;
  return deal({ ...s, dealer: (s.dealer + 1) % s.numPlayers, scores: s.scores.slice() });
}

export function arcobalenoOutcome(s: ArcobalenoState): 'won' | 'lost' | 'draw' {
  const best = Math.max(...s.scores);
  if (s.scores[0] < best) return 'lost';
  return s.scores.filter((v) => v === best).length > 1 ? 'draw' : 'won';
}
