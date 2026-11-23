import { createContext, useContext } from 'react';
import type { CardGameId } from './engine/deck';

/**
 * Il gioco del menu aperto. Lo fornisce il layout delle schede: le schede non ricevono
 * il parametro [game] quando si passa dall'una all'altra.
 */
export const CardGameContext = createContext<CardGameId | null>(null);

export const useCardGameId = () => useContext(CardGameContext);
