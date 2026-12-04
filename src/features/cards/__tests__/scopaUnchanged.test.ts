/**
 * Scopa e Scopone non cambiano con le regole nuove degli accusi della Scopa accusa: le stesse partite tra computer
 * (stessi semi, tutti i livelli) devono avere esattamente le stesse mosse e gli stessi punteggi di prima.
 * Le impronte sono state calcolate con il motore di prima (main, commit 39134cf).
 * Date.now è fermo così il livello difficile fa sempre lo stesso numero di simulazioni.
 */
import { mulberry32 } from '@/features/game/engine/rng';
import { AI_LEVELS } from '../engine/deck';
import { applyScopaMove, createScopaGame, nextScopaHand, ScopaState } from '../engine/scopa';
import { chooseScopaMove } from '../engine/scopaAi';

function fingerprint(game: 'scopa' | 'scopone', seed: number, level: (typeof AI_LEVELS)[number]): string {
  let s: ScopaState = createScopaGame(game, seed);
  const rng = mulberry32(seed * 31 + 7);
  let h = 5381;
  const mix = (str: string) => {
    for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  };
  let moves = 0;
  while (s.phase !== 'gameOver' && moves < 2000) {
    if (s.phase === 'handOver') {
      mix(`|${s.lastHand!.points.join(',')}|`);
      s = nextScopaHand(s);
      continue;
    }
    const m = chooseScopaMove(s, s.turn, level, rng);
    mix(`${s.turn}:${m.card}>${m.take.join('.')};`);
    s = applyScopaMove(s, s.turn, m);
    moves++;
  }
  return `${s.scores.join('-')}#${moves}#${h.toString(16)}`;
}

const CASES: { game: 'scopa' | 'scopone'; seed: number; level: (typeof AI_LEVELS)[number] }[] = [];
for (const game of ['scopa', 'scopone'] as const)
  for (const level of AI_LEVELS) for (const seed of level === 'hard' ? [1] : [1, 2, 3]) CASES.push({ game, seed, level });

const EXPECTED: Record<string, string> = {
  'scopa-easy-1': '10-12#144#344b4a48',
  'scopa-easy-2': '7-12#180#99c4210f',
  'scopa-easy-3': '9-11#144#46bf5047',
  'scopa-medium-1': '3-14#144#86952ddb',
  'scopa-medium-2': '11-8#180#db3fdf0f',
  'scopa-medium-3': '9-13#216#4e094e19',
  'scopa-hard-1': '5-14#144#de5687c0',
  'scopone-easy-1': '0-15#40#e67d41e6',
  'scopone-easy-2': '8-13#80#7d8d9477',
  'scopone-easy-3': '9-14#80#2db21a8c',
  'scopone-medium-1': '7-11#160#c1892a38',
  'scopone-medium-2': '16-3#120#852961ab',
  'scopone-medium-3': '7-15#160#6fc90413',
  'scopone-hard-1': '2-12#80#1927eb1f',
};

describe('Scopa e Scopone invariati', () => {
  beforeAll(() => {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
  });
  afterAll(() => jest.restoreAllMocks());

  it.each(CASES)('$game, livello $level, seme $seed', ({ game, seed, level }) => {
    const fp = fingerprint(game, seed, level);
    if (process.env.PRINT_SCOPA_FP) console.log(`'${game}-${level}-${seed}': '${fp}',`);
    expect(fp).toBe(EXPECTED[`${game}-${level}-${seed}`]);
  });
});
