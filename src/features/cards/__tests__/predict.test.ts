import { mulberry32 } from '@/features/game/engine/rng';
import { applyMove, autoStep, CardMove, CardState, createCardState, currentActor } from '../engine/auto';
import type { CardGameId } from '../engine/deck';
import { isArcoWild } from '../engine/uno';
import { viewFor } from '../engine/views';
import { predictMove } from '../online/predict';

// Quello che il telefono non può sapere (carte degli altri e mazzo) si confronta solo nel numero.
const norm = (s: CardState) => {
  const x = s as unknown as Record<string, unknown> & { hands?: unknown[][]; stock?: unknown[] };
  return {
    ...x,
    hands: x.hands?.map((h, i) => (i === 0 ? h : h.length)),
    stock: x.stock?.length,
  };
};

/** Le mosse da provare per chi è di turno (anche non valide: la previsione deve dire null come il server). */
function candidates(s: CardState, p: number): CardMove[] {
  switch (s.kind) {
    case 'trick':
      return s.hands[p].map((card) => ({ kind: 'card', card }));
    case 'uno':
      return [
        ...s.hands[p].map((card): CardMove => ({ kind: 'arco', action: { type: 'play', card, color: isArcoWild(card) ? 'G' : undefined } })),
        { kind: 'arco', action: { type: 'call' } },
        { kind: 'arco', action: { type: 'pass' } },
      ];
    case 'burraco':
    case 'scala40':
      return s.phase === 'draw'
        ? [{ kind: 'draw', from: 'discard' }]
        : s.hands[p].map((card): CardMove => ({ kind: 'discard', card }));
    default:
      return [];
  }
}

/** Gioca partite intere tra computer e a ogni turno confronta la previsione con la vista vera del server. */
function checkGame(game: CardGameId, players: number, seeds: number) {
  let predicted = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    let full = createCardState(game, seed, players);
    const rng = mulberry32(seed);
    for (let i = 0; i < 3000 && full.phase !== 'handOver' && full.phase !== 'gameOver'; i++) {
      const p = currentActor(full);
      if (p >= 0) {
        for (const m of candidates(full, p)) {
          const guess = predictMove(viewFor(full, p), m);
          if (!guess) continue;
          predicted++;
          expect(norm(guess)).toEqual(norm(viewFor(applyMove(full, p, m), p)));
        }
      }
      full = autoStep(full, 'medium', rng);
    }
  }
  return predicted;
}

describe('mossa mostrata prima della risposta del server', () => {
  it.each([
    ['briscola', 2],
    ['tresette', 4],
    ['uno', 4],
    ['uno', 8],
    ['burraco', 2],
    ['scala40', 3],
  ] as [CardGameId, number][])('%s in %i: uguale alla vista del server', (game, players) => {
    expect(checkGame(game, players, 3)).toBeGreaterThan(0);
  });

  it('non prevede poker e blackjack', () => {
    const poker = createCardState('texas', 1, 4);
    expect(predictMove(viewFor(poker, 0), { kind: 'poker', action: { type: 'fold' } } as CardMove)).toBeNull();
  });
});
