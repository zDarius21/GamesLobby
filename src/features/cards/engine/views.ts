/**
 * Vista di una partita per un giocatore online: i posti sono ruotati in modo che lui sia sempre
 * il posto 0 (come contro il computer) e le carte che non deve vedere sono nascoste ("??").
 */
import type { CardState } from './auto';
import type { ArcobalenoState } from './arcobaleno';
import type { BurracoState } from './burraco';
import type { PokerState } from './poker';
import type { Scala40State } from './scala40';
import type { ScopaState } from './scopa';
import type { TrickState } from './trick';

export const HIDDEN = '??';

export function viewFor(state: CardState, seat: number): CardState {
  const n = state.numPlayers;
  const P = (p: number) => (p < 0 ? p : (p - seat + n) % n); // posto assoluto → relativo
  const rotPlayers = <T,>(arr: T[]) => arr.map((_, i) => arr[(i + seat) % n]);
  const rotTeams = <T,>(arr: T[]) => arr.map((_, i) => arr[(i + seat) % arr.length]);
  const T = (t: number | null, teams: number) => (t === null || t < 0 ? t : (t - (seat % teams) + teams) % teams);
  const hide = (cards: string[]) => cards.map(() => HIDDEN);
  const hands = (h: string[][]) => rotPlayers(h.map((cards, p) => (p === seat ? cards : hide(cards))));

  switch (state.kind) {
    case 'trick': {
      const s: TrickState = state;
      const teams = s.scores.length;
      const rotScore = <X,>(arr: X[]) => (arr.length === n ? rotPlayers(arr) : rotTeams(arr));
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
          lastTrickTeam: teams === n ? P(s.lastHand.lastTrickTeam) : T(s.lastHand.lastTrickTeam, teams)!,
          cappotto: s.lastHand.cappotto === null ? null : P(s.lastHand.cappotto),
        },
        marriages: s.marriages?.map((m) => ({ ...m, player: P(m.player) })),
        lastMarriages: s.lastMarriages?.map((m) => ({ ...m, player: P(m.player) })),
        lastSwap: s.lastSwap && { ...s.lastSwap, player: P(s.lastSwap.player) },
        lastAmmonto: s.lastAmmonto && { ...s.lastAmmonto, player: P(s.lastAmmonto.player) },
        // gli accusi degli altri si scoprono alla seconda presa
        accusi: s.accusi
          ?.filter((a) => a.player === seat || s.captured.some((c) => c.length > 0))
          .map((a) => ({ ...a, player: P(a.player) })),
        voids: s.voids && rotPlayers(s.voids),
        // le carte pescate nel Tresette in due sono mostrate a tutti
        lastDraws: s.lastDraws?.map((d) => ({ ...d, player: P(d.player) })) ?? null,
        shown: s.shown && rotPlayers(s.shown),
        seed: 0,
      };
    }
    case 'scopa': {
      const s: ScopaState = state;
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
          cards: a.player === seat ? a.cards : ([HIDDEN, HIDDEN] as [string, string]),
          player: P(a.player),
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
            settebello: T(h.winners.settebello, 2)!,
            primiera: T(h.winners.primiera, 2),
          },
        },
        seed: 0,
      };
    }
    case 'scala40': {
      const s: Scala40State = state;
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
          penalties: rotPlayers(s.lastHand.penalties),
        },
        seed: 0,
      };
    }
    case 'burraco': {
      const s: BurracoState = state;
      const team = (t: number) => T(t, 2)!;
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
          points: rotTeams(h.points),
        },
        seed: 0,
      };
    }
    case 'arcobaleno': {
      const s: ArcobalenoState = state;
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
        lastEvent: e && { ...e, player: P(e.player), target: e.target === undefined ? undefined : P(e.target) },
        turn: P(s.turn),
        dealer: P(s.dealer),
        scores: rotPlayers(s.scores),
        lastHand: h && { winner: P(h.winner), left: rotPlayers(h.left), points: rotPlayers(h.points) },
        seed: 0,
      };
    }
    case 'poker': {
      const s: PokerState = state;
      const shown = new Set(s.phase !== 'betting' ? (s.lastHand?.shown.map((x) => x.player) ?? []) : []);
      return {
        ...s,
        players: rotPlayers(
          s.players.map((p, i) => (i === seat || shown.has(i) ? p : { ...p, hole: hide(p.hole) })),
        ),
        deck: [],
        dealer: P(s.dealer),
        turn: P(s.turn),
        scores: rotPlayers(s.scores),
        lastHand: s.lastHand && {
          ...s.lastHand,
          winners: s.lastHand.winners.map((w) => ({ ...w, player: P(w.player) })),
          shown: s.lastHand.shown.map((x) => ({ ...x, player: P(x.player) })),
        },
        seed: 0,
      };
    }
    case 'bjtable': {
      // Tavolo online: le carte dei giocatori sono scoperte; si nascondono il sabot e la carta coperta del banco.
      return {
        ...state,
        seats: rotPlayers(state.seats),
        scores: rotPlayers(state.scores),
        turn: state.turn < 0 ? -1 : P(state.turn),
        shoe: hide(state.shoe),
        dealer: state.holeHidden ? state.dealer.map((c, i) => (i === 1 ? HIDDEN : c)) : state.dealer,
        seed: 0,
      };
    }
    case 'blackjack': {
      // Solo contro il banco: si nascondono il sabot e la carta coperta.
      return {
        ...state,
        shoe: hide(state.shoe),
        dealer: state.holeHidden ? state.dealer.map((c, i) => (i === 1 ? HIDDEN : c)) : state.dealer,
        seed: 0,
      };
    }
  }
}

/** Ruota una lista per posto (es. i nomi) dal punto di vista di `seat`. */
export function rotateForSeat<T>(arr: T[], seat: number): T[] {
  return arr.map((_, i) => arr[(i + seat) % arr.length]);
}
