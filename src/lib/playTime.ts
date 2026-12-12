/** Una partita lasciata aperta e ripresa giorni dopo non deve contare come giorni di gioco. */
export const MAX_GAME_MS = 2 * 60 * 60 * 1000;

/** Durata di una partita dall'inizio a adesso, al massimo 2 ore. */
export function playedMs(startedAt: number | undefined, now = Date.now()): number | undefined {
  if (!startedAt) return undefined;
  return Math.min(Math.max(now - startedAt, 0), MAX_GAME_MS);
}

let currentUser: string | null = null;

/** Utente collegato adesso (lo aggiorna AuthProvider): ogni partita ricorda chi l'ha giocata. */
export function setPlayUser(id: string | null) {
  currentUser = id;
}

/** Chi sta giocando: id dell'utente, null = ospite. */
export const playUser = (): string | null => currentUser;
