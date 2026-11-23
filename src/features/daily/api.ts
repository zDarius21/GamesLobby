import type { Difficulty } from '@/features/game/engine/types';
import type { ServerMoveResult } from '@/features/game/hooks/useValidatedBoard';
import { rpc } from '@/features/multiplayer/api';

/** Ogni errore nella sfida del giorno aggiunge 30 secondi al tempo. */
export const DAILY_PENALTY_MS = 30_000;

export interface DailyState {
  day: string;
  difficulty: Difficulty;
  puzzle: string;
  board: string;
  mistakes: number;
  started_at: string;
  finished_at: string | null;
  elapsed_ms: number | null;
  /** Ora del server al momento della risposta: corregge l'orologio del telefono. */
  server_now: string;
}

export interface DailyStatus {
  day: string;
  difficulty: Difficulty;
  started: boolean;
  finished: boolean;
  elapsed_ms: number | null;
  mistakes: number | null;
  rank: number | null;
  participants: number;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  username: string;
  avatar_url: string | null;
  elapsed_ms: number;
  mistakes: number;
  score_ms: number;
}

export interface DailyLeaderboard {
  day: string;
  difficulty: Difficulty;
  participants: number;
  entries: LeaderboardEntry[];
  me: { rank: number; elapsed_ms: number; mistakes: number; score_ms: number } | null;
}

export interface FriendRow {
  user_id: string;
  username: string;
  avatar_url: string | null;
  solo_wins: number;
  race_wins: number;
  dailies: number;
  badges: number;
  best_streak: number;
  points: number;
}

export const startDaily = () => rpc<DailyState>('start_daily');
export const dailyStatus = () => rpc<DailyStatus>('daily_status');
export const submitDailyMove = (day: string, idx: number, value: number) =>
  rpc<ServerMoveResult & { progress?: number }>('submit_daily_move', { p_day: day, p_idx: idx, p_value: value });
export const dailyLeaderboard = (friends: boolean, day?: string) =>
  rpc<DailyLeaderboard>('daily_leaderboard', { p_day: day ?? null, p_friends: friends });
export const friendsLeaderboard = () => rpc<FriendRow[]>('friends_leaderboard');
export const refreshBadges = () => rpc<string[]>('refresh_my_badges');
export const myBadges = () => rpc<{ badge_id: string; earned_at: string }[]>('my_badges');
