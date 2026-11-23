import type { Difficulty } from '@/features/game/engine/types';
import type { RoomMode, RoomStatus } from '@/lib/database.types';

export type { RoomMode, RoomStatus };

export const MODE_LABELS: Record<RoomMode, string> = {
  race: 'Gara',
  coop: 'Cooperativa',
};

export const MAX_PLAYERS = 4;

/** Vite in Gara: con 3 errori si è eliminati (deciso dal server). */
export const MAX_LIVES = 3;

export interface RoomInfo {
  id: string;
  code: string;
  host_id: string;
  mode: RoomMode;
  difficulty: Difficulty;
  puzzle: string;
  status: RoomStatus;
  winner_id: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface Player {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  color: string;
  progress: number;
  mistakes: number;
  finished_at: string | null;
  joined_at: string;
  /** Eliminato (vite finite) o arreso. */
  out_at?: string | null;
  out_reason?: 'lives' | 'surrender' | null;
}

export interface SharedCell {
  idx: number;
  value: number;
  user_id: string | null;
}

export interface RoomState {
  room: RoomInfo;
  players: Player[];
  /** Gara: la mia griglia salvata sul server (per riprendere dopo una chiusura). */
  my_board: string | null;
  /** Cooperativa: celle inserite dai giocatori. */
  cells: SharedCell[];
}

export interface MoveResult {
  correct: boolean;
  progress?: number;
  finished?: boolean;
  won?: boolean;
  /** Gara: vite rimaste dopo un errore. */
  lives?: number;
  eliminated?: boolean;
}

export interface Invite {
  room_id: string;
  code: string;
  mode: RoomMode;
  difficulty: Difficulty;
  from_username: string;
  created_at: string;
}

export interface ActiveRoom {
  room_id: string;
  code: string;
  mode: RoomMode;
  difficulty: Difficulty;
  status: RoomStatus;
  players: number;
}
