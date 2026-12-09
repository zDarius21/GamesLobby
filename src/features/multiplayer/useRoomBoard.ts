import { useCallback, useMemo } from 'react';
import { useValidatedBoard } from '@/features/game/hooks/useValidatedBoard';
import { CELLS, stringToGrid } from '@/features/game/engine/types';
import { mpErrorMessage, submitMove } from './api';
import { coopGrid } from './logic';
import type { RoomState } from './types';

/** Griglia di una partita multiplayer (Gara: la mia griglia; Cooperativa: quella condivisa). */
export function useRoomBoard(state: RoomState | null, me?: string) {
  const room = state?.room;
  const puzzleText = room?.puzzle;
  const puzzle = useMemo(() => (puzzleText ? stringToGrid(puzzleText) : new Array(CELLS).fill(0)), [puzzleText]);

  const { confirmed, colors } = useMemo(() => {
    if (!state) return { confirmed: puzzle, colors: undefined };
    if (state.room.mode === 'coop') {
      const g = coopGrid(puzzle, state.cells, state.players);
      return { confirmed: g.values, colors: g.colors };
    }
    return { confirmed: state.my_board ? stringToGrid(state.my_board) : puzzle, colors: undefined };
  }, [state, puzzle]);

  const meOut = !!state?.players.find((p) => p.user_id === me)?.out_at;
  const roomId = room?.id;
  const submit = useCallback((i: number, v: number) => submitMove(roomId!, i, v), [roomId]);

  return useValidatedBoard({
    key: roomId,
    puzzle,
    confirmed,
    colors,
    enabled: !!roomId && room?.status === 'playing' && !meOut,
    submit,
    errorMessage: mpErrorMessage,
  });
}
