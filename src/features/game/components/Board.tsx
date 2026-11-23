import { useMemo } from 'react';
import { useGameStore } from '../store/gameStore';
import { BoardView } from './BoardView';

/** Griglia della partita in singolo, collegata allo store. */
export function Board() {
  const session = useGameStore((s) => s.session);
  const selected = useGameStore((s) => s.selected);
  const select = useGameStore((s) => s.select);

  const board = session?.board;
  const derived = useMemo(() => {
    if (!board) return null;
    const b = board;
    return {
      given: b.puzzle.map((v) => v !== 0),
      wrong: b.values.map((v, i) => v !== 0 && v !== b.solution[i]),
      hinted: b.values.map((_, i) => b.hinted.includes(i)),
    };
  }, [board]);

  if (!session || !derived) return null;
  return (
    <BoardView
      values={session.board.values}
      notes={session.board.notes}
      given={derived.given}
      wrong={derived.wrong}
      hinted={derived.hinted}
      selected={selected}
      onSelect={select}
    />
  );
}
