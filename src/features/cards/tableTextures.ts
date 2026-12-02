/** Texture dei tavoli da gioco (disegnate da scripts/build-textures.js, 720×1440). */
import type { TableBackground } from './prefs';

export const TABLE_TEXTURES: Partial<Record<TableBackground, number>> = {
  feltro: require('../../../assets/tables/feltro.jpg'),
  noce: require('../../../assets/tables/noce.jpg'),
  pelle: require('../../../assets/tables/pelle.jpg'),
};
