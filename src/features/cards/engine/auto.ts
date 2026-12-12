/**
 * Funzioni comuni a tutti i giochi di carte, usate sia dall'app (partite contro il computer)
 * sia dal server (partite online). Nessuna dipendenza da React Native.
 */
import type { Rng } from '@/features/game/engine/rng';
import {
  ARCO_GOALS,
  ArcoAction,
  arcobalenoAct,
  arcobalenoOutcome,
  ArcobalenoState,
  createArcobalenoGame,
  nextArcobalenoHand,
} from './arcobaleno';
import { chooseArcoAction } from './arcobalenoAi';
import { BjAction, blackjackAct, blackjackOutcome, BjOptions, BlackjackState, createBlackjackGame, dealerStep } from './blackjack';
import {
  BJ_TABLE_GOALS,
  blackjackTableAct,
  blackjackTableAuto,
  blackjackTableNeedsAuto,
  blackjackTableOutcome,
  BlackjackTableState,
  createBlackjackTable,
} from './blackjackTable';
import {
  BURRACO_GOALS,
  burracoAttach,
  burracoDiscard,
  burracoDraw,
  burracoMeld,
  burracoOutcome,
  BurracoState,
  createBurracoGame,
  nextBurracoHand,
} from './burraco';
import { burracoAiDraw, burracoAiPlay } from './burracoAi';
import type { AiLevel, Card, CardGameId } from './deck';
import type { FCard } from './french';
import {
  createPokerGame,
  fmtPokerChips,
  nextPokerHand,
  POKER_START_OPTIONS,
  PokerAction,
  pokerAct,
  PokerOptions,
  pokerOutcome,
  PokerState,
  START_CHIPS,
} from './poker';
import { choosePokerAction } from './pokerAi';
import {
  attachCard,
  createScala40Game,
  discardCard,
  drawCard,
  layMeld,
  layMelds,
  nextScala40Hand,
  openWith,
  scala40Outcome,
  Scala40State,
  undoDiscardDraw,
} from './scala40';
import { scala40AiDraw, scala40AiPlay } from './scala40Ai';
import { applyScopaMove, createScopaGame, nextScopaHand, ScopaMove, scopaOutcome, ScopaState } from './scopa';
import { chooseScopaMove } from './scopaAi';
import {
  ammontare,
  canAmmontare,
  canSwapSeven,
  createTrickGame,
  nextHand,
  playCard,
  resolveTrick,
  sevenOfTrump,
  strength,
  swapSeven,
  isBriscolaMatch,
  trickGoalOptions,
  trickOutcome,
  trickPlayerOptions,
  signalsFor,
  TresetteSignal,
  TrickState,
} from './trick';
import { chooseTrickCard } from './trickAi';

export type CardState =
  | TrickState
  | ScopaState
  | Scala40State
  | BurracoState
  | ArcobalenoState
  | PokerState
  | BlackjackState
  | BlackjackTableState;
export type Outcome = 'won' | 'lost' | 'draw';

/** Mossa di un giocatore, indipendente dal posto a tavola. */
export type CardMove =
  /** `signal`: Tresette a coppie, segnale al compagno di chi apre la presa. */
  | { kind: 'card'; card: Card; signal?: TresetteSignal }
  /** 151: scambia il 7 di briscola con la briscola scoperta. */
  | { kind: 'swap7' }
  /** Tresette in due: rimischia e ridà le carte (mano con al massimo 1 punto e ⅓). */
  | { kind: 'ammonta' }
  | { kind: 'scopa'; move: ScopaMove }
  | { kind: 'draw'; from: 'stock' | 'discard' }
  | { kind: 'open'; groups: FCard[][] }
  | { kind: 'meld'; cards: FCard[] }
  /** Scala 40: più combinazioni calate insieme. */
  | { kind: 'melds'; groups: FCard[][] }
  | { kind: 'attach'; card: FCard; meldId: number }
  /** Burraco: attacca una o più carte a una combinazione della squadra. */
  | { kind: 'attachCards'; cards: FCard[]; meldId: number }
  | { kind: 'discard'; card: FCard }
  | { kind: 'undoDraw' }
  | { kind: 'poker'; action: PokerAction }
  | { kind: 'blackjack'; action: BjAction }
  /** Arcobaleno: gioca, pesca, passa, «Ultima!», segnala chi non l'ha detto. */
  | { kind: 'arco'; action: ArcoAction };

/** Numero di giocatori predefinito per gioco. */
export const PLAYERS: Record<CardGameId, number> = {
  briscola: 2,
  centocinquantuno: 2,
  scopa: 2,
  'scopa-accusa': 2,
  scopone: 4,
  tresette: 4,
  'tresette-perdere': 4,
  scala40: 2,
  burraco: 2,
  arcobaleno: 4,
  texas: 4,
  blackjack: 1,
};

/** Giochi che si possono fare online: tutti (il Blackjack online è un tavolo da 2 a 4 posti contro il banco). */
export const hasOnline = (_game: CardGameId) => true;

/**
 * Posti possibili nelle stanze online, il primo è quello proposto (il Blackjack da soli è a un posto, online da 2 a
 * 4; l'Arcobaleno online arriva a 8 giocatori).
 */
export function onlinePlayerOptions(game: CardGameId): number[] {
  if (game === 'blackjack') return [2, 3, 4];
  if (game === 'arcobaleno') return [4, 2, 3, 5, 6, 7, 8];
  return playerOptions(game);
}

/** Lunghezze di partita a scelta nelle stanze online (Blackjack: fiches da raggiungere partendo da 1000). */
export function onlineGoalOptions(game: CardGameId): { value: number; label: string }[] {
  if (game === 'blackjack') return BJ_TABLE_GOALS.map((g) => ({ value: g, label: `A ${g.toLocaleString('it-IT')}` }));
  return goalOptions(game);
}

/** Numeri di giocatori possibili per gioco (il primo è quello predefinito). */
export function playerOptions(game: CardGameId): number[] {
  switch (game) {
    case 'briscola':
    case 'centocinquantuno':
    case 'tresette':
    case 'tresette-perdere':
      return trickPlayerOptions(game);
    case 'burraco':
      return [2, 4];
    case 'arcobaleno':
      return [4, 3, 2];
    default:
      return [PLAYERS[game]];
  }
}

/** Lunghezze di partita a scelta per gioco (vuoto se non si sceglie; vedi `defaultGoal` per quella predefinita). */
export function goalOptions(game: CardGameId): { value: number; label: string }[] {
  switch (game) {
    case 'briscola':
    case 'tresette':
    case 'tresette-perdere':
      return trickGoalOptions(game);
    case 'burraco':
      return BURRACO_GOALS.map((g) => ({ value: g, label: `A ${g}` }));
    case 'arcobaleno':
      return ARCO_GOALS.map((g) => ({ value: g, label: `A ${g}` }));
    case 'texas':
      // nel poker si sceglie con quante fiches parte ciascuno
      return POKER_START_OPTIONS.map((v) => ({ value: v, label: fmtPokerChips(v) }));
    default:
      return [];
  }
}

/** Scelta proposta all'inizio tra le `goalOptions` (nel poker 1000 fiches, altrimenti la prima). */
export function defaultGoal(options: { value: number }[], game: CardGameId): number | undefined {
  if (game === 'texas') return START_CHIPS;
  return options[0]?.value;
}

/** Lunghezza scelta per una partita (da mostrare), o null. */
export function goalLabel(state: CardState): string | null {
  if (state.kind === 'poker') return `${fmtPokerChips(state.startChips ?? START_CHIPS)} fiches a testa`;
  if (state.kind === 'burraco' || state.kind === 'arcobaleno') return `a ${state.target}`;
  if (state.kind !== 'trick') return null;
  if (state.game === 'briscola') return isBriscolaMatch(state) ? `${state.matchWins} su ${state.matchWins! * 2 - 1}` : null;
  return null;
}

/**
 * Punteggio della partita da mostrare e registrare: nella Briscola a più smazzate le smazzate vinte,
 * altrimenti i punti.
 */
export function matchScores(state: CardState): number[] {
  if (state.kind === 'trick' && isBriscolaMatch(state)) return state.handWins ?? state.scores.map(() => 0);
  return state.scores;
}

/**
 * `level`: per il Blackjack sceglie le regole del tavolo (per gli altri giochi conta solo per il computer).
 * `goal`: lunghezza della partita (vedi `goalOptions`); nel poker le fiches iniziali.
 * `blackjack`: fiches iniziali e obiettivo del Blackjack.
 * `poker`: bui iniziali, aumento e ogni quante mani salgono (Texas Hold'em).
 */
export function createCardState(
  game: CardGameId,
  seed: number,
  players?: number,
  level?: AiLevel,
  goal?: number,
  blackjack?: BjOptions,
  poker?: PokerOptions,
): CardState {
  switch (game) {
    case 'blackjack':
      // online (più posti) il tavolo condiviso; da soli contro il banco
      return players && players > 1 ? createBlackjackTable(seed, players, level, goal) : createBlackjackGame(seed, level, blackjack);
    case 'scopa':
    case 'scopone':
    case 'scopa-accusa':
      return createScopaGame(game, seed);
    case 'scala40':
      return createScala40Game(seed);
    case 'burraco':
      return createBurracoGame(seed, players, goal);
    case 'arcobaleno':
      return createArcobalenoGame(seed, players, goal);
    case 'texas':
      return createPokerGame(seed, goal, poker);
    default:
      return createTrickGame(game, seed, players, goal);
  }
}

export function outcomeFor(state: CardState): Outcome {
  switch (state.kind) {
    case 'scopa':
      return scopaOutcome(state);
    case 'trick':
      return trickOutcome(state);
    case 'scala40':
      return scala40Outcome(state);
    case 'burraco':
      return burracoOutcome(state);
    case 'arcobaleno':
      return arcobalenoOutcome(state);
    case 'poker':
      return pokerOutcome(state);
    case 'blackjack':
      return blackjackOutcome(state);
    case 'bjtable':
      return blackjackTableOutcome(state);
  }
}

/** Di chi è il turno (-1: nessuno, es. presa da chiudere o fine smazzata). */
export function currentActor(state: CardState): number {
  switch (state.kind) {
    case 'trick':
      return state.phase === 'playing' ? state.turn : -1;
    case 'scopa':
      return state.phase === 'playing' ? state.turn : -1;
    case 'scala40':
    case 'burraco':
      return state.phase === 'draw' || state.phase === 'play' ? state.turn : -1;
    case 'arcobaleno':
      return state.phase === 'playing' ? state.turn : -1;
    case 'poker':
      return state.phase === 'betting' ? state.turn : -1;
    case 'blackjack':
      return state.phase === 'betting' || state.phase === 'insurance' || state.phase === 'playing' ? 0 : -1;
    case 'bjtable':
      return state.phase === 'playing' ? state.turn : -1;
  }
}

/** Serve un passo automatico? (presa da chiudere, o turno di un giocatore automatico). */
export function needsAuto(state: CardState, isBot: (seat: number) => boolean): boolean {
  if (state.kind === 'trick' && state.phase === 'trickDone') return true;
  if (state.kind === 'blackjack') return state.phase === 'dealer'; // il banco pesca da solo
  if (state.kind === 'bjtable') return blackjackTableNeedsAuto(state, isBot);
  const a = currentActor(state);
  return a >= 0 && isBot(a);
}

/** Esegue un passo automatico. */
export function autoStep(state: CardState, level: AiLevel, rng: Rng): CardState {
  switch (state.kind) {
    case 'trick':
      if (state.phase === 'trickDone') return resolveTrick(state);
      // Tresette in due: con una mano scarsa il computer ammonta (al livello Facile una volta su due).
      if (canAmmontare(state, state.turn) && (level !== 'easy' || rng() < 0.5)) return ammontare(state, state.turn);
      // 151: il computer scambia il 7 quando la briscola scoperta è più forte (asso, tre, figure).
      if (canSwapSeven(state, state.turn) && strength(state.game, state.trump!) > strength(state.game, sevenOfTrump(state)!)) {
        return swapSeven(state, state.turn);
      }
      {
        const card = chooseTrickCard(state, state.turn, level, rng);
        // Tresette a coppie: il computer dà il segnale che le sue carte permettono (busso, poi volo, poi striscio).
        const signals = signalsFor(state, state.turn, card);
        const signal = (['busso', 'volo', 'striscio'] as const).find((k) => signals.includes(k));
        return playCard(state, state.turn, card, signal);
      }
    case 'scopa':
      return applyScopaMove(state, state.turn, chooseScopaMove(state, state.turn, level, rng));
    case 'scala40':
      return state.phase === 'draw'
        ? scala40AiDraw(state, state.turn, level)
        : scala40AiPlay(state, state.turn, level, rng);
    case 'burraco':
      return state.phase === 'draw'
        ? burracoAiDraw(state, state.turn, level)
        : burracoAiPlay(state, state.turn, level, rng);
    case 'arcobaleno':
      return arcobalenoAct(state, state.turn, chooseArcoAction(state, state.turn, level, rng));
    case 'poker':
      try {
        return pokerAct(state, state.turn, choosePokerAction(state, state.turn, level, rng));
      } catch {
        return pokerAct(state, state.turn, { type: 'call' });
      }
    case 'blackjack':
      return dealerStep(state);
    case 'bjtable':
      // si chiama solo se needsAuto lo chiede: muove il banco o il computer a cui tocca
      return blackjackTableAuto(state);
  }
}

/** Applica la mossa di un giocatore (lancia un errore se non è valida). */
export function applyMove(state: CardState, seat: number, m: CardMove): CardState {
  switch (state.kind) {
    case 'trick':
      if (m.kind === 'swap7') return swapSeven(state, seat);
      if (m.kind === 'ammonta') return ammontare(state, seat);
      if (m.kind !== 'card') break;
      return playCard(state, seat, m.card, m.signal);
    case 'scopa':
      if (m.kind !== 'scopa') break;
      return applyScopaMove(state, seat, m.move);
    case 'scala40':
      switch (m.kind) {
        case 'draw':
          return drawCard(state, seat, m.from);
        case 'open':
          return openWith(state, seat, m.groups);
        case 'meld':
          return layMeld(state, seat, m.cards);
        case 'melds':
          return layMelds(state, seat, m.groups);
        case 'attach':
          return attachCard(state, seat, m.card, m.meldId);
        case 'discard':
          return discardCard(state, seat, m.card);
        case 'undoDraw':
          return undoDiscardDraw(state, seat);
      }
      break;
    case 'burraco':
      switch (m.kind) {
        case 'draw':
          return burracoDraw(state, seat, m.from);
        case 'meld':
          return burracoMeld(state, seat, m.cards);
        case 'attach':
          return burracoAttach(state, seat, [m.card], m.meldId);
        case 'attachCards':
          return burracoAttach(state, seat, m.cards, m.meldId);
        case 'discard':
          return burracoDiscard(state, seat, m.card);
      }
      break;
    case 'arcobaleno':
      if (m.kind !== 'arco') break;
      return arcobalenoAct(state, seat, m.action);
    case 'poker':
      if (m.kind !== 'poker') break;
      return pokerAct(state, seat, m.action);
    case 'blackjack':
      if (m.kind !== 'blackjack') break;
      return blackjackAct(state, m.action);
    case 'bjtable':
      if (m.kind !== 'blackjack' || m.action.type === 'insurance' || m.action.type === 'cashOut') break;
      return blackjackTableAct(state, seat, m.action);
  }
  throw new Error('Mossa non valida per questo gioco');
}

export function nextHandOf(state: CardState): CardState {
  switch (state.kind) {
    case 'scopa':
      return nextScopaHand(state);
    case 'trick':
      return nextHand(state);
    case 'scala40':
      return nextScala40Hand(state);
    case 'burraco':
      return nextBurracoHand(state);
    case 'arcobaleno':
      return nextArcobalenoHand(state);
    case 'poker':
      return nextPokerHand(state);
    case 'blackjack':
    case 'bjtable':
      return state; // le mani si susseguono puntando di nuovo
  }
}
