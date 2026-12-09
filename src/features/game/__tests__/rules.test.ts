import {
  MAX_HINTS,
  createBoard,
  digitCounts,
  erase,
  isWon,
  progress,
  redo,
  setValue,
  stringToGrid,
  toggleNote,
  undo,
  useHint as applyHint,
} from '../engine';

const PUZZLE = stringToGrid(
  '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
);
const SOLUTION = stringToGrid(
  '534678912672195348198342567859761423426853791713924856961537284287419635345286179',
);
// Cella (0,2): vuota, soluzione 4.
const CELL = 2;

describe('regole di gioco', () => {
  it('inserisce un valore corretto', () => {
    const { board, feedback } = setValue(createBoard(PUZZLE, SOLUTION), CELL, 4);
    expect(board.values[CELL]).toBe(4);
    expect(board.mistakes).toBe(0);
    expect(feedback).toBe('placed');
  });

  it('conta gli errori', () => {
    const { board, feedback } = setValue(createBoard(PUZZLE, SOLUTION), CELL, 1);
    expect(board.mistakes).toBe(1);
    expect(feedback).toBe('mistake');
  });

  it('non modifica gli indizi', () => {
    const b = createBoard(PUZZLE, SOLUTION);
    expect(setValue(b, 0, 9).board).toBe(b);
    expect(erase(b, 0).board).toBe(b);
  });

  it('non modifica un valore già corretto', () => {
    const b = setValue(createBoard(PUZZLE, SOLUTION), CELL, 4).board;
    expect(setValue(b, CELL, 7).board).toBe(b);
  });

  it('gestisce le note e le rimuove dalle celle collegate', () => {
    let b = createBoard(PUZZLE, SOLUTION);
    b = toggleNote(b, 3, 4).board; // stessa riga di CELL
    expect(b.notes[3] & (1 << 4)).toBeTruthy();
    b = setValue(b, CELL, 4).board;
    expect(b.notes[3] & (1 << 4)).toBeFalsy();
  });

  it('annulla e ripete', () => {
    let b = createBoard(PUZZLE, SOLUTION);
    b = setValue(b, CELL, 4).board;
    b = undo(b);
    expect(b.values[CELL]).toBe(0);
    b = redo(b);
    expect(b.values[CELL]).toBe(4);
  });

  it('una nuova mossa cancella la cronologia "ripeti"', () => {
    let b = createBoard(PUZZLE, SOLUTION);
    b = setValue(b, CELL, 4).board;
    b = undo(b);
    b = toggleNote(b, 3, 1).board;
    expect(b.future).toHaveLength(0);
  });

  it(`limita i suggerimenti a ${MAX_HINTS}`, () => {
    let b = createBoard(PUZZLE, SOLUTION);
    for (let k = 0; k < MAX_HINTS; k++) {
      const r = applyHint(b, null);
      expect(r.cell).not.toBeNull();
      expect(r.board.values[r.cell!]).toBe(SOLUTION[r.cell!]);
      b = r.board;
    }
    expect(b.hintsUsed).toBe(MAX_HINTS);
    expect(applyHint(b, null).cell).toBeNull();
  });

  it('il suggerimento usa la cella selezionata se è vuota', () => {
    const r = applyHint(createBoard(PUZZLE, SOLUTION), CELL);
    expect(r.cell).toBe(CELL);
    expect(r.board.values[CELL]).toBe(4);
  });

  it('rileva la vittoria e calcola il progresso', () => {
    let b = createBoard(PUZZLE, SOLUTION);
    expect(progress(b)).toBe(0);
    let last = '';
    for (let i = 0; i < 81; i++) {
      if (PUZZLE[i]) continue;
      const r = setValue(b, i, SOLUTION[i]);
      b = r.board;
      last = r.feedback;
    }
    expect(isWon(b)).toBe(true);
    expect(progress(b)).toBe(1);
    expect(last).toBe('won');
    expect(digitCounts(b).slice(1)).toEqual(new Array(9).fill(9));
  });
});
