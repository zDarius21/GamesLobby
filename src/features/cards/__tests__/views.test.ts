import { mulberry32 } from '@/features/game/engine/rng';
import { autoStep, createCardState, hasOnline, needsAuto, PLAYERS } from '../engine/auto';
import { CardGameId } from '../engine/deck';
import { HIDDEN, viewFor } from '../engine/views';

// il Blackjack non si gioca online (ha un suo test più sotto)
const GAMES = (Object.keys(PLAYERS) as CardGameId[]).filter(hasOnline);

describe('viste online', () => {
  it.each(GAMES)('%s: ognuno vede solo le sue carte ed è sempre il posto 0', (game) => {
    let s = createCardState(game, 7);
    const rng = mulberry32(3);
    for (let k = 0; k < 40 && s.phase !== 'gameOver'; k++) {
      for (let seat = 0; seat < s.numPlayers; seat++) {
        const v = viewFor(s, seat);
        const json = JSON.stringify(v);
        if (v.kind === 'blackjack' || s.kind === 'blackjack' || v.kind === 'bjtable' || s.kind === 'bjtable') continue;
        if (v.kind === 'poker') {
          expect(v.players[0].hole).toEqual(s.kind === 'poker' ? s.players[seat].hole : []);
          if (s.kind === 'poker' && s.phase === 'betting') {
            for (let o = 1; o < s.numPlayers; o++) expect(v.players[o].hole.every((c) => c === HIDDEN)).toBe(true);
          }
          expect(v.deck).toEqual([]);
        } else {
          const real = (s as any).hands as string[][];
          expect(v.hands[0]).toEqual(real[seat]);
          for (let o = 1; o < s.numPlayers; o++) {
            expect(v.hands[o].length).toBe(real[(seat + o) % s.numPlayers].length);
            expect(v.hands[o].every((c) => c === HIDDEN)).toBe(true);
          }
          // nessuna carta di un avversario compare nella vista
          for (let o = 0; o < s.numPlayers; o++) {
            if (o === seat) continue;
            for (const c of real[o]) if (!JSON.stringify((v as any).table ?? []).includes(c)) expect(json.includes(`"${c}"`) && !isPublic(v, c)).toBe(false);
          }
        }
        if ('turn' in s && s.turn >= 0) expect(v.turn).toBe((s.turn - seat + s.numPlayers) % s.numPlayers);
      }
      if (needsAuto(s, () => true)) s = autoStep(s, 'medium', rng);
      else if (s.phase === 'handOver') break;
    }
  });
});

/** Carte visibili a tutti (tavolo, prese, scarti, combinazioni, briscola, ultima mossa). */
function isPublic(v: any, c: string): boolean {
  const pub = JSON.stringify([v.table, v.captured, v.trick, v.lastTrick, v.trump, v.discard, v.melds, v.lastMove, v.board, v.lastHand, v.lastAccusi, v.mustUse, v.lastTake]);
  return pub.includes(`"${c}"`);
}
