/** Caselle del campo minato (FILE GENERATO da scripts/build-minesweeper-tiles.js). */
export const TILE_IMAGES: Record<string, { hidden: [number, number]; open: [number, number] }> = {
  classico: {
    hidden: [require('../../../assets/minesweeper/classico/hidden-a.png'), require('../../../assets/minesweeper/classico/hidden-b.png')],
    open: [require('../../../assets/minesweeper/classico/open-a.png'), require('../../../assets/minesweeper/classico/open-b.png')],
  },
  prato: {
    hidden: [require('../../../assets/minesweeper/prato/hidden-a.png'), require('../../../assets/minesweeper/prato/hidden-b.png')],
    open: [require('../../../assets/minesweeper/prato/open-a.png'), require('../../../assets/minesweeper/prato/open-b.png')],
  },
  notte: {
    hidden: [require('../../../assets/minesweeper/notte/hidden-a.png'), require('../../../assets/minesweeper/notte/hidden-b.png')],
    open: [require('../../../assets/minesweeper/notte/open-a.png'), require('../../../assets/minesweeper/notte/open-b.png')],
  },
};
