/** Texture delle scacchiere (disegnate da scripts/build-textures.js): la casa in alto a sinistra è chiara. */
import type { BoardTheme } from './prefs';

export const BOARD_TEXTURES: Partial<Record<BoardTheme, number>> = {
  noce: require('../../../assets/chess/boards/noce.jpg'),
  marmo: require('../../../assets/chess/boards/marmo.jpg'),
  pietra: require('../../../assets/chess/boards/pietra.jpg'),
};
