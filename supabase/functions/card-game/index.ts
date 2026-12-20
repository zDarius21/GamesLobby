// @ts-nocheck
// FILE GENERATO da scripts/build-edge.mjs: non modificarlo a mano.


// supabase/functions-src/card-game.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// src/features/game/engine/rng.ts
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// src/features/cards/engine/uno.ts
var ARCO_COLORS = ["R", "G", "V", "B"];
var ARCO_COLOR_NAMES = { R: "Rosso", G: "Giallo", V: "Verde", B: "Blu" };
var ARCO_HAND = 7;
var ARCO_MAX_PLAYERS = 8;
var ARCO_GOALS = [500, 300, 150];
var CAUGHT_PENALTY = 2;
var arcoColorOf = (c) => c.charAt(0);
var arcoValueOf = (c) => c.charAt(1);
var isArcoWild = (c) => arcoColorOf(c) === "N";
var isArcoNumber = (c) => /\d/.test(arcoValueOf(c));
var isArcoAction = (c) => !isArcoWild(c) && !isArcoNumber(c);
function arcoPoints(c) {
  if (isArcoWild(c)) return 50;
  if (isArcoAction(c)) return 20;
  return Number(arcoValueOf(c));
}
function newArcoDeck() {
  const deck = [];
  for (const col of ARCO_COLORS) {
    deck.push(`${col}00`);
    for (const v of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "S", "I", "P"]) deck.push(`${col}${v}0`, `${col}${v}1`);
  }
  for (let k = 0; k < 4; k++) deck.push(`NJ${k}`, `NQ${k}`);
  return deck;
}
function createUnoGame(seed, players = 4, target = ARCO_GOALS[0]) {
  const n = players >= 2 && players <= ARCO_MAX_PLAYERS ? players : 4;
  return deal({
    kind: "uno",
    game: "uno",
    numPlayers: n,
    hands: [],
    stock: [],
    discard: [],
    color: "R",
    direction: 1,
    turn: 0,
    phase: "playing",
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
    seed
  });
}
function deal(s) {
  const handNo = s.handNo + 1;
  const n = s.numPlayers;
  const deck = shuffle(newArcoDeck(), mulberry32(s.seed + handNo * 7919 >>> 0));
  const hands = Array.from({ length: n }, (_, p) => deck.slice(p * ARCO_HAND, (p + 1) * ARCO_HAND));
  const stock = deck.slice(n * ARCO_HAND);
  let first = stock.pop();
  while (!isArcoNumber(first)) {
    stock.unshift(first);
    first = stock.pop();
  }
  return {
    ...s,
    hands,
    stock,
    discard: [first],
    color: arcoColorOf(first),
    direction: 1,
    turn: (s.dealer + 1) % n,
    phase: "playing",
    drawn: null,
    called: Array(n).fill(false),
    exposed: null,
    lastPlayer: -1,
    lastEvent: null,
    handNo
  };
}
function check(cond, msg) {
  if (!cond) throw new Error(msg);
}
var arcoTop = (s) => s.discard[s.discard.length - 1];
function arcoNext(s, p, steps = 1) {
  const n = s.numPlayers;
  return ((p + s.direction * steps) % n + n) % n;
}
function matches(s, c) {
  if (isArcoWild(c)) return true;
  if (arcoColorOf(c) === s.color) return true;
  const top = arcoTop(s);
  return !isArcoWild(top) && arcoValueOf(top) === arcoValueOf(c);
}
var hasColor = (s, p) => s.hands[p].some((c) => !isArcoWild(c) && arcoColorOf(c) === s.color);
function arcoPlayError(s, p, c) {
  if (s.phase !== "playing" || s.turn !== p) return "Non \xE8 il tuo turno";
  if (!s.hands[p].includes(c)) return "Non hai questa carta";
  if (s.drawn && c !== s.drawn) return "Puoi giocare solo la carta che hai pescato, oppure passare";
  if (!matches(s, c)) return `Serve una carta ${ARCO_COLOR_NAMES[s.color].toLowerCase()} o dello stesso valore`;
  if (arcoValueOf(c) === "Q" && hasColor(s, p)) {
    return `Il +4 si gioca solo se non hai carte ${ARCO_COLOR_NAMES[s.color].toLowerCase()}`;
  }
  return null;
}
function arcoLegalPlays(s, p) {
  if (s.phase !== "playing" || s.turn !== p) return [];
  return s.hands[p].filter((c) => arcoPlayError(s, p, c) === null);
}
function canCallLast(s, p) {
  if (s.phase !== "playing" || s.called[p]) return false;
  const left = s.hands[p].length;
  if (left === 1) return s.exposed === p;
  return left === 2 && s.turn === p && arcoLegalPlays(s, p).length > 0;
}
var canCatch = (s, p) => s.phase === "playing" && s.exposed !== null && s.exposed !== p;
function clone(s) {
  return {
    ...s,
    hands: s.hands.map((h) => h.slice()),
    stock: s.stock.slice(),
    discard: s.discard.slice(),
    called: s.called.slice()
  };
}
function event(t, e) {
  t.eventNo += 1;
  t.lastEvent = { ...e, no: t.eventNo };
}
function drawInto(t, p, k) {
  const got = [];
  for (let i = 0; i < k; i++) {
    if (t.stock.length === 0) {
      if (t.discard.length <= 1) break;
      const top = t.discard.pop();
      t.stock = shuffle(t.discard, mulberry32(t.seed + t.handNo * 131 + t.eventNo * 977 + i >>> 0));
      t.discard = [top];
    }
    const c = t.stock.pop();
    t.hands[p].push(c);
    got.push(c);
  }
  if (got.length) t.called[p] = false;
  return got;
}
function endHand(t, winner) {
  const left = t.hands.map((h) => h.reduce((a, c) => a + arcoPoints(c), 0));
  const total = left.reduce((a, b) => a + b, 0);
  const points = t.hands.map((_, p) => p === winner ? total : 0);
  const scores = t.scores.map((v, p) => v + points[p]);
  return {
    ...t,
    scores,
    turn: -1,
    drawn: null,
    exposed: null,
    lastHand: { winner, left, points },
    phase: scores[winner] >= t.target ? "gameOver" : "handOver"
  };
}
function play(s, p, card, chosen) {
  const err = arcoPlayError(s, p, card);
  check(!err, err);
  const wild = isArcoWild(card);
  check(!wild || chosen && ARCO_COLORS.includes(chosen), "Scegli un colore");
  const t = clone(s);
  t.hands[p] = t.hands[p].filter((c) => c !== card);
  t.discard.push(card);
  t.color = wild ? chosen : arcoColorOf(card);
  t.drawn = null;
  t.exposed = null;
  t.lastPlayer = p;
  t.lastEvent = null;
  t.eventNo += 1;
  const left = t.hands[p].length;
  if (left === 1 && !t.called[p]) t.exposed = p;
  if (left !== 1) t.called[p] = false;
  const v = arcoValueOf(card);
  if (wild) event(t, { type: "color", player: p, color: t.color });
  let next = arcoNext(t, p);
  if (v === "S") {
    event(t, { type: "skip", player: p, target: next });
    next = arcoNext(t, p, 2);
  } else if (v === "I") {
    t.direction = t.direction === 1 ? -1 : 1;
    event(t, { type: "reverse", player: p });
    next = t.numPlayers === 2 ? p : arcoNext(t, p);
  } else if (v === "P" || v === "Q") {
    const victim = next;
    const count = v === "P" ? 2 : 4;
    drawInto(t, victim, count);
    event(t, { type: "drawPenalty", player: p, target: victim, count, color: wild ? t.color : void 0 });
    next = arcoNext(t, victim);
  }
  if (left === 0) return endHand(t, p);
  t.turn = next;
  return t;
}
function draw(s, p) {
  check(s.phase === "playing" && s.turn === p, "Non \xE8 il tuo turno");
  check(!s.drawn, "Hai gi\xE0 pescato: gioca la carta pescata oppure passa");
  const t = clone(s);
  t.exposed = null;
  const [c] = drawInto(t, p, 1);
  if (c && arcoPlayError(t, p, c) === null) {
    t.drawn = c;
    event(t, { type: "draw", player: p, count: 1 });
    return t;
  }
  event(t, { type: "draw", player: p, count: c ? 1 : 0 });
  t.turn = arcoNext(t, p);
  return t;
}
function pass(s, p) {
  check(s.phase === "playing" && s.turn === p, "Non \xE8 il tuo turno");
  check(!!s.drawn, "Prima devi pescare una carta");
  const t = clone(s);
  t.drawn = null;
  t.exposed = null;
  event(t, { type: "pass", player: p });
  t.turn = arcoNext(t, p);
  return t;
}
function callLast(s, p) {
  check(canCallLast(s, p), s.called[p] ? "Hai gi\xE0 detto \xABUltima!\xBB" : "Puoi dire \xABUltima!\xBB solo quando stai per restare con una carta");
  const t = clone(s);
  t.called[p] = true;
  if (t.exposed === p) t.exposed = null;
  event(t, { type: "call", player: p });
  return t;
}
function catchLast(s, p) {
  check(canCatch(s, p), "Non c'\xE8 nessuno da segnalare");
  const t = clone(s);
  const target = t.exposed;
  t.exposed = null;
  const got = drawInto(t, target, CAUGHT_PENALTY);
  event(t, { type: "caught", player: p, target, count: got.length });
  return t;
}
function unoAct(s, p, a) {
  switch (a.type) {
    case "play":
      return play(s, p, a.card, a.color);
    case "draw":
      return draw(s, p);
    case "pass":
      return pass(s, p);
    case "call":
      return callLast(s, p);
    case "catch":
      return catchLast(s, p);
  }
}
function nextUnoHand(s) {
  if (s.phase !== "handOver") return s;
  return deal({ ...s, dealer: (s.dealer + 1) % s.numPlayers, scores: s.scores.slice() });
}

// src/features/cards/engine/unoAi.ts
var CALL_CHANCE = { easy: 0.6, medium: 0.9, hard: 1 };
var CATCH_CHANCE = { easy: 0.35, medium: 0.7, hard: 1 };
function bestArcoColor(hand, rng, without2) {
  const count = (col) => hand.filter((c) => c !== without2 && arcoColorOf(c) === col).length;
  const max = Math.max(...ARCO_COLORS.map(count));
  const best = ARCO_COLORS.filter((col) => count(col) === max);
  return best[Math.floor(rng() * best.length)];
}
function chooseArcoAction(s, p, level, rng) {
  if (canCatch(s, p) && rng() < CATCH_CHANCE[level]) return { type: "catch" };
  if (canCallLast(s, p) && s.hands[p].length === 2 && rng() < CALL_CHANCE[level]) return { type: "call" };
  const legal = arcoLegalPlays(s, p);
  if (s.drawn) {
    if (!legal.includes(s.drawn) || level === "easy" && rng() < 0.2) return { type: "pass" };
    return playAction(s, p, s.drawn, level, rng);
  }
  if (legal.length === 0) return { type: "draw" };
  if (level === "easy") return playAction(s, p, legal[Math.floor(rng() * legal.length)], level, rng);
  const next = arcoNext(s, p);
  const threat = s.hands[next].length <= (level === "hard" ? 2 : 1);
  const hand = s.hands[p];
  const colorCount = (col) => hand.filter((c) => arcoColorOf(c) === col).length;
  const score = (c) => {
    const v = arcoValueOf(c);
    let sc = 0;
    if (v === "Q") sc = threat ? 60 : -40;
    else if (v === "J") sc = threat ? 0 : -30;
    else if (v === "P") sc = threat ? 45 : 12;
    else if (v === "S" || v === "I") sc = threat ? 35 : 10;
    else sc = arcoPoints(c);
    if (level === "hard" && !isArcoWild(c)) sc += colorCount(arcoColorOf(c)) * 3;
    return sc + rng() * 0.5;
  };
  const best = legal.slice().sort((a, b) => score(b) - score(a))[0];
  return playAction(s, p, best, level, rng);
}
function playAction(s, p, card, level, rng) {
  if (!isArcoWild(card)) return { type: "play", card };
  const color = level === "easy" ? ARCO_COLORS[Math.floor(rng() * 4)] : bestArcoColor(s.hands[p], rng, card);
  return { type: "play", card, color };
}

// src/features/cards/engine/french.ts
var FRENCH_SUITS = ["H", "D", "C", "S"];
var FSUIT_NAMES = { H: "cuori", D: "quadri", C: "fiori", S: "picche", X: "jolly" };
var FRANK_LABELS = ["\u2605", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
var fRank = (c) => parseInt(c, 10);
var fSuit = (c) => c.charAt(c.length - 2);
var isJoker = (c) => fSuit(c) === "X";
function fCardName(c) {
  if (isJoker(c)) return "Jolly";
  const names = ["", "Asso", "Due", "Tre", "Quattro", "Cinque", "Sei", "Sette", "Otto", "Nove", "Dieci", "Jack", "Donna", "Re"];
  return `${names[fRank(c)]} di ${FSUIT_NAMES[fSuit(c)]}`;
}
function newFrenchDeck(rng, copies = 1, jokers = 0) {
  const deck = [];
  for (let k = 0; k < copies; k++) for (const s of FRENCH_SUITS) for (let r = 1; r <= 13; r++) deck.push(`${r}${s}${k}`);
  for (let j = 0; j < jokers; j++) deck.push(`0X${j}`);
  return shuffle(deck, rng);
}

// src/features/cards/engine/blackjack.ts
var BJ_START_CHIPS = 1e3;
var BJ_MIN_BET = 10;
var BJ_MAX_BET = 500;
var BJ_MIN_START = 100;
var BJ_MAX_START = 5e4;
var BJ_MAX_TARGET = 15e4;
var NICE = [10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4];
var niceFloor = (v) => NICE.filter((n) => n <= v).pop() ?? NICE[0];
var roundTo10 = (v) => Math.round(v / 10) * 10;
var bjNormalizeStart = (v) => Math.min(BJ_MAX_START, Math.max(BJ_MIN_START, roundTo10(v || BJ_START_CHIPS)));
function bjNormalizeTarget(target, start) {
  if (!target) return 0;
  return Math.min(BJ_MAX_TARGET, Math.max(roundTo10(target), start + 10));
}
var bjDefaultTarget = (start) => Math.min(BJ_MAX_TARGET, roundTo10(start * 2.5));
function bjTableLimits(start, target) {
  const min = niceFloor(start / 100);
  const base = target > 0 ? Math.max(start / 2, (target - start) / 3) : start / 2;
  const max = Math.max(min * 5, niceFloor(base));
  return { min, max };
}
var BJ_BET_STEP = 10;
var BJ_MAX_HANDS = 4;
function bjRulesFor(level) {
  if (level === "hard") return { decks: 8, hitSoft17: true, hints: false };
  return { decks: 6, hitSoft17: false, hints: level === "easy" };
}
function bjLimits(s) {
  return { start: s.startChips ?? BJ_START_CHIPS, min: s.betMin ?? BJ_MIN_BET, max: s.betMax ?? BJ_MAX_BET };
}
var cardValue = (c) => {
  const r = fRank(c);
  return r === 1 ? 11 : Math.min(r, 10);
};
function handTotal(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (fRank(c) === 1) aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}
var isNatural = (cards) => cards.length === 2 && handTotal(cards).total === 21;
var handIsBlackjack = (h) => !h.fromSplit && isNatural(h.cards);
function createBlackjackGame(seed, level = "medium", options = {}) {
  const rules = bjRulesFor(level);
  const start = bjNormalizeStart(options.startChips ?? BJ_START_CHIPS);
  const target = options.target === void 0 ? bjDefaultTarget(start) : bjNormalizeTarget(options.target, start);
  const limits = bjTableLimits(start, target);
  const base = {
    kind: "blackjack",
    game: "blackjack",
    numPlayers: 1,
    phase: "betting",
    rules,
    chips: start,
    // puntata proposta: circa il 5% delle fiches
    bet: Math.min(limits.max, Math.max(limits.min, niceFloor(start / 20))),
    shoe: [],
    shoeSize: rules.decks * 52,
    shoeNo: 0,
    reshuffled: false,
    dealer: [],
    holeHidden: false,
    hands: [],
    active: 0,
    insurance: 0,
    lastRound: null,
    cashedOut: false,
    handNo: 0,
    scores: [start],
    target,
    seed,
    startChips: start,
    betMin: limits.min,
    betMax: limits.max
  };
  return newShoe(base);
}
function newShoe(s) {
  const shoeNo = s.shoeNo + 1;
  const shoe = newFrenchDeck(mulberry32(s.seed + shoeNo * 104729 >>> 0), s.rules.decks);
  return { ...s, shoe, shoeSize: shoe.length, shoeNo };
}
var needsReshuffle = (s) => s.shoe.length < s.shoeSize * 0.25;
function check2(cond, msg) {
  if (!cond) throw new Error(msg);
}
function drawFrom(shoe) {
  const c = shoe.shift();
  check2(c, "Il sabot \xE8 finito");
  return c;
}
function canDouble(s) {
  const h = s.hands[s.active];
  return s.phase === "playing" && !!h && h.cards.length === 2 && !h.splitAces && s.chips >= h.bet;
}
function canSplit(s) {
  const h = s.hands[s.active];
  return s.phase === "playing" && !!h && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]) && !h.splitAces && s.hands.length < BJ_MAX_HANDS && s.chips >= h.bet;
}
function canSurrender(s) {
  const h = s.hands[s.active];
  return s.phase === "playing" && s.hands.length === 1 && !!h && h.cards.length === 2 && !h.fromSplit;
}
function canInsure(s) {
  return s.phase === "insurance" && s.chips >= s.hands[0].bet / 2;
}
function blackjackAct(s, action) {
  switch (action.type) {
    case "deal":
      return deal2(s, action.bet);
    case "insurance": {
      check2(s.phase === "insurance", "Non \xE8 il momento dell'assicurazione");
      if (!action.take) return afterInsurance(s);
      check2(canInsure(s), "Non hai abbastanza fiches per l'assicurazione");
      const amount = s.hands[0].bet / 2;
      return afterInsurance({ ...s, chips: s.chips - amount, insurance: amount });
    }
    case "cashOut":
      check2(s.phase === "betting", "Finisci prima la mano in corso");
      return { ...s, phase: "gameOver", cashedOut: true, scores: [s.chips] };
    default:
      return play2(s, action.type);
  }
}
function deal2(s, bet) {
  check2(s.phase === "betting", "La mano \xE8 gi\xE0 in corso");
  check2(Number.isInteger(bet) && bet % BJ_BET_STEP === 0, `La puntata va a multipli di ${BJ_BET_STEP}`);
  const { min, max } = bjLimits(s);
  check2(bet >= min, `Puntata minima ${min}`);
  check2(bet <= max, `Puntata massima ${max}`);
  check2(bet <= s.chips, "Non hai abbastanza fiches");
  let st = s;
  const reshuffled = needsReshuffle(st);
  if (reshuffled) st = newShoe(st);
  const shoe = st.shoe.slice();
  const p1 = drawFrom(shoe);
  const d1 = drawFrom(shoe);
  const p2 = drawFrom(shoe);
  const d2 = drawFrom(shoe);
  const hand = {
    cards: [p1, p2],
    bet,
    doubled: false,
    fromSplit: false,
    splitAces: false,
    surrendered: false,
    done: false,
    result: null,
    payout: 0
  };
  st = {
    ...st,
    shoe,
    reshuffled,
    chips: st.chips - bet,
    bet,
    dealer: [d1, d2],
    holeHidden: true,
    hands: [hand],
    active: 0,
    insurance: 0,
    lastRound: null,
    handNo: st.handNo + 1
  };
  if (fRank(d1) === 1 && st.chips >= bet / 2) return { ...st, phase: "insurance" };
  return afterInsurance(st);
}
function afterInsurance(s) {
  const upValue = cardValue(s.dealer[0]);
  const dealerBJ = isNatural(s.dealer);
  if ((upValue === 11 || upValue === 10) && dealerBJ) return settle({ ...s, holeHidden: false });
  if (handIsBlackjack(s.hands[0])) return settle({ ...s, holeHidden: false });
  return { ...s, phase: "playing", active: 0 };
}
function play2(s, type) {
  check2(s.phase === "playing", "Non \xE8 il momento di giocare");
  const shoe = s.shoe.slice();
  const hands = s.hands.map((h2) => ({ ...h2, cards: h2.cards.slice() }));
  const h = hands[s.active];
  let chips = s.chips;
  switch (type) {
    case "hit": {
      check2(!h.splitAces, "Con gli assi divisi si riceve una carta sola");
      h.cards.push(drawFrom(shoe));
      if (handTotal(h.cards).total >= 21) h.done = true;
      break;
    }
    case "stand":
      h.done = true;
      break;
    case "double": {
      check2(canDouble(s), "Puoi raddoppiare solo sulle prime due carte, con fiches sufficienti");
      chips -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(drawFrom(shoe));
      h.done = true;
      break;
    }
    case "split": {
      check2(canSplit(s), "Puoi dividere solo due carte dello stesso valore (fino a 4 mani)");
      chips -= h.bet;
      const aces = fRank(h.cards[0]) === 1;
      const make = (c) => ({
        ...h,
        cards: [c],
        doubled: false,
        fromSplit: true,
        splitAces: aces,
        surrendered: false,
        done: false
      });
      const first = make(h.cards[0]);
      const second = make(h.cards[1]);
      first.cards.push(drawFrom(shoe));
      if (aces || handTotal(first.cards).total === 21) first.done = true;
      hands.splice(s.active, 1, first, second);
      break;
    }
    case "surrender":
      check2(canSurrender(s), "La resa \xE8 possibile solo sulle prime due carte, prima di qualsiasi altra mossa");
      h.surrendered = true;
      h.done = true;
      break;
  }
  return advance({ ...s, shoe, hands, chips });
}
function advance(s) {
  if (!s.hands[s.active].done) return s;
  const shoe = s.shoe.slice();
  const hands = s.hands.map((h) => ({ ...h, cards: h.cards.slice() }));
  for (let i = s.active + 1; i < hands.length; i++) {
    const h = hands[i];
    if (h.done) continue;
    if (h.cards.length === 1) {
      h.cards.push(drawFrom(shoe));
      if (h.splitAces || handTotal(h.cards).total === 21) {
        h.done = true;
        continue;
      }
    }
    return { ...s, shoe, hands, active: i };
  }
  const st = { ...s, shoe, hands, holeHidden: false };
  const live = hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21);
  return live ? { ...st, phase: "dealer" } : settle(st);
}
function dealerShouldHit(cards, rules) {
  const { total, soft } = handTotal(cards);
  return total < 17 || total === 17 && soft && rules.hitSoft17;
}
function dealerStep(s) {
  if (s.phase !== "dealer") return s;
  if (!dealerShouldHit(s.dealer, s.rules)) return settle(s);
  const shoe = s.shoe.slice();
  const dealer = [...s.dealer, drawFrom(shoe)];
  return { ...s, shoe, dealer };
}
function settle(s) {
  const dealerTotal = handTotal(s.dealer).total;
  const dealerBJ = isNatural(s.dealer);
  const dealerBust = dealerTotal > 21;
  let returned = 0;
  let staked = 0;
  const hands = s.hands.map((h) => {
    staked += h.bet;
    const total = handTotal(h.cards).total;
    let result;
    let payout = 0;
    if (h.surrendered) {
      result = "surrender";
      payout = h.bet / 2;
    } else if (total > 21) {
      result = "bust";
    } else if (handIsBlackjack(h)) {
      result = dealerBJ ? "push" : "blackjack";
      payout = dealerBJ ? h.bet : h.bet * 2.5;
    } else if (dealerBJ) {
      result = "lose";
    } else if (dealerBust || total > dealerTotal) {
      result = "win";
      payout = h.bet * 2;
    } else if (total === dealerTotal) {
      result = "push";
      payout = h.bet;
    } else {
      result = "lose";
    }
    returned += payout;
    return { ...h, result, payout, done: true };
  });
  let insurancePayout = null;
  if (s.insurance > 0) {
    insurancePayout = dealerBJ ? s.insurance * 3 : 0;
    returned += insurancePayout;
    staked += s.insurance;
  }
  const chips = s.chips + returned;
  const { min, max } = bjLimits(s);
  const over = chips < min || s.target > 0 && chips >= s.target;
  const bet = Math.max(min, Math.min(s.bet, max, Math.floor(chips / BJ_BET_STEP) * BJ_BET_STEP));
  return {
    ...s,
    hands,
    chips,
    bet,
    holeHidden: false,
    phase: over ? "gameOver" : "betting",
    scores: [chips],
    lastRound: { net: returned - staked, dealerTotal, dealerBlackjack: dealerBJ, dealerBust, insurancePayout }
  };
}
function basicStrategy(s) {
  if (s.phase !== "playing") return null;
  const h = s.hands[s.active];
  const up = cardValue(s.dealer[0]);
  const { total, soft } = handTotal(h.cards);
  const h17 = s.rules.hitSoft17;
  const dbl = canDouble(s);
  const orHit = (want) => want && dbl ? "double" : "hit";
  if (canSurrender(s) && !(cardValue(h.cards[0]) === 8 && cardValue(h.cards[1]) === 8)) {
    if (!soft && total === 16 && up >= 9) return "surrender";
    if (!soft && total === 15 && (up === 10 || h17 && up === 11)) return "surrender";
    if (h17 && !soft && total === 17 && up === 11) return "surrender";
  }
  if (canSplit(s)) {
    const v = cardValue(h.cards[0]);
    const split = v === 11 || v === 8 || v === 9 && up !== 7 && up !== 10 && up !== 11 || v === 7 && up <= 7 || v === 6 && up <= 6 || v === 4 && (up === 5 || up === 6) || (v === 2 || v === 3) && up <= 7;
    if (split) return "split";
  }
  if (soft && h.cards.length >= 2) {
    if (total >= 20) return "stand";
    if (total === 19) return h17 && up === 6 && dbl ? "double" : "stand";
    if (total === 18) {
      if (up >= 9) return "hit";
      if (up <= 6 && (up >= 3 || h17) && dbl) return "double";
      return "stand";
    }
    if (total === 17) return orHit(up >= 3 && up <= 6);
    if (total === 15 || total === 16) return orHit(up >= 4 && up <= 6);
    if (total >= 13) return orHit(up === 5 || up === 6);
    return "hit";
  }
  if (total >= 17) return "stand";
  if (total >= 13) return up <= 6 ? "stand" : "hit";
  if (total === 12) return up >= 4 && up <= 6 ? "stand" : "hit";
  if (total === 11) return orHit(up <= 10 || h17);
  if (total === 10) return orHit(up <= 9);
  if (total === 9) return orHit(up >= 3 && up <= 6);
  return "hit";
}

// src/features/cards/engine/blackjackTable.ts
var BJ_TABLE_GOALS = [2500, 5e3, 1e4];
var BJ_TABLE_MAX_ROUNDS = 30;
function check3(cond, msg) {
  if (!cond) throw new Error(msg);
}
var newHand = (cards, bet) => ({
  cards,
  bet,
  doubled: false,
  fromSplit: false,
  splitAces: false,
  surrendered: false,
  done: false,
  result: null,
  payout: 0
});
var handIsBlackjack2 = (h) => !h.fromSplit && isNatural(h.cards);
function createBlackjackTable(seed, players, level = "medium", goal) {
  const n = Math.max(2, Math.min(4, players));
  const start = BJ_START_CHIPS;
  const target = goal && BJ_TABLE_GOALS.includes(goal) ? goal : BJ_TABLE_GOALS[0];
  const { min, max } = bjTableLimits(start, target);
  const rules = { ...bjRulesFor(level), hints: false };
  const s = {
    kind: "bjtable",
    game: "blackjack",
    numPlayers: n,
    phase: "betting",
    rules,
    shoe: [],
    shoeSize: rules.decks * 52,
    shoeNo: 0,
    reshuffled: false,
    dealer: [],
    holeHidden: false,
    seats: Array.from({ length: n }, () => ({ chips: start, bet: 50, betPlaced: false, hands: [], active: 0, out: false, lastNet: null })),
    turn: 0,
    handNo: 0,
    scores: new Array(n).fill(start),
    target,
    startChips: start,
    betMin: min,
    betMax: max,
    seed,
    lastRound: null
  };
  return newShoe2(s);
}
function newShoe2(s) {
  const shoeNo = s.shoeNo + 1;
  const shoe = newFrenchDeck(mulberry32(s.seed + shoeNo * 104729 >>> 0), s.rules.decks);
  return { ...s, shoe, shoeSize: shoe.length, shoeNo };
}
var cloneSeats = (seats) => seats.map((x) => ({ ...x, hands: x.hands.map((h) => ({ ...h, cards: h.cards.slice() })) }));
function draw2(shoe) {
  const c = shoe.shift();
  check3(c, "Il sabot \xE8 finito");
  return c;
}
var seatMaxBet = (s, seat) => Math.min(s.betMax, Math.floor(s.seats[seat].chips / BJ_BET_STEP) * BJ_BET_STEP);
var waitingBets = (s) => s.phase === "betting" ? s.seats.map((x, i) => !x.out && !x.betPlaced ? i : -1).filter((i) => i >= 0) : [];
function blackjackTableAct(s, seat, a) {
  if (a.type === "deal") return placeBet(s, seat, a.bet);
  return play3(s, seat, a.type);
}
function placeBet(s, seat, bet) {
  check3(s.phase === "betting", "Il giro \xE8 gi\xE0 iniziato");
  const me = s.seats[seat];
  check3(me && !me.out, "Sei senza fiches");
  check3(!me.betPlaced, "Hai gi\xE0 puntato");
  check3(Number.isInteger(bet) && bet % BJ_BET_STEP === 0, `La puntata va a multipli di ${BJ_BET_STEP}`);
  check3(bet >= s.betMin, `Puntata minima ${s.betMin}`);
  check3(bet <= s.betMax, `Puntata massima ${s.betMax}`);
  check3(bet <= me.chips, "Non hai abbastanza fiches");
  const seats = cloneSeats(s.seats);
  seats[seat] = { ...seats[seat], chips: me.chips - bet, bet, betPlaced: true };
  const next = { ...s, seats };
  return waitingBets(next).length ? next : deal3(next);
}
function deal3(s0) {
  let s = s0;
  const reshuffled = s.shoe.length < s.shoeSize * 0.25;
  if (reshuffled) s = newShoe2(s);
  const shoe = s.shoe.slice();
  const seats = cloneSeats(s.seats);
  const playing = seats.map((x, i) => x.betPlaced ? i : -1).filter((i) => i >= 0);
  const first = {};
  for (const i of playing) first[i] = draw2(shoe);
  const d1 = draw2(shoe);
  for (const i of playing) seats[i] = { ...seats[i], hands: [newHand([first[i], draw2(shoe)], seats[i].bet)], active: 0, lastNet: null };
  const d2 = draw2(shoe);
  for (const x of seats) if (!x.betPlaced) x.hands = [];
  let st = {
    ...s,
    shoe,
    seats,
    reshuffled,
    dealer: [d1, d2],
    holeHidden: true,
    handNo: s.handNo + 1,
    lastRound: null,
    phase: "playing",
    turn: -1
  };
  const up = cardValue(d1);
  if ((up === 11 || up === 10) && isNatural([d1, d2])) return settle2({ ...st, holeHidden: false });
  for (const x of st.seats) if (x.hands[0] && handIsBlackjack2(x.hands[0])) x.hands[0].done = true;
  st = nextTurn(st, -1);
  return st;
}
function nextTurn(s, from) {
  const shoe = s.shoe.slice();
  const seats = cloneSeats(s.seats);
  for (let i = from + 1; i < seats.length; i++) {
    const x = seats[i];
    if (!x.betPlaced || x.hands.length === 0) continue;
    const idx = x.hands.findIndex((h2) => !h2.done);
    if (idx < 0) continue;
    const h = x.hands[idx];
    if (h.cards.length === 1) {
      h.cards.push(draw2(shoe));
      if (h.splitAces || handTotal(h.cards).total === 21) {
        h.done = true;
        return nextTurn({ ...s, shoe, seats }, i - 1);
      }
    }
    seats[i] = { ...x, active: idx };
    return { ...s, shoe, seats, turn: i, phase: "playing" };
  }
  const st = { ...s, shoe, seats, turn: -1, holeHidden: false };
  const live = seats.some((x) => x.betPlaced && x.hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21 && !handIsBlackjack2(h)));
  return live ? { ...st, phase: "dealer" } : settle2(st);
}
function canSeatDouble(s, seat) {
  const x = s.seats[seat];
  const h = x?.hands[x.active];
  return s.phase === "playing" && s.turn === seat && !!h && h.cards.length === 2 && !h.splitAces && x.chips >= h.bet;
}
function canSeatSplit(s, seat) {
  const x = s.seats[seat];
  const h = x?.hands[x.active];
  return s.phase === "playing" && s.turn === seat && !!h && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]) && !h.splitAces && x.hands.length < BJ_MAX_HANDS && x.chips >= h.bet;
}
function canSeatSurrender(s, seat) {
  const x = s.seats[seat];
  const h = x?.hands[x.active];
  return s.phase === "playing" && s.turn === seat && x.hands.length === 1 && !!h && h.cards.length === 2 && !h.fromSplit;
}
function play3(s, seat, type) {
  check3(s.phase === "playing" && s.turn === seat, "Non \xE8 il tuo turno");
  const shoe = s.shoe.slice();
  const seats = cloneSeats(s.seats);
  const x = seats[seat];
  const h = x.hands[x.active];
  switch (type) {
    case "hit":
      check3(!h.splitAces, "Con gli assi divisi si riceve una carta sola");
      h.cards.push(draw2(shoe));
      if (handTotal(h.cards).total >= 21) h.done = true;
      break;
    case "stand":
      h.done = true;
      break;
    case "double":
      check3(canSeatDouble(s, seat), "Puoi raddoppiare solo sulle prime due carte, con fiches sufficienti");
      x.chips -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(draw2(shoe));
      h.done = true;
      break;
    case "split": {
      check3(canSeatSplit(s, seat), "Puoi dividere solo due carte dello stesso valore (fino a 4 mani)");
      x.chips -= h.bet;
      const aces = fRank(h.cards[0]) === 1;
      const make = (c) => ({ ...h, cards: [c], doubled: false, fromSplit: true, splitAces: aces, surrendered: false, done: false });
      const a = make(h.cards[0]);
      const b = make(h.cards[1]);
      a.cards.push(draw2(shoe));
      if (aces || handTotal(a.cards).total === 21) a.done = true;
      x.hands.splice(x.active, 1, a, b);
      break;
    }
    case "surrender":
      check3(canSeatSurrender(s, seat), "La resa \xE8 possibile solo sulle prime due carte, prima di qualsiasi altra mossa");
      h.surrendered = true;
      h.done = true;
      break;
  }
  return nextTurn({ ...s, shoe, seats }, seat - 1);
}
function tableDealerStep(s) {
  if (s.phase !== "dealer") return s;
  if (!dealerShouldHit(s.dealer, s.rules)) return settle2(s);
  const shoe = s.shoe.slice();
  return { ...s, shoe, dealer: [...s.dealer, draw2(shoe)] };
}
function settle2(s) {
  const dealerTotal = handTotal(s.dealer).total;
  const dealerBJ = isNatural(s.dealer);
  const dealerBust = dealerTotal > 21;
  const seats = s.seats.map((x) => {
    if (!x.betPlaced) return { ...x, lastNet: null };
    let returned = 0;
    let staked = 0;
    const hands = x.hands.map((h) => {
      staked += h.bet;
      const total = handTotal(h.cards).total;
      let result;
      let payout = 0;
      if (h.surrendered) {
        result = "surrender";
        payout = h.bet / 2;
      } else if (total > 21) {
        result = "bust";
      } else if (handIsBlackjack2(h)) {
        result = dealerBJ ? "push" : "blackjack";
        payout = dealerBJ ? h.bet : h.bet * 2.5;
      } else if (dealerBJ) {
        result = "lose";
      } else if (dealerBust || total > dealerTotal) {
        result = "win";
        payout = h.bet * 2;
      } else if (total === dealerTotal) {
        result = "push";
        payout = h.bet;
      } else {
        result = "lose";
      }
      returned += payout;
      return { ...h, cards: h.cards.slice(), result, payout, done: true };
    });
    const chips = x.chips + returned;
    const bet = Math.max(s.betMin, Math.min(x.bet, s.betMax, Math.floor(chips / BJ_BET_STEP) * BJ_BET_STEP));
    return { ...x, hands, chips, bet, betPlaced: false, out: chips < s.betMin, lastNet: returned - staked };
  });
  const scores = seats.map((x) => x.chips);
  const over = seats.every((x) => x.out) || s.target > 0 && scores.some((c) => c >= s.target) || s.handNo >= BJ_TABLE_MAX_ROUNDS;
  return {
    ...s,
    seats,
    scores,
    turn: -1,
    holeHidden: false,
    phase: over ? "gameOver" : "betting",
    lastRound: { dealerTotal, dealerBlackjack: dealerBJ, dealerBust }
  };
}
function blackjackTableAuto(s) {
  if (s.phase === "dealer") return tableDealerStep(s);
  if (s.phase === "betting") {
    const seat = waitingBets(s)[0];
    if (seat === void 0) return s;
    const bet = Math.max(s.betMin, Math.min(s.betMin * 5, seatMaxBet(s, seat)));
    return placeBet(s, seat, bet);
  }
  if (s.phase === "playing" && s.turn >= 0) {
    const x = s.seats[s.turn];
    const view = { phase: "playing", hands: x.hands, active: x.active, dealer: s.dealer, rules: s.rules, chips: x.chips };
    const advice = basicStrategy(view) ?? "stand";
    return play3(s, s.turn, advice);
  }
  return s;
}
function blackjackTableNeedsAuto(s, isBot) {
  if (s.phase === "dealer") return true;
  if (s.phase === "betting") {
    const w = waitingBets(s);
    return w.length > 0 && isBot(w[0]);
  }
  return s.phase === "playing" && s.turn >= 0 && isBot(s.turn);
}

// src/features/cards/engine/burraco.ts
var BURRACO_HAND = 11;
var BURRACO_GOALS = [2005, 1505, 1005];
var BURRACO_BONUS = { clean: 200, dirty: 100 };
var CLOSING_BONUS = 100;
var POZZETTO_PENALTY = 100;
var STOCK_END = 2;
var burracoTeam = (p) => p % 2;
var isWild = (c) => isJoker(c) || fRank(c) === 2;
function burracoValue(c) {
  if (isJoker(c)) return 30;
  const r = fRank(c);
  if (r === 2) return 20;
  if (r === 1) return 15;
  return r >= 8 ? 10 : 5;
}
var cardsValue = (cards) => cards.reduce((a, c) => a + burracoValue(c), 0);
var SUIT_ORDER = ["H", "D", "C", "S"];
function asSet(cards) {
  const wilds = cards.filter(isWild);
  const nat = cards.filter((c) => !isWild(c));
  if (wilds.length > 1 || nat.length < 2) return null;
  const r = fRank(nat[0]);
  if (!nat.every((c) => fRank(c) === r)) return null;
  const sorted = nat.slice().sort((a, b) => SUIT_ORDER.indexOf(fSuit(a)) - SUIT_ORDER.indexOf(fSuit(b)) || a.localeCompare(b));
  return { kind: "set", cards: [...sorted, ...wilds], wild: wilds[0] ?? null };
}
function placeRun(nat, wild) {
  const aces = nat.filter((c) => fRank(c) === 1);
  if (aces.length > 2) return null;
  for (let mask = 0; mask < 1 << aces.length; mask++) {
    const pos = nat.map((c) => {
      if (fRank(c) !== 1) return fRank(c);
      return mask & 1 << aces.indexOf(c) ? 14 : 1;
    });
    if (new Set(pos).size !== pos.length) continue;
    const min = Math.min(...pos);
    const max = Math.max(...pos);
    const gaps = max - min + 1 - nat.length;
    if (gaps > (wild ? 1 : 0)) continue;
    const byPos = new Map(nat.map((c, i) => [pos[i], c]));
    let lo = min;
    let hi = max;
    if (wild && gaps === 0) {
      if (hi < 14) hi++;
      else if (lo > 1) lo--;
      else continue;
    }
    const out = [];
    for (let p = lo; p <= hi; p++) out.push(byPos.get(p) ?? wild);
    return out;
  }
  return null;
}
function asRun(cards) {
  if (cards.length > 14) return null;
  const jokers = cards.filter(isJoker);
  if (jokers.length > 1) return null;
  const choices = jokers.length ? [jokers[0]] : [null, ...cards.filter((c) => fRank(c) === 2)];
  for (const wild of choices) {
    const nat = cards.filter((c) => c !== wild);
    if (nat.length < 2 || nat.some(isJoker)) continue;
    const suit = fSuit(nat[0]);
    if (!nat.every((c) => fSuit(c) === suit)) continue;
    const ordered = placeRun(nat, wild);
    if (ordered) return { kind: "run", cards: ordered, wild };
  }
  return null;
}
function analyzeBurracoMeld(cards, kind) {
  if (cards.length < 3 || new Set(cards).size !== cards.length) return null;
  if (kind !== "run") {
    const set = asSet(cards);
    if (set) return set;
  }
  return kind === "set" ? null : asRun(cards);
}
var isBurraco = (m) => m.cards.length >= 7;
function isCleanMeld(m) {
  return analyzeBurracoMeld(m.cards, m.kind)?.wild === null;
}
var teamHasBurraco = (s, team) => s.melds.some((m) => m.team === team && isBurraco(m));
function createBurracoGame(seed, players = 2, target = BURRACO_GOALS[0]) {
  const n = players === 4 ? 4 : 2;
  return deal4({
    kind: "burraco",
    game: "burraco",
    numPlayers: n,
    hands: [],
    stock: [],
    discard: [],
    pozzetti: [[], []],
    pozzettoBy: [-1, -1],
    melds: [],
    nextMeldId: 1,
    turn: 0,
    phase: "draw",
    lastAction: null,
    lastTake: null,
    dealer: Math.floor(mulberry32(seed)() * n),
    handNo: 0,
    scores: [0, 0],
    target: BURRACO_GOALS.includes(target) ? target : BURRACO_GOALS[0],
    lastHand: null,
    seed
  });
}
function deal4(s) {
  const handNo = s.handNo + 1;
  const deck = newFrenchDeck(mulberry32(s.seed + handNo * 7919 >>> 0), 2, 4);
  const n = s.numPlayers;
  const hands = Array.from({ length: n }, (_, p) => deck.slice(p * BURRACO_HAND, (p + 1) * BURRACO_HAND));
  let k = n * BURRACO_HAND;
  const pozzetti = [deck.slice(k, k + BURRACO_HAND), deck.slice(k + BURRACO_HAND, k + 2 * BURRACO_HAND)];
  k += 2 * BURRACO_HAND;
  return {
    ...s,
    hands,
    pozzetti,
    pozzettoBy: [-1, -1],
    discard: [deck[k]],
    stock: deck.slice(k + 1),
    melds: [],
    turn: (s.dealer + 1) % n,
    phase: "draw",
    lastAction: null,
    lastTake: null,
    handNo
  };
}
function check4(cond, msg) {
  if (!cond) throw new Error(msg);
}
var without = (hand, cards) => hand.filter((c) => !cards.includes(c));
var setHand = (s, p, hand) => s.hands.map((h, i) => i === p ? hand : h);
var articled = (c) => {
  if (isJoker(c)) return "un jolly";
  const r = fRank(c);
  const art = r === 1 || r === 8 ? "l'" : r === 11 ? "il " : r === 12 ? "la " : "il ";
  return `${art}${fCardName(c).toLowerCase()}`;
};
function takePozzetto(s, p) {
  const t = burracoTeam(p);
  return {
    ...s,
    hands: setHand(s, p, s.pozzetti[t]),
    pozzetti: s.pozzetti.map((x, i) => i === t ? [] : x),
    pozzettoBy: s.pozzettoBy.map((x, i) => i === t ? p : x)
  };
}
function settle3(s, p) {
  const t = burracoTeam(p);
  const left = s.hands[p].length;
  if (left === 0) {
    check4(s.pozzettoBy[t] < 0, "Devi tenere una carta: si chiude scartando l'ultima");
    const next = takePozzetto(s, p);
    return { ...next, lastAction: { player: p, text: "prende il pozzetto al volo" } };
  }
  if (left === 1 && s.pozzettoBy[t] >= 0) {
    check4(teamHasBurraco(s, t), "Per chiudere serve almeno un burraco: tieni almeno due carte");
  }
  return s;
}
function burracoDraw(s, p, from) {
  check4(s.turn === p && s.phase === "draw", "Non puoi pescare adesso");
  if (from === "discard") {
    check4(s.discard.length > 0, "Non ci sono scarti");
    const n = s.discard.length;
    return {
      ...s,
      hands: setHand(s, p, [...s.hands[p], ...s.discard]),
      discard: [],
      phase: "play",
      lastTake: { player: p, cards: s.discard },
      lastAction: { player: p, text: n === 1 ? "prende lo scarto" : `prende gli scarti (${n} carte)` }
    };
  }
  check4(s.stock.length > 0, "Il mazzo \xE8 finito");
  return {
    ...s,
    hands: setHand(s, p, [...s.hands[p], s.stock[0]]),
    stock: s.stock.slice(1),
    phase: "play",
    lastTake: null,
    lastAction: { player: p, text: "pesca dal mazzo" }
  };
}
function burracoMeld(s, p, cards) {
  check4(s.turn === p && s.phase === "play", "Prima devi pescare");
  check4(cards.length > 0 && cards.every((c) => s.hands[p].includes(c)), "Carte non valide");
  const info = analyzeBurracoMeld(cards);
  check4(info, "Le carte non formano una combinazione valida (scala dello stesso seme o carte dello stesso valore, una sola matta)");
  const next = {
    ...s,
    hands: setHand(s, p, without(s.hands[p], cards)),
    melds: [...s.melds, { id: s.nextMeldId, team: burracoTeam(p), kind: info.kind, cards: info.cards }],
    nextMeldId: s.nextMeldId + 1,
    lastAction: { player: p, text: info.kind === "run" ? "cala una scala" : "cala un tris" }
  };
  return settle3(next, p);
}
function burracoAttach(s, p, cards, meldId) {
  check4(s.turn === p && s.phase === "play", "Prima devi pescare");
  check4(cards.length > 0 && cards.every((c) => s.hands[p].includes(c)), "Carte non valide");
  const meld = s.melds.find((m) => m.id === meldId);
  check4(meld, "Combinazione inesistente");
  check4(meld.team === burracoTeam(p), "Puoi attaccare solo alle combinazioni della tua squadra");
  const info = analyzeBurracoMeld([...meld.cards, ...cards], meld.kind);
  check4(info, cards.length === 1 ? "Questa carta non si attacca qui" : "Queste carte non si attaccano qui");
  const before = isBurraco(meld);
  const next = {
    ...s,
    hands: setHand(s, p, without(s.hands[p], cards)),
    melds: s.melds.map((m) => m.id === meldId ? { ...m, cards: info.cards } : m),
    lastAction: {
      player: p,
      text: !before && info.cards.length >= 7 ? `fa un burraco ${info.wild ? "sporco" : "pulito"}!` : cards.length === 1 ? `attacca ${articled(cards[0])}` : `attacca ${cards.length} carte`
    }
  };
  return settle3(next, p);
}
function burracoDiscard(s, p, card) {
  check4(s.turn === p && s.phase === "play", "Prima devi pescare");
  check4(s.hands[p].includes(card), "Carta non valida");
  const t = burracoTeam(p);
  const hand = s.hands[p].filter((c) => c !== card);
  let next = {
    ...s,
    hands: setHand(s, p, hand),
    discard: [...s.discard, card],
    turn: (p + 1) % s.numPlayers,
    phase: "draw",
    lastTake: null,
    lastAction: { player: p, text: `scarta ${articled(card)}` }
  };
  if (hand.length === 0) {
    if (s.pozzettoBy[t] >= 0) {
      check4(teamHasBurraco(s, t), "Per chiudere serve almeno un burraco");
      return endHand2({ ...next, lastAction: { player: p, text: "chiude!" } }, t);
    }
    next = { ...takePozzetto(next, p), lastAction: { player: p, text: `scarta ${articled(card)} e prende il pozzetto` } };
  }
  return next.stock.length <= STOCK_END ? endHand2(next, -1) : next;
}
function endHand2(s, closer) {
  const teams = [0, 1];
  const melds = (t) => s.melds.filter((m) => m.team === t);
  const melded = teams.map((t) => melds(t).reduce((a, m) => a + cardsValue(m.cards), 0));
  const burraco = teams.map((t) => {
    const b = melds(t).filter(isBurraco);
    const clean = b.filter(isCleanMeld).length;
    return { clean, dirty: b.length - clean };
  });
  const bonus = burraco.map((b) => b.clean * BURRACO_BONUS.clean + b.dirty * BURRACO_BONUS.dirty);
  const inHand = teams.map((t) => s.hands.reduce((a, h, p) => burracoTeam(p) === t ? a + cardsValue(h) : a, 0));
  const pozzetto = teams.map((t) => s.pozzettoBy[t] < 0 ? -POZZETTO_PENALTY : 0);
  const closing = teams.map((t) => t === closer ? CLOSING_BONUS : 0);
  const points = teams.map((t) => melded[t] + bonus[t] - inHand[t] + pozzetto[t] + closing[t]);
  const scores = s.scores.map((v, t) => v + points[t]);
  const over = Math.max(...scores) >= s.target && scores[0] !== scores[1];
  return {
    ...s,
    scores,
    lastHand: { closer, melded, burraco, bonus, inHand, pozzetto, closing, points },
    phase: over ? "gameOver" : "handOver"
  };
}
function nextBurracoHand(s) {
  if (s.phase !== "handOver") return s;
  return deal4({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

// src/features/cards/engine/burracoAi.ts
var attempt = (f) => {
  try {
    return f();
  } catch {
    return null;
  }
};
function naturalMelds(hand) {
  const out = [];
  const nat = hand.filter((c) => !isWild(c));
  const byRank = /* @__PURE__ */ new Map();
  for (const c of nat) byRank.set(fRank(c), [...byRank.get(fRank(c)) ?? [], c]);
  for (const cs of byRank.values()) if (cs.length >= 3) out.push(cs);
  for (const suit of FRENCH_SUITS) {
    const byPos = /* @__PURE__ */ new Map();
    for (const c of hand) {
      if (isJoker(c) || fSuit(c) !== suit) continue;
      const r = fRank(c);
      byPos.set(r, [...byPos.get(r) ?? [], c]);
      if (r === 1) byPos.set(14, [...byPos.get(14) ?? [], c]);
    }
    const used = /* @__PURE__ */ new Set();
    let seg = [];
    const close = () => {
      if (seg.length >= 3) {
        out.push(seg);
        seg.forEach((c) => used.add(c));
      }
      seg = [];
    };
    for (let p = 1; p <= 15; p++) {
      const c = p <= 14 ? (byPos.get(p) ?? []).find((x) => !used.has(x) && !seg.includes(x)) : void 0;
      if (c) seg.push(c);
      else close();
    }
  }
  return out;
}
function wildMelds(hand) {
  const wilds = hand.filter(isWild);
  if (!wilds.length) return [];
  const wild = wilds.find(isJoker) ?? wilds[0];
  const nat = hand.filter((c) => !isWild(c));
  const out = [];
  for (let i = 0; i < nat.length; i++) {
    for (let j = i + 1; j < nat.length; j++) {
      const g = [nat[i], nat[j], wild];
      if (analyzeBurracoMeld(g)) out.push(g);
    }
  }
  return out.sort((a, b) => burracoValue(b[0]) + burracoValue(b[1]) - burracoValue(a[0]) - burracoValue(a[1]));
}
function attachOne(s, p, which) {
  const t = burracoTeam(p);
  const melds = s.melds.filter((m) => m.team === t).sort((a, b) => b.cards.length - a.cards.length);
  for (const c of s.hands[p]) {
    for (const m of melds) {
      const clean = analyzeBurracoMeld(m.cards, m.kind)?.wild === null;
      if (!which(c, m.cards.length, clean)) continue;
      if (!analyzeBurracoMeld([...m.cards, c], m.kind)) continue;
      const r = attempt(() => burracoAttach(s, p, [c], m.id));
      if (r) return r;
    }
  }
  return null;
}
function meldAll(s, p, level) {
  let st = s;
  let melded = 0;
  let attached = 0;
  for (let guard = 0; guard < 80 && st.phase === "play" && st.turn === p; guard++) {
    const nat = naturalMelds(st.hands[p]).sort((a, b) => b.length - a.length);
    const laid = nat.map((g) => attempt(() => burracoMeld(st, p, g))).find(Boolean);
    if (laid) {
      st = laid;
      melded++;
      continue;
    }
    const nAtt = attachOne(st, p, (c) => !isWild(c));
    if (nAtt) {
      st = nAtt;
      attached++;
      continue;
    }
    const w = playWild(st, p, level);
    if (w) {
      st = w.state;
      if (w.kind === "meld") melded++;
      else attached++;
      continue;
    }
    break;
  }
  return { state: st, melded, attached };
}
function shouldTakePile(s, p, level) {
  if (!s.discard.length) return false;
  const top = s.discard[s.discard.length - 1];
  if (isWild(top) && s.discard.length <= 6) return true;
  if (level === "easy" && s.discard.length > 3) return false;
  const taken = attempt(() => burracoDraw(s, p, "discard"));
  if (!taken) return false;
  const tried = meldAll(taken, p, level);
  if (tried.melded + tried.attached > 0) return true;
  if (level === "easy") return false;
  return s.discard.length >= (level === "hard" ? 4 : 6);
}
function burracoAiDraw(s, p, level) {
  return burracoDraw(s, p, shouldTakePile(s, p, level) ? "discard" : "stock");
}
function burracoAiPlay(s, p, level, rng) {
  const t = burracoTeam(p);
  const burracoBefore = s.melds.filter((m) => m.team === t && isBurraco(m)).length;
  const pozzettoBefore = s.pozzettoBy[t];
  const { state: st, melded, attached } = meldAll(s, p, level);
  const card = chooseDiscard(st, p, level, rng);
  const order = [card, ...sortForDiscard(st, p)];
  let after = null;
  for (const c of order) {
    after = attempt(() => burracoDiscard(st, p, c));
    if (after) break;
  }
  if (!after) throw new Error("Il computer non riesce a scartare");
  const parts = [];
  if (pozzettoBefore < 0 && st.pozzettoBy[t] === p) parts.push("prende il pozzetto al volo");
  if (melded) parts.push(`cala ${melded} ${melded === 1 ? "combinazione" : "combinazioni"}`);
  if (attached) parts.push(`attacca ${attached} ${attached === 1 ? "carta" : "carte"}`);
  const made = st.melds.filter((m) => m.team === t && isBurraco(m)).length - burracoBefore;
  if (made > 0) parts.push(made === 1 ? "fa un burraco" : `fa ${made} burraco`);
  parts.push(after.lastAction?.text ?? "scarta");
  return { ...after, lastAction: { player: p, text: parts.join(", ") } };
}
function playWild(s, p, level) {
  const hand = s.hands[p];
  if (!hand.some(isWild)) return null;
  const t = burracoTeam(p);
  const needBurraco = s.pozzettoBy[t] >= 0 && !teamHasBurraco(s, t);
  const late = s.stock.length < 15 || hand.length <= 4;
  if (needBurraco || late || level !== "hard") {
    const r = attachOne(s, p, (c, len) => isWild(c) && len === 6);
    if (r) return { state: r, kind: "attach" };
  }
  const wilds = hand.filter(isWild).length;
  if (level !== "hard" || hand.length >= 7 || wilds >= 2 || late) {
    for (const g of wildMelds(hand)) {
      const r = attempt(() => burracoMeld(s, p, g));
      if (r) return { state: r, kind: "meld" };
    }
  }
  if (hand.length <= 3 || needBurraco) {
    const r = attachOne(s, p, (c, _len, clean) => isWild(c) && (clean || needBurraco));
    if (r) return { state: r, kind: "attach" };
  }
  return null;
}
function keepScore(s, p, level) {
  const hand = s.hands[p];
  const opp = 1 - burracoTeam(p);
  const oppMelds = s.melds.filter((m) => m.team === opp);
  const pos = (c) => fRank(c) === 1 ? [1, 14] : [fRank(c)];
  return (c) => {
    if (isWild(c)) return 1e3;
    let v = -burracoValue(c) * 0.3;
    for (const o of hand) {
      if (o === c || isWild(o)) continue;
      if (fRank(o) === fRank(c)) v += 12;
      else if (fSuit(o) === fSuit(c)) {
        const d = Math.min(...pos(c).flatMap((a) => pos(o).map((b) => Math.abs(a - b))));
        if (d === 1) v += 10;
        else if (d === 2) v += 6;
      }
    }
    if (level !== "easy" && oppMelds.some((m) => analyzeBurracoMeld([...m.cards, c], m.kind))) v += 40;
    if (level === "hard") {
      if (s.discard.some((d) => fRank(d) === fRank(c))) v += 6;
    }
    return v;
  };
}
function sortForDiscard(s, p, level = "medium") {
  const score = keepScore(s, p, level);
  return s.hands[p].slice().sort((a, b) => score(a) - score(b));
}
function chooseDiscard(s, p, level, rng) {
  const hand = s.hands[p];
  if (hand.length === 1) return hand[0];
  const ranked = sortForDiscard(s, p, level);
  if (level === "easy") return ranked[Math.floor(rng() * Math.min(3, ranked.length - 1))];
  return ranked[0];
}

// src/features/cards/engine/poker.ts
var START_CHIPS = 1e3;
var POKER_START_OPTIONS = [500, 1e3, 2500, 5e3, 1e4];
var LEGACY_BLIND_LEVELS = [10, 20, 30, 50, 75, 100, 150, 200, 300, 500];
var POKER_BLIND_PCTS = [0.5, 1, 2, 5];
var POKER_BLIND_INCREASES = [0, 25, 50, 100];
var POKER_BLIND_EVERY = [3, 6, 10, 15];
var DEFAULT_PCT = 1;
var DEFAULT_INCREASE = 50;
var DEFAULT_EVERY = 6;
var niceBlind = (v) => v >= 10 ? Math.round(v / 5) * 5 : Math.max(1, Math.round(v));
var blindStartOptions = (startChips) => POKER_BLIND_PCTS.map((p) => niceBlind(startChips * p / 100));
function normalizeBlinds(startChips, o = {}) {
  const starts = blindStartOptions(startChips);
  return {
    start: o.blindStart !== void 0 && starts.includes(o.blindStart) ? o.blindStart : starts[POKER_BLIND_PCTS.indexOf(DEFAULT_PCT)],
    increase: o.blindIncrease !== void 0 && POKER_BLIND_INCREASES.includes(o.blindIncrease) ? o.blindIncrease : DEFAULT_INCREASE,
    every: o.blindEvery !== void 0 && POKER_BLIND_EVERY.includes(o.blindEvery) ? o.blindEvery : DEFAULT_EVERY
  };
}
function smallBlindAt(level, b, totalChips = Infinity) {
  let sb = b.start;
  for (let l = 0; l < level && b.increase > 0; l++) sb = Math.max(sb + 1, niceBlind(sb * (1 + b.increase / 100)));
  return Math.min(sb, Math.max(1, Math.floor(totalChips / 2)));
}
function smallBlindOfHand(s, handNo) {
  if (!s.blinds) {
    const level = Math.min(LEGACY_BLIND_LEVELS.length - 1, Math.floor((handNo - 1) / 6));
    return LEGACY_BLIND_LEVELS[level];
  }
  return smallBlindAt(Math.floor((handNo - 1) / s.blinds.every), s.blinds, s.target);
}
var HAND_NAMES = [
  "Carta alta",
  "Coppia",
  "Doppia coppia",
  "Tris",
  "Scala",
  "Colore",
  "Full",
  "Poker",
  "Scala colore",
  "Scala reale"
];
var hr = (c) => fRank(c) === 1 ? 14 : fRank(c);
function straightHigh(ranks) {
  for (let h = 14; h >= 5; h--) {
    let ok = true;
    for (let k = 0; k < 5; k++) {
      const r = h - k === 1 ? 14 : h - k;
      if (!ranks.has(r)) {
        ok = false;
        break;
      }
    }
    if (ok) return h;
  }
  return 0;
}
var encode = (cat, kick) => {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 15 + (kick[i] ?? 0);
  return v;
};
function evaluate(cards) {
  const bySuit = /* @__PURE__ */ new Map();
  const counts = /* @__PURE__ */ new Map();
  for (const c of cards) {
    const r = hr(c);
    counts.set(r, (counts.get(r) ?? 0) + 1);
    const arr = bySuit.get(fSuit(c)) ?? [];
    arr.push(r);
    bySuit.set(fSuit(c), arr);
  }
  let flush = null;
  for (const arr of bySuit.values()) if (arr.length >= 5) flush = arr.sort((a, b) => b - a);
  if (flush) {
    const sf = straightHigh(new Set(flush));
    if (sf) return { score: encode(sf === 14 ? 9 : 8, [sf]), cat: sf === 14 ? 9 : 8 };
  }
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const ranksDesc = [...counts.keys()].sort((a, b) => b - a);
  const kickers = (exclude, n) => ranksDesc.filter((r) => !exclude.includes(r)).slice(0, n);
  const [g1, g2] = groups;
  if (g1[1] === 4) return { score: encode(7, [g1[0], ...kickers([g1[0]], 1)]), cat: 7 };
  if (g1[1] === 3 && g2 && g2[1] >= 2) return { score: encode(6, [g1[0], g2[0]]), cat: 6 };
  if (flush) return { score: encode(5, flush.slice(0, 5)), cat: 5 };
  const st = straightHigh(new Set(ranksDesc));
  if (st) return { score: encode(4, [st]), cat: 4 };
  if (g1[1] === 3) return { score: encode(3, [g1[0], ...kickers([g1[0]], 2)]), cat: 3 };
  if (g1[1] === 2 && g2 && g2[1] === 2) {
    return { score: encode(2, [g1[0], g2[0], ...kickers([g1[0], g2[0]], 1)]), cat: 2 };
  }
  if (g1[1] === 2) return { score: encode(1, [g1[0], ...kickers([g1[0]], 3)]), cat: 1 };
  return { score: encode(0, ranksDesc.slice(0, 5)), cat: 0 };
}
function createPokerGame(seed, startChips = START_CHIPS, options = {}) {
  const numPlayers = 4;
  const start = POKER_START_OPTIONS.includes(startChips) ? startChips : START_CHIPS;
  const blinds = normalizeBlinds(start, options);
  const players = Array.from({ length: numPlayers }, () => ({
    chips: start,
    hole: [],
    bet: 0,
    total: 0,
    folded: false,
    allIn: false,
    out: false,
    acted: false,
    lastAction: null
  }));
  return startHand({
    kind: "poker",
    game: "texas",
    numPlayers,
    players,
    deck: [],
    board: [],
    street: "preflop",
    dealer: Math.floor(mulberry32(seed)() * numPlayers),
    turn: 0,
    currentBet: 0,
    minRaise: 0,
    smallBlind: 5,
    bigBlind: 10,
    phase: "betting",
    handNo: 0,
    scores: players.map((p) => p.chips),
    target: start * numPlayers,
    lastHand: null,
    seed,
    startChips: start,
    blinds
  });
}
function nextIn(s, from, pred) {
  for (let k = 1; k <= s.numPlayers; k++) {
    const i = (from + k) % s.numPlayers;
    if (pred(s.players[i])) return i;
  }
  return -1;
}
var alive = (p) => !p.out;
var canAct = (p) => !p.out && !p.folded && !p.allIn;
function startHand(s) {
  const handNo = s.handNo + 1;
  const smallBlind = smallBlindOfHand(s, handNo);
  const bigBlind = smallBlind * 2;
  const deck = newFrenchDeck(mulberry32(s.seed + handNo * 7919 >>> 0));
  const players = s.players.map((p) => ({
    ...p,
    hole: [],
    bet: 0,
    total: 0,
    folded: p.out,
    allIn: false,
    acted: false,
    lastAction: null
  }));
  let st = { ...s, players, deck, board: [], street: "preflop", handNo, smallBlind, bigBlind, lastHand: null };
  for (let round = 0; round < 2; round++)
    for (let i = 0; i < st.numPlayers; i++) {
      const p = (st.dealer + 1 + i) % st.numPlayers;
      if (!players[p].out) players[p].hole.push(st.deck.pop());
    }
  const active = players.filter(alive).length;
  const sb = active === 2 ? st.dealer : nextIn(st, st.dealer, alive);
  const bb = nextIn(st, sb, alive);
  post(st, sb, smallBlind, "Piccolo buio");
  post(st, bb, bigBlind, "Grande buio");
  st = { ...st, currentBet: bigBlind, minRaise: bigBlind, phase: "betting" };
  st.turn = nextIn(st, bb, canAct);
  return st.turn === -1 || needsNoAction(st) ? runOut(st) : st;
}
function post(s, p, amount, label) {
  const pl = s.players[p];
  const a = Math.min(amount, pl.chips);
  pl.chips -= a;
  pl.bet += a;
  pl.total += a;
  if (pl.chips === 0) pl.allIn = true;
  pl.lastAction = label;
}
function needsNoAction(s) {
  const actors = s.players.filter(canAct);
  if (actors.length === 0) return true;
  return actors.length === 1 && actors[0].bet >= s.currentBet;
}
function toCall(s, p) {
  return Math.min(s.currentBet - s.players[p].bet, s.players[p].chips);
}
function potSize(s) {
  return s.players.reduce((a, p) => a + p.total, 0);
}
function minRaiseTo(s) {
  return s.currentBet + s.minRaise;
}
function pokerAct(s, p, action) {
  if (s.phase !== "betting" || s.turn !== p) throw new Error("Non \xE8 il tuo turno");
  const players = s.players.map((x) => ({ ...x, hole: x.hole }));
  const me = players[p];
  let { currentBet, minRaise } = s;
  const owe = s.currentBet - me.bet;
  switch (action.type) {
    case "fold":
      me.folded = true;
      me.lastAction = "Lascia";
      break;
    case "check":
      if (owe > 0) throw new Error("Non puoi passare: devi vedere o lasciare");
      me.lastAction = "Passa";
      break;
    case "call": {
      const a = Math.min(owe, me.chips);
      me.chips -= a;
      me.bet += a;
      me.total += a;
      if (me.chips === 0) me.allIn = true;
      me.lastAction = me.allIn ? "All-in" : a === 0 ? "Passa" : `Vede ${a}`;
      break;
    }
    case "raise": {
      const maxTo = me.bet + me.chips;
      const to = Math.min(action.to, maxTo);
      if (to <= currentBet) throw new Error("Il rilancio deve superare la puntata");
      if (to < currentBet + minRaise && to < maxTo) throw new Error(`Rilancio minimo: ${currentBet + minRaise}`);
      const a = to - me.bet;
      me.chips -= a;
      me.bet = to;
      me.total += a;
      if (me.chips === 0) me.allIn = true;
      if (to - currentBet >= minRaise) minRaise = to - currentBet;
      currentBet = to;
      players.forEach((x, i) => {
        if (i !== p) x.acted = false;
      });
      me.lastAction = me.allIn ? "All-in" : s.currentBet === 0 ? `Punta ${to}` : `Rilancia a ${to}`;
      break;
    }
  }
  me.acted = true;
  let st = { ...s, players, currentBet, minRaise };
  const inHand = players.filter((x) => !x.folded && !x.out);
  if (inHand.length === 1) return finish(st, false);
  const roundDone = players.every((x) => !canAct(x) || x.acted && x.bet === currentBet);
  if (!roundDone) {
    st.turn = nextIn(st, p, canAct);
    return st;
  }
  return nextStreet(st);
}
function nextStreet(s) {
  const players = s.players.map((x) => ({ ...x, bet: 0, acted: false }));
  const deck = s.deck.slice();
  const board = s.board.slice();
  const order = ["preflop", "flop", "turn", "river"];
  const idx = order.indexOf(s.street);
  if (idx === 3) return finish({ ...s, players }, true);
  const street = order[idx + 1];
  const n = street === "flop" ? 3 : 1;
  for (let i = 0; i < n; i++) board.push(deck.pop());
  let st = { ...s, players, deck, board, street, currentBet: 0, minRaise: s.bigBlind };
  if (needsNoAction(st)) return runOut(st);
  st = { ...st, turn: nextIn(st, st.dealer, canAct) };
  return st;
}
function runOut(s) {
  const deck = s.deck.slice();
  const board = s.board.slice();
  while (board.length < 5) board.push(deck.pop());
  return finish({ ...s, deck, board, players: s.players.map((x) => ({ ...x, bet: 0 })) }, true);
}
function finish(s, showdown) {
  const players = s.players.map((x) => ({ ...x }));
  const contenders = players.map((x, i) => ({ x, i })).filter(({ x }) => !x.folded && !x.out);
  const winnings = new Array(s.numPlayers).fill(0);
  const handName = new Array(s.numPlayers).fill("");
  const scores = /* @__PURE__ */ new Map();
  if (showdown) {
    for (const { x, i } of contenders) {
      const e = evaluate([...x.hole, ...s.board]);
      scores.set(i, e.score);
      handName[i] = HAND_NAMES[e.cat];
    }
  }
  const levels = [...new Set(players.map((x) => x.total).filter((t) => t > 0))].sort((a, b) => a - b);
  let prev = 0;
  for (const lv of levels) {
    const layer = players.reduce((a, x) => a + Math.max(0, Math.min(x.total, lv) - prev), 0);
    const eligible = contenders.filter(({ x }) => x.total >= lv).map(({ i }) => i);
    prev = lv;
    if (!layer) continue;
    let winners;
    if (eligible.length === 0) {
      winners = contenders.map(({ i }) => i);
    } else if (!showdown) {
      winners = eligible;
    } else {
      const best = Math.max(...eligible.map((i) => scores.get(i)));
      winners = eligible.filter((i) => scores.get(i) === best);
    }
    const share = Math.floor(layer / winners.length);
    let rest = layer - share * winners.length;
    const ordered = winners.slice().sort((a, b) => (a - s.dealer - 1 + 8) % 4 - (b - s.dealer - 1 + 8) % 4);
    for (const w of ordered) {
      winnings[w] += share + (rest > 0 ? 1 : 0);
      if (rest > 0) rest--;
    }
  }
  players.forEach((x, i) => {
    x.chips += winnings[i];
    x.bet = 0;
    if (x.chips === 0) x.out = true;
  });
  const lastHand = {
    winners: winnings.map((amount, player) => ({ player, amount, hand: handName[player] })).filter((w) => w.amount > 0),
    showdown,
    board: s.board,
    shown: showdown ? contenders.map(({ x, i }) => ({ player: i, hole: x.hole, hand: handName[i] })) : []
  };
  const over = players[0].out || players.filter(alive).length === 1;
  return {
    ...s,
    players,
    scores: players.map((x) => x.chips),
    lastHand,
    phase: over ? "gameOver" : "handOver",
    turn: -1
  };
}
function nextPokerHand(s) {
  if (s.phase !== "handOver") return s;
  return startHand({ ...s, dealer: nextIn(s, s.dealer, alive) });
}
function estimateEquity(s, p, iterations, rng) {
  const me = s.players[p];
  const opponents = s.players.map((x, i) => i).filter((i) => i !== p && !s.players[i].folded && !s.players[i].out);
  if (opponents.length === 0) return 1;
  const known = /* @__PURE__ */ new Set([...me.hole, ...s.board]);
  const pool = newFrenchDeck(() => 0.5).filter((c) => !known.has(c));
  let wins = 0;
  for (let it = 0; it < iterations; it++) {
    const need = opponents.length * 2 + (5 - s.board.length);
    const deck = pool.slice();
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rng() * (deck.length - i));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const board = [...s.board, ...deck.slice(opponents.length * 2, need)];
    const mine = evaluate([...me.hole, ...board]).score;
    let best = 0;
    for (let k = 0; k < opponents.length; k++) {
      const sc = evaluate([deck[k * 2], deck[k * 2 + 1], ...board]).score;
      if (sc > best) best = sc;
    }
    if (mine > best) wins += 1;
    else if (mine === best) wins += 0.5;
  }
  return wins / iterations;
}

// src/features/cards/engine/pokerAi.ts
var SIMS = { easy: 60, medium: 160, hard: 400 };
var BLUFF = { easy: 0.12, medium: 0.06, hard: 0.09 };
var CALL_MARGIN = { easy: -0.12, medium: 0.04, hard: 0.02 };
function choosePokerAction(s, p, level, rng) {
  const me = s.players[p];
  const call = toCall(s, p);
  const pot = potSize(s);
  const opps = s.players.filter((x, i) => i !== p && !x.folded && !x.out).length;
  let eq = level === "hard" ? rangeEquity(s, p, SIMS[level], rng) : estimateEquity(s, p, SIMS[level], rng);
  if (level === "easy") eq += (rng() - 0.5) * 0.3;
  const rel = eq * (opps + 1);
  const potOdds = call / (pot + call || 1);
  const raise = (fraction) => {
    const to = Math.max(minRaiseTo(s), s.currentBet + Math.round(pot * fraction / 5) * 5);
    if (s.currentBet >= me.bet + me.chips) return { type: "call" };
    return { type: "raise", to: Math.min(to, me.bet + me.chips) };
  };
  if (call === 0) {
    if (rel > 1.6 || rel > 1.2 && rng() < 0.35) return raise(0.5 + rng() * 0.4);
    if (rng() < BLUFF[level]) return raise(0.5);
    return { type: "check" };
  }
  if (rel > 2.1 && rng() < 0.75) return raise(0.7 + rng() * 0.5);
  if (eq >= potOdds + CALL_MARGIN[level]) {
    if (call > me.chips * 0.6 && level !== "easy" && rel < 1.3) return { type: "fold" };
    return { type: "call" };
  }
  if (level === "easy" && rng() < 0.2) return { type: "call" };
  return { type: "fold" };
}
function preflopScore(a, b) {
  const hr2 = (c) => fRank(c) === 1 ? 14 : fRank(c);
  const hi = Math.max(hr2(a), hr2(b));
  const lo = Math.min(hr2(a), hr2(b));
  const base = (r) => r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2;
  if (hi === lo) return Math.max(5, base(hi) * 2);
  let sc = base(hi);
  if (fSuit(a) === fSuit(b)) sc += 2;
  const gap = hi - lo - 1;
  sc -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && hi < 12) sc += 1;
  return Math.ceil(sc);
}
function rangeWeight(score, invested) {
  if (invested <= 1) return 1;
  if (invested <= 4) return score >= 6 ? 1 : 0.35;
  if (invested <= 12) return score >= 8 ? 1 : score >= 6 ? 0.5 : 0.15;
  return score >= 9 ? 1 : score >= 7 ? 0.4 : 0.08;
}
function rangeEquity(s, p, iterations, rng) {
  const me = s.players[p];
  const opps = s.players.map((_, i) => i).filter((i) => i !== p && !s.players[i].folded && !s.players[i].out);
  if (opps.length === 0) return 1;
  const known = /* @__PURE__ */ new Set([...me.hole, ...s.board]);
  const pool = newFrenchDeck(() => 0.5).filter((c) => !known.has(c));
  const invested = opps.map((q) => s.players[q].total / s.bigBlind);
  let wins = 0;
  for (let it = 0; it < iterations; it++) {
    const deck = pool.slice();
    let n = deck.length;
    const draw3 = () => {
      const j = Math.floor(rng() * n);
      const c = deck[j];
      deck[j] = deck[--n];
      return c;
    };
    const holes = [];
    for (let k = 0; k < opps.length; k++) {
      let h = [];
      for (let tries = 0; tries < 12; tries++) {
        const a = draw3();
        const b = draw3();
        h = [a, b];
        if (tries === 11 || rng() < rangeWeight(preflopScore(a, b), invested[k])) break;
        deck[n++] = a;
        deck[n++] = b;
      }
      holes.push(h);
    }
    const board = s.board.slice();
    while (board.length < 5) board.push(draw3());
    const mine = evaluate([...me.hole, ...board]).score;
    let best = 0;
    for (const h of holes) best = Math.max(best, evaluate([...h, ...board]).score);
    if (mine > best) wins += 1;
    else if (mine === best) wins += 0.5;
  }
  return wins / iterations;
}

// src/features/cards/engine/scala40.ts
var OPEN_POINTS = 40;
function penaltyValue(c) {
  if (isJoker(c)) return 25;
  const r = fRank(c);
  return r === 1 ? 11 : r >= 11 ? 10 : r;
}
var posValue = (p) => p === 1 ? 1 : p === 14 ? 11 : p >= 11 ? 10 : p;
var setValue = (r) => r === 1 ? 11 : r >= 11 ? 10 : r;
function analyzeMeld(cards) {
  if (cards.length < 3) return null;
  const jokers = cards.filter(isJoker);
  const nat = cards.filter((c) => !isJoker(c));
  if (jokers.length > 1 || nat.length < 2) return null;
  if (cards.length <= 4 && nat.every((c) => fRank(c) === fRank(nat[0]))) {
    const suits = new Set(nat.map(fSuit));
    if (suits.size === nat.length) {
      const order = ["H", "D", "C", "S"];
      const sorted = nat.slice().sort((a, b) => order.indexOf(fSuit(a)) - order.indexOf(fSuit(b)));
      return { kind: "set", cards: [...sorted, ...jokers], value: setValue(fRank(nat[0])) * cards.length };
    }
  }
  if (cards.length > 14 || !nat.every((c) => fSuit(c) === fSuit(nat[0]))) return null;
  for (const aceHigh of [false, true]) {
    const pos = nat.map((c) => fRank(c) === 1 && aceHigh ? 14 : fRank(c));
    if (new Set(pos).size !== pos.length) continue;
    const byPos = new Map(nat.map((c, i) => [pos[i], c]));
    let min = Math.min(...pos);
    let max = Math.max(...pos);
    const gaps = max - min + 1 - nat.length;
    if (gaps > jokers.length) continue;
    let extra = jokers.length - gaps;
    while (extra > 0 && max < 14) {
      max++;
      extra--;
    }
    while (extra > 0 && min > 1) {
      min--;
      extra--;
    }
    if (extra > 0) continue;
    const ordered = [];
    let value = 0;
    for (let p = min; p <= max; p++) {
      ordered.push(byPos.get(p) ?? jokers[0]);
      value += posValue(p);
    }
    return { kind: "run", cards: ordered, value };
  }
  return null;
}
function createScala40Game(seed) {
  return deal5({
    kind: "scala40",
    game: "scala40",
    numPlayers: 2,
    hands: [],
    stock: [],
    discard: [],
    melds: [],
    nextMeldId: 1,
    opened: [false, false],
    turn: 0,
    phase: "draw",
    mustUse: null,
    actedThisTurn: false,
    lastAction: null,
    dealer: Math.floor(mulberry32(seed)() * 2),
    handNo: 0,
    scores: [0, 0],
    target: 101,
    lastHand: null,
    seed
  });
}
function deal5(s) {
  const handNo = s.handNo + 1;
  const deck = newFrenchDeck(mulberry32(s.seed + handNo * 7919 >>> 0), 2, 4);
  const n = s.numPlayers;
  const hands = Array.from({ length: n }, (_, p) => deck.slice(p * 13, (p + 1) * 13));
  const rest = deck.slice(n * 13);
  const first = (s.dealer + 1) % n;
  return {
    ...s,
    hands,
    discard: [rest[0]],
    stock: rest.slice(1),
    melds: [],
    opened: new Array(n).fill(false),
    turn: first,
    phase: "draw",
    mustUse: null,
    actedThisTurn: false,
    lastAction: null,
    reshuffles: 0,
    handNo
  };
}
function check5(cond, msg) {
  if (!cond) throw new Error(msg);
}
var removeCards = (hand, cards) => hand.filter((c) => !cards.includes(c));
function drawCard(s, p, from) {
  check5(s.turn === p && s.phase === "draw", "Non puoi pescare adesso");
  let stock = s.stock;
  let discard = s.discard;
  if (from === "discard") {
    check5(discard.length > 0, "Non ci sono scarti");
    const card = discard[discard.length - 1];
    return {
      ...s,
      hands: s.hands.map((h, i) => i === p ? [...h, card] : h),
      discard: discard.slice(0, -1),
      phase: "play",
      mustUse: card,
      actedThisTurn: false
    };
  }
  let reshuffles = s.reshuffles ?? 0;
  if (stock.length === 0) {
    if (reshuffles >= 2) return endHand3(s, -1);
    reshuffles++;
    stock = shuffleWith(discard.slice(0, -1), s.seed + discard.length);
    discard = discard.slice(-1);
  }
  check5(stock.length > 0, "Il mazzo \xE8 finito");
  return {
    ...s,
    hands: s.hands.map((h, i) => i === p ? [...h, stock[0]] : h),
    stock: stock.slice(1),
    discard,
    reshuffles,
    phase: "play",
    mustUse: null,
    actedThisTurn: false
  };
}
function shuffleWith(cards, seed) {
  const rng = mulberry32(seed >>> 0);
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function undoDiscardDraw(s, p) {
  check5(s.turn === p && s.phase === "play" && s.mustUse && !s.actedThisTurn, "Non puoi annullare");
  const card = s.mustUse;
  return {
    ...s,
    hands: s.hands.map((h, i) => i === p ? h.filter((c) => c !== card) : h),
    discard: [...s.discard, card],
    phase: "draw",
    mustUse: null
  };
}
function openWith(s, p, groups) {
  check5(s.turn === p && s.phase === "play", "Non \xE8 il momento di calare");
  check5(!s.opened[p], "Hai gi\xE0 aperto");
  const all = groups.flat();
  check5(new Set(all).size === all.length && all.every((c) => s.hands[p].includes(c)), "Carte non valide");
  const infos = groups.map(analyzeMeld);
  check5(infos.every(Boolean), "Una delle combinazioni non \xE8 valida");
  const total = infos.reduce((a, m) => a + m.value, 0);
  check5(total >= OPEN_POINTS, `Per aprire servono ${OPEN_POINTS} punti (ne hai ${total})`);
  check5(s.hands[p].length - all.length >= 1, "Devi tenere una carta da scartare");
  let id = s.nextMeldId;
  const melds = [...s.melds, ...infos.map((m) => ({ id: id++, owner: p, cards: m.cards }))];
  return {
    ...s,
    hands: s.hands.map((h, i) => i === p ? removeCards(h, all) : h),
    melds,
    nextMeldId: id,
    opened: s.opened.map((o, i) => i === p ? true : o),
    actedThisTurn: true
  };
}
function layMeld(s, p, cards) {
  check5(s.turn === p && s.phase === "play", "Non \xE8 il momento di calare");
  check5(s.opened[p], "Prima devi aprire con almeno 40 punti");
  check5(cards.every((c) => s.hands[p].includes(c)), "Carte non valide");
  const info = analyzeMeld(cards);
  check5(info, "Combinazione non valida");
  check5(s.hands[p].length - cards.length >= 1, "Devi tenere una carta da scartare");
  return {
    ...s,
    hands: s.hands.map((h, i) => i === p ? removeCards(h, cards) : h),
    melds: [...s.melds, { id: s.nextMeldId, owner: p, cards: info.cards }],
    nextMeldId: s.nextMeldId + 1,
    actedThisTurn: true
  };
}
function layMelds(s, p, groups) {
  check5(s.turn === p && s.phase === "play", "Non \xE8 il momento di calare");
  check5(s.opened[p], "Prima devi aprire con almeno 40 punti");
  const all = groups.flat();
  check5(groups.length > 0 && new Set(all).size === all.length && all.every((c) => s.hands[p].includes(c)), "Carte non valide");
  const infos = groups.map(analyzeMeld);
  check5(infos.every(Boolean), "Una delle combinazioni non \xE8 valida");
  check5(s.hands[p].length - all.length >= 1, "Devi tenere una carta da scartare");
  let id = s.nextMeldId;
  return {
    ...s,
    hands: s.hands.map((h, i) => i === p ? removeCards(h, all) : h),
    melds: [...s.melds, ...infos.map((m) => ({ id: id++, owner: p, cards: m.cards }))],
    nextMeldId: id,
    actedThisTurn: true
  };
}
function attachCard(s, p, card, meldId) {
  check5(s.turn === p && s.phase === "play", "Non \xE8 il momento di attaccare");
  check5(s.opened[p], "Prima devi aprire con almeno 40 punti");
  check5(s.hands[p].includes(card), "Carta non valida");
  const meld = s.melds.find((m) => m.id === meldId);
  check5(meld, "Combinazione inesistente");
  const before = analyzeMeld(meld.cards);
  const attached = analyzeMeld([...meld.cards, card]);
  if (attached && attached.kind === before.kind) {
    check5(s.hands[p].length >= 2, "Devi tenere una carta da scartare");
    return replaceMeld(s, p, meld.id, attached.cards, [card], []);
  }
  const joker = meld.cards.find(isJoker);
  if (joker && !isJoker(card)) {
    const swapped = analyzeMeld(meld.cards.map((c) => c === joker ? card : c));
    if (swapped && swapped.kind === before.kind && swapped.cards.length === meld.cards.length) {
      return replaceMeld(s, p, meld.id, swapped.cards, [card], [joker]);
    }
  }
  throw new Error("Questa carta non si attacca qui");
}
function replaceMeld(s, p, id, cards, out, back) {
  return {
    ...s,
    hands: s.hands.map((h, i) => i === p ? [...removeCards(h, out), ...back] : h),
    melds: s.melds.map((m) => m.id === id ? { ...m, cards } : m),
    actedThisTurn: true
  };
}
function discardCard(s, p, card) {
  check5(s.turn === p && s.phase === "play", "Prima devi pescare");
  check5(s.hands[p].includes(card), "Carta non valida");
  check5(!s.mustUse || !s.hands[p].includes(s.mustUse), "Devi usare la carta presa dagli scarti");
  const hands = s.hands.map((h, i) => i === p ? h.filter((c) => c !== card) : h);
  const next = {
    ...s,
    hands,
    discard: [...s.discard, card],
    turn: (p + 1) % s.numPlayers,
    phase: "draw",
    mustUse: null,
    actedThisTurn: false
  };
  return hands[p].length === 0 ? endHand3(next, p) : next;
}
function endHand3(s, closer) {
  const penalties = s.hands.map(
    (h, p) => p === closer ? 0 : s.opened[p] ? h.reduce((a, c) => a + penaltyValue(c), 0) : 100
  );
  const scores = s.scores.map((v, i) => v + penalties[i]);
  const over = scores.some((v) => v >= s.target);
  return { ...s, scores, lastHand: { closer, penalties }, phase: over ? "gameOver" : "handOver" };
}
function nextScala40Hand(s) {
  if (s.phase !== "handOver") return s;
  return deal5({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

// src/features/cards/engine/scala40Ai.ts
function candidates(hand) {
  const jokers = hand.filter(isJoker);
  const nat = hand.filter((c) => !isJoker(c));
  const out = [];
  const add = (cards) => {
    const info = analyzeMeld(cards);
    if (info) out.push({ cards, value: info.value });
  };
  for (let r = 1; r <= 13; r++) {
    const bySuit = /* @__PURE__ */ new Map();
    for (const c of nat) if (fRank(c) === r && !bySuit.has(fSuit(c))) bySuit.set(fSuit(c), c);
    const cs = [...bySuit.values()];
    const subsets = (k) => combos(cs, k);
    for (const sub of [...subsets(3), ...subsets(4)]) add(sub);
    for (const j of jokers.slice(0, 2)) for (const sub of [...subsets(2), ...subsets(3)]) add([...sub, j]);
  }
  for (const suit of ["H", "D", "C", "S"]) {
    const byPos = /* @__PURE__ */ new Map();
    for (const c of nat) {
      if (fSuit(c) !== suit) continue;
      if (!byPos.has(fRank(c))) byPos.set(fRank(c), c);
      if (fRank(c) === 1 && !byPos.has(14)) byPos.set(14, c);
    }
    for (let start = 1; start <= 12; start++) {
      for (let end = start + 2; end <= 14; end++) {
        const missing = [];
        const cards = [];
        for (let p = start; p <= end; p++) {
          const c = byPos.get(p);
          if (c && !cards.includes(c)) cards.push(c);
          else missing.push(p);
        }
        if (missing.length > 1) break;
        if (missing.length === 0) add(cards);
        else for (const j of jokers.slice(0, 2)) add([...cards, j]);
      }
    }
  }
  return out;
}
function combos(arr, k) {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [first, ...rest] = arr;
  return [...combos(rest, k - 1).map((c) => [first, ...c]), ...combos(rest, k)];
}
function bestMelds(hand, keep = 1, mustInclude = null) {
  const cands = candidates(hand).sort((a, b) => b.value - a.value);
  let best = { groups: [], value: 0 };
  const maxUse = hand.length - keep;
  let nodes = 0;
  const used = /* @__PURE__ */ new Set();
  const chosen = [];
  const dfs = (i, value) => {
    if (++nodes > 2e4) return;
    const valid = !mustInclude || used.has(mustInclude);
    if (valid && value > best.value) best = { groups: chosen.map((c) => c.cards), value };
    for (let k = i; k < cands.length; k++) {
      const c = cands[k];
      if (used.size + c.cards.length > maxUse || c.cards.some((x) => used.has(x))) continue;
      c.cards.forEach((x) => used.add(x));
      chosen.push(c);
      dfs(k + 1, value + c.value);
      chosen.pop();
      c.cards.forEach((x) => used.delete(x));
    }
  };
  dfs(0, 0);
  return best;
}
var short = (c) => isJoker(c) ? "jolly" : `${FRANK_LABELS[fRank(c)]} di ${FSUIT_NAMES[fSuit(c)]}`;
function scala40AiDraw(s, p, level) {
  if (level !== "easy" && s.discard.length) {
    const t = drawCard(s, p, "discard");
    if (playTurn(t, p, level, () => 0.5)) {
      return { ...t, lastAction: `Il computer prende ${short(t.mustUse)} dagli scarti` };
    }
  }
  return { ...drawCard(s, p, "stock"), lastAction: "Il computer pesca dal mazzo" };
}
function scala40AiPlay(s, p, level, rng) {
  const r = playTurn(s, p, level, rng);
  if (r) return r;
  const back = {
    ...s,
    hands: s.hands.map((h, i) => i === p ? h.filter((c) => c !== s.mustUse) : h),
    discard: s.mustUse ? [...s.discard, s.mustUse] : s.discard,
    phase: "draw",
    mustUse: null
  };
  return playTurn(drawCard(back, p, "stock"), p, level, rng);
}
function playTurn(s, p, level, rng) {
  let st = s;
  let melded = 0;
  let attached = 0;
  try {
    if (!st.opened[p]) {
      const best = bestMelds(st.hands[p], 1, st.mustUse);
      if (best.value >= OPEN_POINTS) {
        st = openWith(st, p, best.groups);
        melded += best.groups.length;
      }
    }
    if (st.opened[p]) {
      const more = bestMelds(st.hands[p], 1, null);
      for (const g of more.groups) {
        st = layMeld(st, p, g);
        melded++;
      }
      let changed = true;
      let guard = 0;
      while (changed && guard++ < 30) {
        changed = false;
        for (const c of st.hands[p]) {
          if (st.hands[p].length <= 1) break;
          for (const m of st.melds) {
            try {
              st = attachCard(st, p, c, m.id);
              attached++;
              changed = true;
              break;
            } catch {
            }
          }
          if (changed) break;
        }
      }
    }
  } catch {
    return null;
  }
  if (st.mustUse && st.hands[p].includes(st.mustUse)) return null;
  const card = chooseDiscard2(st, p, level, rng);
  const parts = [];
  if (melded && !s.opened[p]) parts.push("apre");
  else if (melded) parts.push(`cala ${melded} ${melded === 1 ? "combinazione" : "combinazioni"}`);
  if (attached) parts.push(`attacca ${attached} ${attached === 1 ? "carta" : "carte"}`);
  parts.push(`scarta ${short(card)}`);
  const after = discardCard(st, p, card);
  return { ...after, lastAction: `Il computer ${parts.join(", ")}` };
}
function chooseDiscard2(s, p, level, rng) {
  const hand = s.hands[p];
  if (hand.length === 1) return hand[0];
  const opp = (p + 1) % s.numPlayers;
  const keepScore2 = (c) => {
    if (isJoker(c)) return 1e3;
    let score2 = -penaltyValue(c);
    for (const o of hand) {
      if (o === c || isJoker(o)) continue;
      if (fRank(o) === fRank(c) && fSuit(o) !== fSuit(c)) score2 += 12;
      if (fSuit(o) === fSuit(c)) {
        const d = Math.abs(fRank(o) - fRank(c));
        if (d === 1) score2 += 14;
        else if (d === 2) score2 += 8;
      }
    }
    if (level !== "easy" && s.opened[opp] && s.melds.some((m) => analyzeMeld([...m.cards, c]))) score2 += 20;
    return score2;
  };
  const score = level === "hard" ? hardKeepScore(s, p) : keepScore2;
  const ranked = hand.slice().sort((a, b) => score(a) - score(b));
  if (level === "easy") return ranked[Math.floor(rng() * Math.min(3, ranked.length - 1))];
  return ranked[0];
}
function hardKeepScore(s, p) {
  const hand = s.hands[p];
  const opp = (p + 1) % s.numPlayers;
  const gone = /* @__PURE__ */ new Map();
  const id = (c) => c.slice(0, -1);
  for (const c of [...hand, ...s.melds.flatMap((m) => m.cards), ...s.discard]) {
    if (!isJoker(c)) gone.set(id(c), (gone.get(id(c)) ?? 0) + 1);
  }
  const live = (r, su) => {
    if (r < 1 || r > 14) return 0;
    const rr = r === 14 ? 1 : r;
    return Math.max(0, 2 - (gone.get(`${rr}${su}`) ?? 0));
  };
  const ready = new Set(bestMelds(hand, 0).groups.flat());
  const oppCards = s.hands[opp].length;
  const opened = s.opened[p];
  const penaltyWeight = !opened ? -0.3 : oppCards <= 3 ? 2.5 : oppCards <= 6 ? 1.5 : 1;
  return (c) => {
    if (isJoker(c)) return 1e3;
    let score = -penaltyValue(c) * penaltyWeight;
    if (ready.has(c)) score += 45;
    const r = fRank(c);
    const su = fSuit(c);
    for (const o of hand) {
      if (o === c || isJoker(o)) continue;
      if (fRank(o) === r && fSuit(o) !== su) {
        const outs = ["H", "D", "C", "S"].filter((x) => x !== su && x !== fSuit(o)).reduce((a, x) => a + live(r, x), 0);
        score += 5 + 3 * Math.min(outs, 4);
      }
      if (fSuit(o) === su && o !== c) {
        const ro = fRank(o);
        for (const [a, b] of [
          [r, ro],
          [r === 1 ? 14 : r, ro === 1 ? 14 : ro]
        ]) {
          const d = Math.abs(a - b);
          if (d === 1) {
            const lo = Math.min(a, b);
            const outs = live(lo - 1, su) + live(lo + 2, su);
            score += 6 + 3 * Math.min(outs, 4);
            break;
          }
          if (d === 2) {
            const outs = live(Math.min(a, b) + 1, su);
            score += 2 + 4 * outs;
            break;
          }
        }
      }
    }
    if (s.opened[opp] && s.melds.some((m) => analyzeMeld([...m.cards, c]))) score += 30;
    return score;
  };
}

// src/features/cards/engine/deck.ts
var SUITS = ["D", "C", "S", "B"];
var rankOf = (c) => parseInt(c.slice(0, -1), 10);
var suitOf = (c) => c.slice(-1);
var makeCard = (rank, suit) => `${rank}${suit}`;
function newDeck(rng) {
  const deck = [];
  for (const s of SUITS) for (let r = 1; r <= 10; r++) deck.push(makeCard(r, s));
  return shuffle(deck, rng);
}
function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

// src/features/cards/engine/scopa.ts
var ACCUSO_POINTS = 3;
var scopaTeam = (player) => player % 2;
function createScopaGame(game, seed) {
  const numPlayers = game === "scopone" ? 4 : 2;
  return deal6({
    kind: "scopa",
    game,
    numPlayers,
    hands: [],
    stock: [],
    table: [],
    captured: [[], []],
    scope: [0, 0],
    accusi: [0, 0],
    lastAccusi: [],
    turn: 0,
    dealer: Math.floor(mulberry32(seed)() * numPlayers),
    lastTaker: null,
    lastMove: null,
    phase: "playing",
    handNo: 0,
    scores: [0, 0],
    target: game === "scopa-accusa" ? 21 : 11,
    lastHand: null,
    seed
  });
}
function deal6(s) {
  const handNo = s.handNo + 1;
  const n = s.numPlayers;
  let deck;
  let attempt2 = 0;
  do {
    deck = newDeck(mulberry32(s.seed + handNo * 7919 + attempt2++ * 104729 >>> 0));
  } while (s.game !== "scopone" && deck.slice(n * 3, n * 3 + 4).filter((c) => rankOf(c) === 10).length >= 3);
  const perHand = s.game === "scopone" ? 10 : 3;
  const first = (s.dealer + 1) % n;
  const hands = new Array(n).fill(null).map(() => []);
  for (let k = 0; k < n; k++) hands[(first + k) % n] = deck.slice(k * perHand, (k + 1) * perHand);
  const rest = deck.slice(n * perHand);
  const table = s.game === "scopone" ? [] : rest.slice(0, 4);
  const lastAccusi = s.game === "scopa-accusa" ? findAccusi(hands) : [];
  return {
    ...s,
    hands,
    stock: s.game === "scopone" ? [] : rest.slice(4),
    table,
    captured: [[], []],
    scope: [0, 0],
    accusi: [0, 0],
    lastAccusi,
    turn: first,
    lastTaker: null,
    lastMove: null,
    lastCapture: null,
    phase: "playing",
    handNo
  };
}
var LOW = [1, 2, 3];
function isAccuso(a, b) {
  const ra = rankOf(a);
  const rb = rankOf(b);
  if (!LOW.includes(ra) || !LOW.includes(rb)) return false;
  return ra === rb || suitOf(a) === suitOf(b);
}
function findAccusi(hands) {
  const out = [];
  hands.forEach((h, player) => {
    for (let i = 0; i < h.length; i++)
      for (let j = i + 1; j < h.length; j++) if (isAccuso(h[i], h[j])) out.push({ player, cards: [h[i], h[j]], valid: false });
  });
  return out;
}
function accusiCount(list, player) {
  return (list ?? []).filter((a) => a.player === player).length;
}
function confirmAccusi(acc, list, player) {
  const accusi = (acc ?? [0, 0]).slice();
  const lastAccusi = (list ?? []).map((a) => {
    if (a.player !== player || a.valid !== false) return a;
    accusi[scopaTeam(player)] += ACCUSO_POINTS;
    return { ...a, valid: true };
  });
  return { accusi, lastAccusi };
}
function captureOptions(table, card, aceTakesAll = false) {
  const r = rankOf(card);
  const singles = table.filter((c) => rankOf(c) === r);
  if (singles.length) return singles.map((c) => [c]);
  if (aceTakesAll && r === 1) return table.length ? [table.slice()] : [];
  const out = [];
  const n = table.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    const combo = [];
    for (let i = 0; i < n; i++) {
      if (mask & 1 << i) {
        sum += rankOf(table[i]);
        combo.push(table[i]);
      }
    }
    if (sum === r && combo.length >= 2) out.push(combo);
  }
  return out;
}
function legalScopaMoves(s, player) {
  const moves = [];
  for (const card of s.hands[player]) {
    const opts = captureOptions(s.table, card, s.game === "scopa-accusa");
    if (opts.length) for (const take of opts) moves.push({ card, take });
    else moves.push({ card, take: [] });
  }
  return moves;
}
var sameSet = (a, b) => a.length === b.length && a.every((c) => b.includes(c));
function applyScopaMove(s, player, move) {
  if (s.phase !== "playing" || s.turn !== player) throw new Error("Non \xE8 il tuo turno");
  const legal = legalScopaMoves(s, player);
  if (!legal.some((m) => m.card === move.card && sameSet(m.take, move.take))) throw new Error("Mossa non valida");
  const team = scopaTeam(player);
  const hands = s.hands.map((h, i) => i === player ? h.filter((c) => c !== move.card) : h);
  const lastPlay = s.stock.length === 0 && hands.every((h) => h.length === 0);
  let { table, captured, scope, lastTaker } = s;
  let isScopa = false;
  const aceSweep = s.game === "scopa-accusa" && rankOf(move.card) === 1 && move.take.length > 0 && !move.take.some((c) => rankOf(c) === 1);
  if (move.take.length) {
    table = table.filter((c) => !move.take.includes(c));
    captured = captured.map((c, i) => i === team ? [...c, move.card, ...move.take] : c);
    lastTaker = player;
    if (table.length === 0 && !lastPlay && !aceSweep) {
      isScopa = true;
      scope = scope.map((v, i) => i === team ? v + 1 : v);
    }
  } else {
    table = [...table, move.card];
  }
  const confirmed = move.take.length > 0 && s.game === "scopa-accusa" ? confirmAccusi(s.accusi, s.lastAccusi, player) : null;
  const accusiPoints = confirmed ? confirmed.accusi[team] - (s.accusi?.[team] ?? 0) : 0;
  const done = { ...move, player, scopa: isScopa, aceSweep, ...accusiPoints ? { accusiPoints } : {} };
  let next = {
    ...s,
    ...confirmed ?? {},
    hands,
    table,
    captured,
    scope,
    lastTaker,
    lastMove: done,
    lastCapture: move.take.length ? done : s.lastCapture ?? null,
    turn: (player + 1) % s.numPlayers
  };
  if (hands.every((h) => h.length === 0)) {
    if (next.stock.length) {
      const stock = next.stock.slice();
      const nh = hands.map(() => []);
      const first = (s.dealer + 1) % s.numPlayers;
      for (let k = 0; k < s.numPlayers; k++) nh[(first + k) % s.numPlayers] = stock.splice(0, 3);
      const lastAccusi = s.game === "scopa-accusa" ? findAccusi(nh) : [];
      next = { ...next, hands: nh, stock, turn: first, lastAccusi };
    } else {
      next = endHand4(next);
    }
  }
  return next;
}
var PRIMIERA = [0, 16, 12, 13, 14, 15, 18, 21, 10, 10, 10];
function primieraScore(cards) {
  let total = 0;
  for (const su of SUITS) {
    const best = Math.max(0, ...cards.filter((c) => suitOf(c) === su).map((c) => PRIMIERA[rankOf(c)]));
    if (best === 0) return 0;
    total += best;
  }
  return total;
}
function cmpWinner(a, b) {
  return a > b ? 0 : b > a ? 1 : null;
}
function scoreHand(captured, scope, accusi = [0, 0]) {
  const cards = captured.map((c) => c.length);
  const denari = captured.map((c) => c.filter((x) => suitOf(x) === "D").length);
  const settebello = captured[0].includes("7D") ? 0 : 1;
  const primiera = captured.map(primieraScore);
  const winners = {
    carte: cmpWinner(cards[0], cards[1]),
    denari: cmpWinner(denari[0], denari[1]),
    settebello,
    primiera: cmpWinner(primiera[0], primiera[1])
  };
  const points = [0, 1].map(
    (t) => scope[t] + accusi[t] + (winners.carte === t ? 1 : 0) + (winners.denari === t ? 1 : 0) + (winners.settebello === t ? 1 : 0) + (winners.primiera === t ? 1 : 0)
  );
  return { cards, denari, settebello, primiera, scope, accusi, points, winners };
}
function endHand4(s) {
  let captured = s.captured;
  if (s.table.length && s.lastTaker !== null) {
    const t = scopaTeam(s.lastTaker);
    captured = captured.map((c, i) => i === t ? [...c, ...s.table] : c);
  }
  const lastHand = scoreHand(captured, s.scope, s.accusi);
  const scores = s.scores.map((v, i) => v + lastHand.points[i]);
  const over = Math.max(...scores) >= s.target && scores[0] !== scores[1];
  return { ...s, captured, table: [], scores, lastHand, phase: over ? "gameOver" : "handOver" };
}
function nextScopaHand(s) {
  if (s.phase !== "handOver") return s;
  return deal6({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

// src/features/cards/engine/scopaAi.ts
function chooseScopaMove(s, player, level, rng) {
  const moves = legalScopaMoves(s, player);
  if (moves.length === 1) return moves[0];
  if (level === "easy") {
    const takes = moves.filter((m) => m.take.length);
    return pick(takes.length ? takes : moves, rng);
  }
  if (level === "hard") return searchMove(s, player, moves, rng);
  return heuristicMove(s, player, moves, null, rng);
}
function heuristicMove(s, player, moves, unseen, rng) {
  if (moves.length === 1) return moves[0];
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    const v = evaluate2(s, player, m, unseen) + rng() * 0.05;
    if (v > bestScore) {
      bestScore = v;
      best = m;
    }
  }
  return best;
}
function searchMove(s, p, moves, rng) {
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
function rollout(s, rng) {
  let st = s;
  let guard = 0;
  while (st.phase === "playing" && guard++ < 100) {
    st = applyScopaMove(st, st.turn, heuristicMove(st, st.turn, legalScopaMoves(st, st.turn), null, rng));
  }
  return st;
}
function handValue(s, p) {
  const h = s.lastHand;
  const t = scopaTeam(p);
  const o = 1 - t;
  return h.points[t] - h.points[o] + 0.03 * (h.cards[t] - h.cards[o]) + 0.05 * (h.denari[t] - h.denari[o]) + 5e-3 * (h.primiera[t] - h.primiera[o]);
}
function determinize(s, p, rng) {
  const pool = unseenFor(s, p);
  const announced = s.hands.map((_, q) => accusiCount(s.lastAccusi, q));
  const fits = (h, q) => h.length !== 3 || findAccusi([h]).length === announced[q];
  let bag = [];
  let hands = [];
  for (let attempt2 = 0; attempt2 < 30; attempt2++) {
    bag = pool.slice();
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    hands = s.hands.map((h, q) => q === p ? h : bag.splice(0, h.length));
    if (s.game !== "scopa-accusa" || hands.every((h, q) => q === p || fits(h, q))) break;
  }
  return { ...s, hands, stock: bag.slice(0, s.stock.length) };
}
function unseenFor(s, player) {
  const seen = /* @__PURE__ */ new Set([...s.hands[player], ...s.table, ...s.captured.flat()]);
  const out = [];
  for (const su of SUITS) for (let r = 1; r <= 10; r++) if (!seen.has(makeCard(r, su))) out.push(makeCard(r, su));
  return out;
}
function cardValue2(c) {
  let v = 0.25;
  if (suitOf(c) === "D") v += 0.6;
  if (c === "7D") v += 7;
  const r = rankOf(c);
  if (r === 7) v += 1.2;
  else if (r === 6) v += 0.5;
  else if (r === 1) v += 0.3;
  return v;
}
function evaluate2(s, p, m, unseen) {
  const accusa = s.game === "scopa-accusa";
  let score = 0;
  if (accusa && rankOf(m.card) === 1 && !m.take.length) score -= 2;
  let tableAfter;
  if (m.take.length) {
    score += cardValue2(m.card) + m.take.reduce((a, c) => a + cardValue2(c), 0);
    tableAfter = s.table.filter((c) => !m.take.includes(c));
    const lastPlay = s.stock.length === 0 && s.hands.every((h, i) => i === p ? h.length === 1 : h.length === 0);
    const aceSweep = accusa && rankOf(m.card) === 1 && !m.take.some((c) => rankOf(c) === 1);
    if (tableAfter.length === 0 && !lastPlay && !aceSweep) score += 10;
    if (accusa) score += 3 * (s.lastAccusi ?? []).filter((a) => a.player === p && a.valid === false).length;
  } else {
    score -= cardValue2(m.card) * 0.8;
    tableAfter = [...s.table, m.card];
  }
  if (tableAfter.length === 0) return score;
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
  if (accusa && !tableAfter.some((c) => rankOf(c) === 1)) {
    const aces = unseen ? unseen.filter((c) => rankOf(c) === 1).length : 2;
    const u = Math.max(unseen?.length ?? 20, 1);
    const prob = 1 - Math.pow(1 - aces / u, oppCards);
    score -= prob * tableAfter.reduce((a, c) => a + cardValue2(c), 0) * 0.8;
  }
  if (tableAfter.includes("7D")) score -= 3;
  score -= tableAfter.filter((c) => rankOf(c) === 7 && c !== "7D").length * 0.4;
  return score;
}

// src/features/cards/engine/trick.ts
var hasTrump = (g) => g === "briscola" || g === "centocinquantuno";
var BRISCOLA_ORDER = [0, 10, 1, 9, 2, 3, 4, 5, 6, 7, 8];
var TRESETTE_ORDER = [0, 8, 9, 10, 1, 2, 3, 4, 5, 6, 7];
function strength(game, c) {
  return (hasTrump(game) ? BRISCOLA_ORDER : TRESETTE_ORDER)[rankOf(c)];
}
var BRISCOLA_POINTS = [0, 11, 0, 10, 0, 0, 0, 0, 2, 3, 4];
var TRESETTE_THIRDS = [0, 3, 1, 1, 0, 0, 0, 0, 1, 1, 1];
var ASSO_BASTONI = "1B";
function cardPoints(game, c) {
  if (game === "tresette-perdere" && c === ASSO_BASTONI) return 33;
  return (hasTrump(game) ? BRISCOLA_POINTS : TRESETTE_THIRDS)[rankOf(c)];
}
var playsInTeams = (s) => s.numPlayers === 4 && (s.game === "tresette" || s.game === "briscola");
function numTeams(s) {
  return playsInTeams(s) ? 2 : s.numPlayers;
}
function teamOf(s, player) {
  return playsInTeams(s) ? player % 2 : player;
}
function trickPlayerOptions(game) {
  if (game === "briscola") return [2, 4];
  if (game === "centocinquantuno") return [2];
  return [4, 2];
}
function trickGoalOptions(game) {
  if (game === "briscola") {
    return [
      { value: 1, label: "Secca" },
      { value: 2, label: "2 su 3" },
      { value: 3, label: "3 su 5" }
    ];
  }
  if (game === "tresette" || game === "tresette-perdere") {
    return [
      { value: 21, label: "Ai 21" },
      { value: 31, label: "Ai 31" }
    ];
  }
  return [];
}
var isBriscolaMatch = (s) => s.game === "briscola" && (s.matchWins ?? 1) > 1;
function createTrickGame(game, seed, players, goal) {
  const options = trickPlayerOptions(game);
  const numPlayers = players && options.includes(players) ? players : options[0];
  const goals = trickGoalOptions(game).map((g) => g.value);
  const chosen = goal !== void 0 && goals.includes(goal) ? goal : goals[0];
  const teams = numTeams({ game, numPlayers });
  const base = {
    kind: "trick",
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
    phase: "playing",
    dealer: Math.floor(mulberry32(seed)() * numPlayers),
    handNo: 0,
    scores: new Array(teams).fill(0),
    target: game === "briscola" ? 61 : game === "centocinquantuno" ? 151 : chosen ?? 21,
    lastHand: null,
    seed,
    ...game === "briscola" && chosen > 1 ? { matchWins: chosen, handWins: new Array(teams).fill(0) } : {}
  };
  return deal7(base);
}
function deal7(s) {
  const handNo = s.handNo + 1;
  const deck = newDeck(mulberry32(s.seed + handNo * 7919 + (s.redeals ?? 0) * 104729 >>> 0));
  const n = s.numPlayers;
  const perHand = s.game === "briscola" ? 3 : s.game === "centocinquantuno" ? 5 : 10;
  const hands = [];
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
    accusi: s.game === "tresette" ? hands.flatMap((h, p) => findTresetteAccusi(h, p)) : [],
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
    phase: "playing",
    handNo
  });
}
var AMMONTO_MAX_THIRDS = 4;
var handThirds = (hand) => hand.reduce((sum, c) => sum + TRESETTE_THIRDS[rankOf(c)], 0);
function canAmmontare(s, player) {
  return s.game === "tresette" && s.numPlayers === 2 && s.phase === "playing" && s.captured.every((c) => c.length === 0) && !s.trick.some((t) => t.player === player) && s.hands[player].length === 10 && handThirds(s.hands[player]) <= AMMONTO_MAX_THIRDS;
}
function ammontare(s, player) {
  if (!canAmmontare(s, player)) throw new Error("Puoi ammontare solo con al massimo 1 punto e \u2153, prima di giocare");
  const thirds = handThirds(s.hands[player]);
  const redealt = deal7({ ...s, handNo: s.handNo - 1, redeals: (s.redeals ?? 0) + 1 });
  return { ...redealt, lastAmmonto: { player, thirds } };
}
function findTresetteAccusi(hand, player) {
  const out = [];
  for (const su of SUITS) {
    const nap = [`1${su}`, `2${su}`, `3${su}`];
    if (nap.every((c) => hand.includes(c))) out.push({ player, kind: "napoletana", cards: nap, points: 3 });
  }
  for (const r of [1, 2, 3]) {
    const same = hand.filter((c) => rankOf(c) === r);
    if (same.length >= 3) out.push({ player, kind: same.length === 4 ? "poker" : "tris", cards: same, points: same.length });
  }
  return out;
}
function declareMarriages(s) {
  if (s.game !== "centocinquantuno") return s;
  const done = s.marriages ?? [];
  const fresh = [];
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
function legalMoves(s, player) {
  const hand = s.hands[player];
  if (s.trick.length === 0) return hand;
  if (s.game === "briscola" || s.game === "centocinquantuno" && s.stock.length > 0) return hand;
  const led = suitOf(s.trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  if (follow.length) return follow;
  if (s.game === "centocinquantuno" && s.trump) {
    const trumps = hand.filter((c) => suitOf(c) === suitOf(s.trump));
    if (trumps.length) return trumps;
  }
  return hand;
}
var sevenOfTrump = (s) => s.trump ? `7${suitOf(s.trump)}` : null;
function canSwapSeven(s, player) {
  const seven = sevenOfTrump(s);
  return s.game === "centocinquantuno" && s.phase === "playing" && s.turn === player && !s.trick.some((t) => t.player === player) && s.stock.length > 2 && !!seven && s.trump !== seven && s.hands[player].includes(seven);
}
function swapSeven(s, player) {
  if (!canSwapSeven(s, player)) throw new Error("Non puoi scambiare il 7 adesso");
  const seven = sevenOfTrump(s);
  const faceUp = s.trump;
  const hands = s.hands.map((h, i) => i === player ? h.map((c) => c === seven ? faceUp : c) : h);
  const stock = [...s.stock.slice(0, -1), seven];
  const swapped = declareMarriages({ ...s, hands, stock, trump: seven, lastSwap: { player, card: faceUp } });
  return swapped.lastMarriages?.length ? swapped : { ...swapped, lastMarriages: s.lastMarriages };
}
function trickWinner(s, trick) {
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
function canSignal(s, player) {
  return s.game === "tresette" && s.numPlayers === 4 && s.phase === "playing" && s.turn === player && s.trick.length === 0 && s.captured.some((c) => c.length > 0);
}
function signalsFor(s, player, card) {
  if (!canSignal(s, player) || !s.hands[player].includes(card)) return [];
  const rest = s.hands[player].filter((c) => c !== card && suitOf(c) === suitOf(card));
  const out = [];
  if (rest.some((c) => rankOf(c) === 3 || rankOf(c) === 2)) out.push("busso");
  const plain = (c) => rankOf(c) >= 4;
  if (rest.length >= 1 && plain(card) && rest.every(plain)) out.push("striscio");
  if (rest.length === 0) out.push("volo");
  return out;
}
function playCard(s, player, card, signal) {
  if (s.phase !== "playing" || s.turn !== player) throw new Error("Non \xE8 il tuo turno");
  if (!legalMoves(s, player).includes(card)) throw new Error("Mossa non valida");
  if (signal && !signalsFor(s, player, card).includes(signal)) throw new Error("Segnale non valido con questa carta");
  const hands = s.hands.map((h, i) => i === player ? h.filter((c) => c !== card) : h);
  const trick = [...s.trick, signal ? { player, card, signal } : { player, card }];
  const voids = trackVoids(s, player, card);
  const shown = s.shown?.some((c) => c.includes(card)) ? s.shown.map((c, i) => i === player ? c.filter((x) => x !== card) : c) : s.shown;
  if (trick.length === s.numPlayers) return { ...s, hands, trick, voids, shown, phase: "trickDone" };
  return { ...s, hands, trick, voids, shown, turn: (player + 1) % s.numPlayers };
}
function trackVoids(s, player, card) {
  if (!s.trick.length || s.stock.length > 0) return s.voids;
  const obliged = s.game === "tresette" || s.game === "tresette-perdere" || s.game === "centocinquantuno";
  const led = suitOf(s.trick[0].card);
  if (!obliged || suitOf(card) === led) return s.voids;
  const add = [led];
  if (s.game === "centocinquantuno" && s.trump && suitOf(card) !== suitOf(s.trump)) add.push(suitOf(s.trump));
  const voids = (s.voids ?? s.hands.map(() => [])).map((v) => v.slice());
  for (const su of add) if (!voids[player].includes(su)) voids[player].push(su);
  return voids;
}
function resolveTrick(s) {
  if (s.phase !== "trickDone") return s;
  const winner = trickWinner(s, s.trick);
  const captured = s.captured.map((c, i) => i === winner ? [...c, ...s.trick.map((p) => p.card)] : c);
  let hands = s.hands;
  let stock = s.stock;
  const draws = [];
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
  const showDraws = !hasTrump(s.game) && draws.length > 0;
  const shown = showDraws ? (s.shown ?? s.hands.map(() => [])).map((c, p) => [...c, ...draws.filter((d) => d.player === p).map((d) => d.card)]) : s.shown;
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
    phase: "playing",
    lastMarriages: [],
    lastSwap: null,
    lastDraws: showDraws ? draws : null,
    shown
  });
  return hands.every((h) => h.length === 0) ? endHand5(next) : next;
}
function endHand5(s) {
  const teams = numTeams(s);
  const raw = new Array(teams).fill(0);
  s.captured.forEach((cards, p) => {
    for (const c of cards) raw[teamOf(s, p)] += cardPoints(s.game, c);
  });
  const lastTrickTeam = teamOf(s, s.lastTrickWinner ?? 0);
  let points;
  let cappotto = null;
  let accuse;
  if (s.game === "briscola") {
    points = raw.slice();
  } else if (s.game === "centocinquantuno") {
    accuse = accusePoints(s);
    points = raw.map((v, i) => v + accuse[i]);
  } else {
    points = raw.map((t, i) => Math.floor(t / 3) + (i === lastTrickTeam ? 1 : 0));
    if (s.game === "tresette") {
      accuse = new Array(teams).fill(0);
      for (const a of s.accusi ?? []) accuse[teamOf(s, a.player)] += a.points;
      points = points.map((v, i) => v + accuse[i]);
    }
    if (s.game === "tresette-perdere") {
      const total = raw.reduce((a, b) => a + b, 0);
      const all = raw.findIndex((t) => t === total);
      if (all >= 0) {
        cappotto = all;
        const handPoints = Math.floor(total / 3) + 1;
        points = points.map((_, i) => i === all ? 0 : handPoints);
      }
    }
  }
  const scores = s.game === "briscola" ? points : s.scores.map((v, i) => v + points[i]);
  let handWins = s.handWins;
  if (isBriscolaMatch(s)) {
    const half = raw.reduce((a, b) => a + b, 0) / 2;
    const w = points.findIndex((p) => p > half);
    handWins = (s.handWins ?? points.map(() => 0)).map((v, i) => i === w ? v + 1 : v);
  }
  const lastHand = { points, raw, lastTrickTeam, cappotto, accuse };
  const next = { ...s, scores, handWins, lastHand };
  return { ...next, phase: isGameOver(next) ? "gameOver" : "handOver" };
}
function accusePoints(s) {
  const acc = new Array(s.numPlayers).fill(0);
  for (const m of s.marriages ?? []) acc[m.player] += m.points;
  return acc;
}
function isGameOver(s) {
  const { game, scores, target } = s;
  if (game === "briscola") {
    return isBriscolaMatch(s) ? Math.max(...s.handWins ?? [0]) >= s.matchWins : true;
  }
  const max = Math.max(...scores);
  if (max < target) return false;
  if (game === "tresette" || game === "centocinquantuno") return scores[0] !== scores[1];
  return true;
}
function nextHand(s) {
  if (s.phase !== "handOver") return s;
  return deal7({ ...s, dealer: (s.dealer + 1) % s.numPlayers });
}

// src/features/cards/engine/trickAi.ts
function chooseTrickCard(s, player, level, rng) {
  const legal = legalMoves(s, player);
  if (legal.length === 1) return legal[0];
  if (level === "easy") return pick(legal, rng);
  if (level === "hard") return searchCard(s, player, legal, rng);
  return heuristicCard(s, player, legal, level);
}
function heuristicCard(s, player, legal, level) {
  if (legal.length === 1) return legal[0];
  switch (s.game) {
    case "briscola":
    case "centocinquantuno":
      return briscolaAi(s, player, legal, level);
    case "tresette":
      return tresetteAi(s, player, legal, level);
    default:
      return perdereAi(s, player, legal, level);
  }
}
function unseenCards(s, player) {
  const seen = /* @__PURE__ */ new Set([...s.hands[player], ...s.trick.map((p) => p.card), ...s.captured.flat()]);
  if (s.trump && s.stock.length) seen.add(s.trump);
  const out = [];
  for (const su of SUITS) for (let r = 1; r <= 10; r++) if (!seen.has(makeCard(r, su))) out.push(makeCard(r, su));
  return out;
}
function isTopOfSuit(s, c, unseen) {
  return unseen.every((u) => suitOf(u) !== suitOf(c) || strength(s.game, u) < strength(s.game, c));
}
var by = (arr, f) => arr.reduce((a, b) => f(b) < f(a) ? b : a);
var maxBy = (arr, f) => arr.reduce((a, b) => f(b) > f(a) ? b : a);
function beats(s, trick, player, c) {
  return trickWinner(s, [...trick, { player, card: c }]) === player;
}
function briscolaAi(s, p, hand, level) {
  const trumpSuit = s.trump ? suitOf(s.trump) : null;
  const isTrump = (c) => suitOf(c) === trumpSuit;
  const pts = (c) => cardPoints("briscola", c);
  const declared = (su) => (s.marriages ?? []).some((m) => m.player === p && m.suit === su);
  const keepsMarriage = (c) => s.game === "centocinquantuno" && (c.startsWith("10") || c.startsWith("9")) && !declared(suitOf(c)) && hand.includes(`${c.startsWith("10") ? 9 : 10}${suitOf(c)}`);
  const cost = (c) => pts(c) + (isTrump(c) ? 5 + strength("briscola", c) : 0) + (keepsMarriage(c) ? isTrump(c) ? 30 : 15 : 0);
  if (s.trick.length === 0) return by(hand, cost);
  if (teamOf(s, trickWinner(s, s.trick)) === teamOf(s, p) && s.trick.length > 0) {
    if (s.trick.length === s.numPlayers - 1) {
      const plain = hand.filter((c) => !isTrump(c));
      if (plain.length) return maxBy(plain, (c) => pts(c) * 10 - strength("briscola", c));
    }
    return by(hand, cost);
  }
  const tablePts = s.trick.reduce((a, t) => a + pts(t.card), 0);
  const winners = hand.filter((c) => beats(s, s.trick, p, c));
  const sameSuitWins = winners.filter((c) => !isTrump(c));
  if (sameSuitWins.length) return maxBy(sameSuitWins, pts);
  const trumpWins = winners.filter(isTrump);
  if (trumpWins.length) {
    const lowTrump = by(trumpWins, (c) => strength("briscola", c));
    const lowIsCheap = pts(lowTrump) <= 4;
    if (tablePts >= 10 || tablePts >= 3 && lowIsCheap || level === "hard" && tablePts >= 2 && pts(lowTrump) === 0) {
      return lowTrump;
    }
  }
  return by(hand, cost);
}
function briscolaEndgame(s, p) {
  const opp = 1 - p;
  const hands = [0, 1].map((i) => i === opp ? unseenCards(s, p) : s.hands[i].slice());
  const trumpSuit = s.trump ? suitOf(s.trump) : null;
  const obliged = s.game === "centocinquantuno";
  const pts = (c) => cardPoints("briscola", c);
  const st = (c) => strength("briscola", c);
  const legal = (hand, lead2) => {
    if (!lead2 || !obliged) return hand.slice();
    const follow = hand.filter((c) => suitOf(c) === suitOf(lead2));
    if (follow.length) return follow;
    const trumps = hand.filter((c) => suitOf(c) === trumpSuit);
    return trumps.length ? trumps : hand.slice();
  };
  const secondWins = (lead2, c) => suitOf(c) === suitOf(lead2) ? st(c) > st(lead2) : suitOf(c) === trumpSuit;
  const search = (turn, lead2, leadPlayer2, alpha, beta) => {
    if (!lead2 && hands[0].length === 0 && hands[1].length === 0) return 0;
    const maximizing = turn === p;
    let best2 = maximizing ? -Infinity : Infinity;
    for (const c of legal(hands[turn], lead2)) {
      const idx = hands[turn].indexOf(c);
      hands[turn].splice(idx, 1);
      let v;
      if (!lead2) v = search(1 - turn, c, turn, alpha, beta);
      else {
        const winner = secondWins(lead2, c) ? turn : leadPlayer2;
        const gain = pts(lead2) + pts(c);
        v = (winner === p ? gain : -gain) + search(winner, null, winner, alpha, beta);
      }
      hands[turn].splice(idx, 0, c);
      if (maximizing) {
        if (v > best2) best2 = v;
        if (best2 > alpha) alpha = best2;
      } else {
        if (v < best2) best2 = v;
        if (best2 < beta) beta = best2;
      }
      if (alpha >= beta) break;
    }
    return best2;
  };
  const lead = s.trick.length ? s.trick[0].card : null;
  const leadPlayer = s.trick.length ? s.trick[0].player : p;
  let bestCard = s.hands[p][0];
  let best = -Infinity;
  for (const c of legal(hands[p], lead)) {
    const idx = hands[p].indexOf(c);
    hands[p].splice(idx, 1);
    let v;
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
function searchCard(s, p, legal, rng) {
  if (hasTrump(s.game) && s.numPlayers === 2 && s.stock.length === 0) return briscolaEndgame(s, p);
  const maxSamples = s.numPlayers === 2 ? 120 : 60;
  const deadline = Date.now() + 250;
  const totals = legal.map(() => 0);
  for (let i = 0; i < maxSamples && (i < 24 || Date.now() < deadline); i++) {
    const world = determinize2(s, p, rng);
    legal.forEach((c, k) => {
      totals[k] += handValue2(rollout2(playCard(world, p, c)), p);
    });
  }
  let best = 0;
  for (let k = 1; k < legal.length; k++) if (totals[k] > totals[best]) best = k;
  return legal[best];
}
function rollout2(s) {
  let st = s;
  let guard = 0;
  while ((st.phase === "playing" || st.phase === "trickDone") && guard++ < 200) {
    if (st.phase === "trickDone") st = resolveTrick(st);
    else st = playCard(st, st.turn, heuristicCard(st, st.turn, legalMoves(st, st.turn), "medium"));
  }
  return st;
}
function handValue2(s, p) {
  const h = s.lastHand;
  if (s.game === "briscola" || s.game === "centocinquantuno") {
    const t = teamOf(s, p);
    return h.points[t] - h.points[1 - t];
  }
  if (s.game === "tresette") {
    const t = teamOf(s, p);
    const v = (team) => h.raw[team] + (h.lastTrickTeam === team ? 3 : 0) + (h.accuse?.[team] ?? 0) * 3;
    return v(t) - v(1 - t);
  }
  const others = h.points.filter((_, i) => i !== p);
  return others.reduce((a, b) => a + b, 0) / others.length - h.points[p] - h.raw[p] / 30;
}
function determinize2(s, p, rng) {
  const seen = /* @__PURE__ */ new Set([...s.hands[p], ...s.trick.map((t) => t.card), ...s.captured.flat()]);
  const trumpInStock = !!s.trump && s.stock.length > 0;
  if (trumpInStock) seen.add(s.trump);
  const pool = [];
  for (const su of SUITS) for (let r = 1; r <= 10; r++) if (!seen.has(makeCard(r, su))) pool.push(makeCard(r, su));
  const forced = /* @__PURE__ */ new Map();
  (s.shown ?? []).forEach((cards, q) => {
    if (q === p) return;
    const known = cards.filter((c) => pool.includes(c));
    if (known.length) forced.set(q, known);
  });
  for (const m of s.marriages ?? []) {
    if (m.player === p) continue;
    for (const c of [`10${m.suit}`, `9${m.suit}`]) {
      if (pool.includes(c)) forced.set(m.player, [...forced.get(m.player) ?? [], c]);
    }
  }
  const others = s.hands.map((_, i) => i).filter((i) => i !== p);
  const stockHidden = trumpInStock ? s.stock.length - 1 : s.stock.length;
  const voids = s.voids ?? [];
  for (let attempt2 = 0; attempt2 < 12; attempt2++) {
    const bag = pool.filter((c) => !others.some((q) => forced.get(q)?.includes(c)));
    shuffleInPlace(bag, rng);
    const hands = s.hands.map((h) => h.slice());
    let ok = true;
    const order = others.slice().sort((a, b) => (voids[b]?.length ?? 0) - (voids[a]?.length ?? 0));
    for (const q of order) {
      const need = s.hands[q].length;
      const mine = (forced.get(q) ?? []).slice(0, need);
      const allowed = (c) => attempt2 >= 10 || !(voids[q] ?? []).includes(suitOf(c));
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
    if (trumpInStock) stock.push(s.trump);
    return { ...s, hands, stock };
  }
  return s;
}
function shuffleInPlace(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}
function tresetteAi(s, p, legal, level) {
  const st = (c) => strength("tresette", c);
  const pts = (c) => cardPoints("tresette", c);
  const unseen = level === "hard" ? unseenCards(s, p) : null;
  const top = (c) => unseen ? isTopOfSuit(s, c, unseen) : c.startsWith("3");
  const hand = s.hands[p];
  if (s.trick.length === 0) {
    const sure = legal.filter(top);
    if (sure.length) return maxBy(sure, (c) => pts(c) * 10 + st(c));
    const len = (c) => hand.filter((h) => suitOf(h) === suitOf(c)).length;
    return by(legal, (c) => -len(c) * 20 + pts(c) * 5 + st(c));
  }
  const ledSuit = suitOf(s.trick[0].card);
  const current = trickWinner(s, s.trick);
  const partnerWinning = teamOf(s, current) === teamOf(s, p);
  const last = s.trick.length === s.numPlayers - 1;
  const winningCard = s.trick.find((t) => t.player === current).card;
  const partnerSafe = partnerWinning && (last || (unseen ? isTopOfSuit(s, winningCard, unseen) : st(winningCard) >= 9));
  const following = suitOf(legal[0]) === ledSuit;
  if (!following) {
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
function perdereAi(s, p, legal, level) {
  const st = (c) => strength("tresette-perdere", c);
  const pts = (c) => cardPoints("tresette-perdere", c);
  const unseen = level === "hard" ? unseenCards(s, p) : null;
  if (s.trick.length === 0) {
    const higherOut = (c) => unseen ? unseen.filter((u) => suitOf(u) === suitOf(c) && st(u) > st(c)).length : 10 - st(c);
    return maxBy(legal, (c) => higherOut(c) * 10 - pts(c) * 4 - st(c));
  }
  const ledSuit = suitOf(s.trick[0].card);
  const following = suitOf(legal[0]) === ledSuit;
  if (!following) {
    return maxBy(legal, (c) => pts(c) * 10 + st(c));
  }
  const under = legal.filter((c) => !beats(s, s.trick, p, c));
  if (under.length) return maxBy(under, (c) => pts(c) * 10 + st(c));
  const last = s.trick.length === s.numPlayers - 1;
  if (last) return maxBy(legal, (c) => st(c) - pts(c) * 3);
  return by(legal, st);
}

// src/features/cards/engine/auto.ts
function createCardState(game, seed, players, level, goal, blackjack, poker) {
  switch (game) {
    case "blackjack":
      return players && players > 1 ? createBlackjackTable(seed, players, level, goal) : createBlackjackGame(seed, level, blackjack);
    case "scopa":
    case "scopone":
    case "scopa-accusa":
      return createScopaGame(game, seed);
    case "scala40":
      return createScala40Game(seed);
    case "burraco":
      return createBurracoGame(seed, players, goal);
    case "uno":
      return createUnoGame(seed, players, goal);
    case "texas":
      return createPokerGame(seed, goal, poker);
    default:
      return createTrickGame(game, seed, players, goal);
  }
}
function currentActor(state) {
  switch (state.kind) {
    case "trick":
      return state.phase === "playing" ? state.turn : -1;
    case "scopa":
      return state.phase === "playing" ? state.turn : -1;
    case "scala40":
    case "burraco":
      return state.phase === "draw" || state.phase === "play" ? state.turn : -1;
    case "uno":
      return state.phase === "playing" ? state.turn : -1;
    case "poker":
      return state.phase === "betting" ? state.turn : -1;
    case "blackjack":
      return state.phase === "betting" || state.phase === "insurance" || state.phase === "playing" ? 0 : -1;
    case "bjtable":
      return state.phase === "playing" ? state.turn : -1;
  }
}
function needsAuto(state, isBot) {
  if (state.kind === "trick" && state.phase === "trickDone") return true;
  if (state.kind === "blackjack") return state.phase === "dealer";
  if (state.kind === "bjtable") return blackjackTableNeedsAuto(state, isBot);
  const a = currentActor(state);
  return a >= 0 && isBot(a);
}
function autoStep(state, level, rng) {
  switch (state.kind) {
    case "trick":
      if (state.phase === "trickDone") return resolveTrick(state);
      if (canAmmontare(state, state.turn) && (level !== "easy" || rng() < 0.5)) return ammontare(state, state.turn);
      if (canSwapSeven(state, state.turn) && strength(state.game, state.trump) > strength(state.game, sevenOfTrump(state))) {
        return swapSeven(state, state.turn);
      }
      {
        const card = chooseTrickCard(state, state.turn, level, rng);
        const signals = signalsFor(state, state.turn, card);
        const signal = ["busso", "volo", "striscio"].find((k) => signals.includes(k));
        return playCard(state, state.turn, card, signal);
      }
    case "scopa":
      return applyScopaMove(state, state.turn, chooseScopaMove(state, state.turn, level, rng));
    case "scala40":
      return state.phase === "draw" ? scala40AiDraw(state, state.turn, level) : scala40AiPlay(state, state.turn, level, rng);
    case "burraco":
      return state.phase === "draw" ? burracoAiDraw(state, state.turn, level) : burracoAiPlay(state, state.turn, level, rng);
    case "uno":
      return unoAct(state, state.turn, chooseArcoAction(state, state.turn, level, rng));
    case "poker":
      try {
        return pokerAct(state, state.turn, choosePokerAction(state, state.turn, level, rng));
      } catch {
        return pokerAct(state, state.turn, { type: "call" });
      }
    case "blackjack":
      return dealerStep(state);
    case "bjtable":
      return blackjackTableAuto(state);
  }
}
function applyMove(state, seat, m) {
  switch (state.kind) {
    case "trick":
      if (m.kind === "swap7") return swapSeven(state, seat);
      if (m.kind === "ammonta") return ammontare(state, seat);
      if (m.kind !== "card") break;
      return playCard(state, seat, m.card, m.signal);
    case "scopa":
      if (m.kind !== "scopa") break;
      return applyScopaMove(state, seat, m.move);
    case "scala40":
      switch (m.kind) {
        case "draw":
          return drawCard(state, seat, m.from);
        case "open":
          return openWith(state, seat, m.groups);
        case "meld":
          return layMeld(state, seat, m.cards);
        case "melds":
          return layMelds(state, seat, m.groups);
        case "attach":
          return attachCard(state, seat, m.card, m.meldId);
        case "discard":
          return discardCard(state, seat, m.card);
        case "undoDraw":
          return undoDiscardDraw(state, seat);
      }
      break;
    case "burraco":
      switch (m.kind) {
        case "draw":
          return burracoDraw(state, seat, m.from);
        case "meld":
          return burracoMeld(state, seat, m.cards);
        case "attach":
          return burracoAttach(state, seat, [m.card], m.meldId);
        case "attachCards":
          return burracoAttach(state, seat, m.cards, m.meldId);
        case "discard":
          return burracoDiscard(state, seat, m.card);
      }
      break;
    case "uno":
      if (m.kind !== "arco") break;
      return unoAct(state, seat, m.action);
    case "poker":
      if (m.kind !== "poker") break;
      return pokerAct(state, seat, m.action);
    case "blackjack":
      if (m.kind !== "blackjack") break;
      return blackjackAct(state, m.action);
    case "bjtable":
      if (m.kind !== "blackjack" || m.action.type === "insurance" || m.action.type === "cashOut") break;
      return blackjackTableAct(state, seat, m.action);
  }
  throw new Error("Mossa non valida per questo gioco");
}
function nextHandOf(state) {
  switch (state.kind) {
    case "scopa":
      return nextScopaHand(state);
    case "trick":
      return nextHand(state);
    case "scala40":
      return nextScala40Hand(state);
    case "burraco":
      return nextBurracoHand(state);
    case "uno":
      return nextUnoHand(state);
    case "poker":
      return nextPokerHand(state);
    case "blackjack":
    case "bjtable":
      return state;
  }
}

// src/features/cards/engine/views.ts
var HIDDEN = "??";
function viewFor(state, seat) {
  const n = state.numPlayers;
  const P = (p) => p < 0 ? p : (p - seat + n) % n;
  const rotPlayers = (arr) => arr.map((_, i) => arr[(i + seat) % n]);
  const rotTeams = (arr) => arr.map((_, i) => arr[(i + seat) % arr.length]);
  const T = (t, teams) => t === null || t < 0 ? t : (t - seat % teams + teams) % teams;
  const hide = (cards) => cards.map(() => HIDDEN);
  const hands = (h) => rotPlayers(h.map((cards, p) => p === seat ? cards : hide(cards)));
  switch (state.kind) {
    case "trick": {
      const s = state;
      const teams = s.scores.length;
      const rotScore = (arr) => arr.length === n ? rotPlayers(arr) : rotTeams(arr);
      return {
        ...s,
        hands: hands(s.hands),
        stock: hide(s.stock),
        captured: rotPlayers(s.captured),
        trick: s.trick.map((t) => ({ ...t, player: P(t.player) })),
        lastTrick: s.lastTrick?.map((t) => ({ ...t, player: P(t.player) })) ?? null,
        lastTrickWinner: s.lastTrickWinner === null ? null : P(s.lastTrickWinner),
        leader: P(s.leader),
        turn: P(s.turn),
        dealer: P(s.dealer),
        scores: rotScore(s.scores),
        handWins: s.handWins && rotScore(s.handWins),
        lastHand: s.lastHand && {
          ...s.lastHand,
          points: rotScore(s.lastHand.points),
          raw: rotScore(s.lastHand.raw),
          accuse: s.lastHand.accuse && rotScore(s.lastHand.accuse),
          lastTrickTeam: teams === n ? P(s.lastHand.lastTrickTeam) : T(s.lastHand.lastTrickTeam, teams),
          cappotto: s.lastHand.cappotto === null ? null : P(s.lastHand.cappotto)
        },
        marriages: s.marriages?.map((m) => ({ ...m, player: P(m.player) })),
        lastMarriages: s.lastMarriages?.map((m) => ({ ...m, player: P(m.player) })),
        lastSwap: s.lastSwap && { ...s.lastSwap, player: P(s.lastSwap.player) },
        lastAmmonto: s.lastAmmonto && { ...s.lastAmmonto, player: P(s.lastAmmonto.player) },
        // gli accusi degli altri si scoprono alla seconda presa
        accusi: s.accusi?.filter((a) => a.player === seat || s.captured.some((c) => c.length > 0)).map((a) => ({ ...a, player: P(a.player) })),
        voids: s.voids && rotPlayers(s.voids),
        // le carte pescate nel Tresette in due sono mostrate a tutti
        lastDraws: s.lastDraws?.map((d) => ({ ...d, player: P(d.player) })) ?? null,
        shown: s.shown && rotPlayers(s.shown),
        seed: 0
      };
    }
    case "scopa": {
      const s = state;
      const h = s.lastHand;
      return {
        ...s,
        hands: hands(s.hands),
        stock: hide(s.stock),
        captured: rotTeams(s.captured),
        scope: rotTeams(s.scope),
        accusi: s.accusi && rotTeams(s.accusi),
        // gli accusi si annunciano senza dire quali carte sono: quelle degli altri restano nascoste
        lastAccusi: (s.lastAccusi ?? []).map((a) => ({
          ...a,
          cards: a.player === seat ? a.cards : [HIDDEN, HIDDEN],
          player: P(a.player)
        })),
        turn: P(s.turn),
        dealer: P(s.dealer),
        lastTaker: s.lastTaker === null ? null : P(s.lastTaker),
        lastMove: s.lastMove && { ...s.lastMove, player: P(s.lastMove.player) },
        lastCapture: s.lastCapture && { ...s.lastCapture, player: P(s.lastCapture.player) },
        scores: rotTeams(s.scores),
        lastHand: h && {
          ...h,
          cards: rotTeams(h.cards),
          denari: rotTeams(h.denari),
          primiera: rotTeams(h.primiera),
          scope: rotTeams(h.scope),
          accusi: h.accusi && rotTeams(h.accusi),
          points: rotTeams(h.points),
          winners: {
            carte: T(h.winners.carte, 2),
            denari: T(h.winners.denari, 2),
            settebello: T(h.winners.settebello, 2),
            primiera: T(h.winners.primiera, 2)
          }
        },
        seed: 0
      };
    }
    case "scala40": {
      const s = state;
      return {
        ...s,
        hands: hands(s.hands),
        stock: hide(s.stock),
        melds: s.melds.map((m) => ({ ...m, owner: P(m.owner) })),
        opened: rotPlayers(s.opened),
        turn: P(s.turn),
        dealer: P(s.dealer),
        scores: rotPlayers(s.scores),
        lastHand: s.lastHand && {
          closer: P(s.lastHand.closer),
          penalties: rotPlayers(s.lastHand.penalties)
        },
        seed: 0
      };
    }
    case "burraco": {
      const s = state;
      const team = (t) => T(t, 2);
      const h = s.lastHand;
      return {
        ...s,
        hands: hands(s.hands),
        stock: hide(s.stock),
        // i pozzetti restano coperti finché qualcuno non li prende
        pozzetti: rotTeams(s.pozzetti.map(hide)),
        pozzettoBy: rotTeams(s.pozzettoBy.map(P)),
        melds: s.melds.map((m) => ({ ...m, team: team(m.team) })),
        turn: P(s.turn),
        dealer: P(s.dealer),
        lastAction: s.lastAction && { ...s.lastAction, player: P(s.lastAction.player) },
        lastTake: s.lastTake && { ...s.lastTake, player: P(s.lastTake.player) },
        scores: rotTeams(s.scores),
        lastHand: h && {
          closer: h.closer < 0 ? h.closer : team(h.closer),
          melded: rotTeams(h.melded),
          burraco: rotTeams(h.burraco),
          bonus: rotTeams(h.bonus),
          inHand: rotTeams(h.inHand),
          pozzetto: rotTeams(h.pozzetto),
          closing: rotTeams(h.closing),
          points: rotTeams(h.points)
        },
        seed: 0
      };
    }
    case "uno": {
      const s = state;
      const e = s.lastEvent;
      const h = s.lastHand;
      return {
        ...s,
        hands: hands(s.hands),
        stock: hide(s.stock),
        // la carta appena pescata la conosce solo chi l'ha pescata
        drawn: s.drawn && s.turn === seat ? s.drawn : s.drawn && HIDDEN,
        called: rotPlayers(s.called),
        exposed: s.exposed === null ? null : P(s.exposed),
        lastPlayer: P(s.lastPlayer),
        lastEvent: e && { ...e, player: P(e.player), target: e.target === void 0 ? void 0 : P(e.target) },
        turn: P(s.turn),
        dealer: P(s.dealer),
        scores: rotPlayers(s.scores),
        lastHand: h && { winner: P(h.winner), left: rotPlayers(h.left), points: rotPlayers(h.points) },
        seed: 0
      };
    }
    case "poker": {
      const s = state;
      const shown = new Set(s.phase !== "betting" ? s.lastHand?.shown.map((x) => x.player) ?? [] : []);
      return {
        ...s,
        players: rotPlayers(
          s.players.map((p, i) => i === seat || shown.has(i) ? p : { ...p, hole: hide(p.hole) })
        ),
        deck: [],
        dealer: P(s.dealer),
        turn: P(s.turn),
        scores: rotPlayers(s.scores),
        lastHand: s.lastHand && {
          ...s.lastHand,
          winners: s.lastHand.winners.map((w) => ({ ...w, player: P(w.player) })),
          shown: s.lastHand.shown.map((x) => ({ ...x, player: P(x.player) }))
        },
        seed: 0
      };
    }
    case "bjtable": {
      return {
        ...state,
        seats: rotPlayers(state.seats),
        scores: rotPlayers(state.scores),
        turn: state.turn < 0 ? -1 : P(state.turn),
        shoe: hide(state.shoe),
        dealer: state.holeHidden ? state.dealer.map((c, i) => i === 1 ? HIDDEN : c) : state.dealer,
        seed: 0
      };
    }
    case "blackjack": {
      return {
        ...state,
        shoe: hide(state.shoe),
        dealer: state.holeHidden ? state.dealer.map((c, i) => i === 1 ? HIDDEN : c) : state.dealer,
        seed: 0
      };
    }
  }
}

// supabase/functions-src/card-game.ts
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: auth } }
    });
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    const [userId, body] = await Promise.all([callerId(userClient, auth), req.json()]);
    if (!userId) return json({ error: "not_authenticated" }, 401);
    const user = { id: userId };
    const roomId = body.room_id;
    const op = body.op;
    const [{ data: roomData }, { data: playersData }, { data: gameData }] = await Promise.all([
      db.from("card_rooms").select("*").eq("id", roomId).maybeSingle(),
      db.from("card_room_players").select("user_id, seat, left_at, profiles(username)").eq("room_id", roomId),
      db.from("card_games").select("*").eq("room_id", roomId).maybeSingle()
    ]);
    const room = roomData;
    if (!room) return json({ error: "room_not_found" }, 404);
    const players = playersData ?? [];
    const me = players.find((p) => p.user_id === user.id);
    if (!me) return json({ error: "not_member" }, 403);
    if (op === "start") {
      if (room.host_id !== user.id) return json({ error: "not_host" }, 403);
      if (room.status !== "lobby") return json({ error: "room_already_started" }, 409);
      const n = room.seats;
      const taken = new Set(players.map((p) => p.seat));
      const bots = Array.from({ length: n }, (_, i) => i).filter((s) => !taken.has(s));
      const seed = Math.floor(Math.random() * 4294967295) >>> 0;
      const state = createCardState(room.game, seed, room.seats, void 0, room.goal ?? void 0, void 0, room.options ?? void 0);
      const row = { state, version: 1, bots, ready: [] };
      const { error } = await db.from("card_games").insert({ room_id: roomId, ...row });
      if (error) return json({ error: "room_already_started" }, 409);
      await db.from("card_rooms").update({ status: "playing", started_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", roomId);
      const views2 = await writeViews(db, room, players, row);
      return json({ ok: true, version: row.version, view: myView(views2, user.id) });
    }
    if (!gameData) return json({ error: "room_not_playing" }, 409);
    const game = gameData;
    let next = null;
    switch (op) {
      case "move": {
        if (me.left_at || game.bots.includes(me.seat)) return json({ error: "player_out" }, 403);
        try {
          next = { ...game, state: applyMove(game.state, me.seat, body.move) };
        } catch (e) {
          return json({ error: e.message }, 400);
        }
        break;
      }
      case "step": {
        if (body.version !== game.version) return json({ ok: true, stale: true });
        if (!needsAuto(game.state, (s) => game.bots.includes(s))) return json({ ok: true, idle: true });
        next = { ...game, state: autoStep(game.state, room.bot_level, Math.random) };
        break;
      }
      case "ready": {
        if (game.state.phase !== "handOver") return json({ ok: true });
        const ready = [.../* @__PURE__ */ new Set([...game.ready, me.seat])];
        const humans = players.filter((p) => !p.left_at && !game.bots.includes(p.seat)).map((p) => p.seat);
        if (humans.every((s) => ready.includes(s))) next = { ...game, state: nextHandOf(game.state), ready: [] };
        else next = { ...game, ready };
        break;
      }
      case "leave": {
        if (me.left_at) return json({ ok: true });
        next = await replaceWithBots(db, room, players, game, [me]);
        break;
      }
      case "idle": {
        if (game.state.phase === "gameOver") return json({ ok: true, idle: true });
        const { data: seen } = await db.from("room_presence").select("user_id, last_seen").eq("room_id", roomId);
        const lastSeen = new Map((seen ?? []).map((s) => [s.user_id, Date.parse(s.last_seen)]));
        const since = Date.parse(room.started_at ?? (/* @__PURE__ */ new Date()).toISOString());
        const now = Date.now();
        const gone = players.filter(
          (p) => !p.left_at && p.user_id !== user.id && now - (lastSeen.get(p.user_id) ?? since) > PRESENCE_TIMEOUT_MS
        );
        if (!gone.length) return json({ ok: true, idle: true });
        next = await replaceWithBots(db, room, players, game, gone);
        break;
      }
      default:
        return json({ error: "unknown_op" }, 400);
    }
    next = { ...next, version: game.version + 1 };
    const { data: saved } = await db.from("card_games").update({ state: next.state, version: next.version, bots: next.bots, ready: next.ready, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("room_id", roomId).eq("version", game.version).select("version");
    if (!saved || saved.length === 0) return json({ error: "conflict" }, 409);
    const finishing = next.state.phase === "gameOver" && room.status !== "finished" ? db.from("card_rooms").update({ status: "finished", finished_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", roomId) : null;
    const [, views] = await Promise.all([finishing, writeViews(db, room, players, next)]);
    return json({ ok: true, version: next.version, view: myView(views, user.id) });
  } catch (e) {
    return json({ error: e.message ?? String(e) }, 500);
  }
});
var PRESENCE_TIMEOUT_MS = 9e4;
async function replaceWithBots(db, room, players, game, gone) {
  const at = (/* @__PURE__ */ new Date()).toISOString();
  const ids = gone.map((p) => p.user_id);
  await db.from("card_room_players").update({ left_at: at }).eq("room_id", room.id).in("user_id", ids);
  await db.from("card_views").delete().eq("room_id", room.id).in("user_id", ids);
  for (const p of gone) p.left_at = at;
  const seats = gone.map((p) => p.seat);
  const bots = [.../* @__PURE__ */ new Set([...game.bots, ...seats])];
  const ready = game.ready.filter((s) => !seats.includes(s));
  if (players.every((p) => p.left_at)) {
    await db.from("card_rooms").update({ status: "finished", finished_at: at }).eq("id", room.id);
  }
  const humans = players.filter((p) => !p.left_at && !bots.includes(p.seat)).map((p) => p.seat);
  if (game.state.phase === "handOver" && humans.length > 0 && humans.every((s) => ready.includes(s))) {
    return { ...game, bots, ready: [], state: nextHandOf(game.state) };
  }
  return { ...game, bots, ready };
}
async function callerId(userClient, auth) {
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  if (typeof userClient.auth.getClaims === "function") {
    const { data: data2, error } = await userClient.auth.getClaims(token);
    if (!error && typeof data2?.claims?.sub === "string") return data2.claims.sub;
    if (!error) return null;
  }
  const { data } = await userClient.auth.getUser(token);
  return data?.user?.id ?? null;
}
function myView(rows, userId) {
  const r = rows.find((x) => x.user_id === userId);
  return r ? { seat: r.seat, view: r.view, meta: r.meta, version: r.version } : void 0;
}
async function writeViews(db, room, players, row) {
  const n = row.state.numPlayers;
  let botNo = 0;
  const names = Array.from({ length: n }, (_, s) => {
    const p = players.find((x) => x.seat === s);
    if (p && !p.left_at) return p.profiles?.username ?? "Giocatore";
    if (p) return `Bot (${p.profiles?.username ?? "Giocatore"})`;
    return `Bot ${++botNo}`;
  });
  const rows = players.filter((p) => !p.left_at).map((p) => ({
    room_id: room.id,
    user_id: p.user_id,
    seat: p.seat,
    view: viewFor(row.state, p.seat),
    meta: { names, bots: row.bots, ready: row.ready, game: room.game },
    version: row.version,
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  }));
  if (!rows.length) return rows;
  const { error } = await db.from("card_views").upsert(rows);
  if (error) {
    console.error("card_views", error.message);
    return [];
  }
  return rows;
}
