import type { IconName } from '@/ui/components';

export interface BadgeDef {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  color: string;
}

/** Elenco dei badge: le condizioni sono verificate dal server (refresh_my_badges). */
export const BADGES: BadgeDef[] = [
  { id: 'first_win', title: 'Primo sudoku', description: 'Vinci la tua prima partita in solitario', icon: 'ribbon', color: '#22c55e' },
  { id: 'wins_10', title: 'Allenato', description: 'Vinci 10 partite in solitario', icon: 'medal', color: '#3b82f6' },
  { id: 'wins_50', title: 'Maestro', description: 'Vinci 50 partite in solitario', icon: 'school', color: '#a855f7' },
  { id: 'expert_win', title: 'Esperto', description: 'Vinci una partita a livello Esperto', icon: 'diamond', color: '#06b6d4' },
  { id: 'perfect', title: 'Perfezione', description: 'Vinci un Difficile o Esperto senza errori né suggerimenti', icon: 'sparkles', color: '#eab308' },
  { id: 'lightning', title: 'Fulmine', description: 'Vinci un Facile in meno di 4 minuti', icon: 'flash', color: '#f97316' },
  { id: 'streak_3', title: 'Costante', description: 'Vinci 3 giorni di fila', icon: 'flame', color: '#f97316' },
  { id: 'streak_7', title: 'Settimana di fuoco', description: 'Vinci 7 giorni di fila', icon: 'flame', color: '#ef4444' },
  { id: 'streak_30', title: 'Inarrestabile', description: 'Vinci 30 giorni di fila', icon: 'bonfire', color: '#dc2626' },
  { id: 'race_win', title: 'Primo traguardo', description: 'Vinci la tua prima Gara online', icon: 'flag', color: '#10b981' },
  { id: 'race_wins_10', title: 'Campione', description: 'Vinci 10 Gare online', icon: 'trophy', color: '#f59e0b' },
  { id: 'coop_win', title: 'Gioco di squadra', description: 'Completa una partita in Cooperativa', icon: 'people', color: '#14b8a6' },
  { id: 'friends_3', title: 'In compagnia', description: 'Abbi almeno 3 amici', icon: 'heart', color: '#ec4899' },
];

export const BADGE_BY_ID = Object.fromEntries(BADGES.map((b) => [b.id, b]));
