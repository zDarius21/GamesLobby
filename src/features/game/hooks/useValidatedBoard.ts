import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import type { MoveFeedback } from '../engine/rules';
import { CELLS, PEERS, UNITS } from '../engine/types';
import { hapticFor } from '../haptics';

export interface ServerMoveResult {
  correct: boolean;
  finished?: boolean;
  won?: boolean;
  eliminated?: boolean;
}

interface Params {
  /** Cambia quando cambia partita: azzera lo stato locale. */
  key: string | undefined;
  puzzle: number[];
  /** Valori già confermati dal server (indizi inclusi). */
  confirmed: number[];
  colors?: (string | null)[];
  enabled: boolean;
  submit: (idx: number, value: number) => Promise<ServerMoveResult>;
  errorMessage: (e: unknown) => string;
}

/**
 * Griglia la cui soluzione è nota solo al server (stanze online, sfida del giorno).
 * Ogni cifra è "in attesa" finché il server non la conferma; le note sono solo locali.
 */
export function useValidatedBoard({ key, puzzle, confirmed, colors, enabled, submit, errorMessage }: Params) {
  const [localOk, setLocalOk] = useState<Record<number, number>>({});
  const [wrongs, setWrongs] = useState<Record<number, number>>({});
  const [pending, setPending] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState<number[]>(() => new Array(CELLS).fill(0));
  const [selected, setSelected] = useState<number | null>(null);
  const [noteMode, setNoteMode] = useState(false);

  useEffect(() => {
    setLocalOk({});
    setWrongs({});
    setPending({});
    setNotes(new Array(CELLS).fill(0));
    setSelected(null);
  }, [key]);

  const base = useMemo(() => {
    const grid = confirmed.slice();
    for (const [i, v] of Object.entries(localOk)) if (!grid[+i]) grid[+i] = v;
    return grid;
  }, [confirmed, localOk]);

  const view = useMemo(() => {
    const values = base.map((v, i) => v || pending[i] || wrongs[i] || 0);
    const counts = new Array(10).fill(0);
    base.forEach((v) => v && counts[v]++);
    return {
      values,
      counts,
      given: puzzle.map((v) => v !== 0),
      wrong: values.map((_, i) => !base[i] && wrongs[i] !== undefined && pending[i] === undefined),
      pendingMask: values.map((_, i) => !base[i] && pending[i] !== undefined),
      notes: notes.map((n, i) => (base[i] ? 0 : n)),
    };
  }, [base, pending, wrongs, puzzle, notes]);

  const input = useCallback(
    async (digit: number) => {
      const i = selected;
      if (!enabled || i === null || puzzle[i] || base[i] || pending[i] !== undefined) return;

      if (noteMode) {
        setNotes((n) => {
          const next = n.slice();
          next[i] ^= 1 << digit;
          return next;
        });
        hapticFor('note');
        return;
      }

      setWrongs(({ [i]: _, ...rest }) => rest);
      setPending((p) => ({ ...p, [i]: digit }));
      try {
        const r = await submit(i, digit);
        if (r.correct) {
          setLocalOk((m) => ({ ...m, [i]: digit }));
          setNotes((n) => {
            const next = n.slice();
            for (const p of PEERS[i]) next[p] &= ~(1 << digit);
            return next;
          });
          let fb: MoveFeedback = 'placed';
          const after = base.slice();
          after[i] = digit;
          if (UNITS.some((u) => u.includes(i) && u.every((j) => after[j]))) fb = 'unit';
          if (r.won || r.finished) fb = 'won';
          hapticFor(fb);
        } else {
          setWrongs((w) => ({ ...w, [i]: digit }));
          hapticFor('mistake');
          if (r.eliminated) setSelected(null);
        }
      } catch (e) {
        Alert.alert('Mossa non inviata', errorMessage(e));
      } finally {
        setPending(({ [i]: _, ...rest }) => rest);
      }
    },
    [enabled, selected, puzzle, base, pending, noteMode, submit, errorMessage],
  );

  const erase = useCallback(() => {
    const i = selected;
    if (i === null || base[i]) return;
    if (wrongs[i] !== undefined) setWrongs(({ [i]: _, ...rest }) => rest);
    else
      setNotes((n) => {
        const next = n.slice();
        next[i] = 0;
        return next;
      });
    hapticFor('placed');
  }, [selected, base, wrongs]);

  return {
    ...view,
    colors,
    selected,
    setSelected,
    noteMode,
    toggleNoteMode: () => setNoteMode((m) => !m),
    input,
    erase,
  };
}
