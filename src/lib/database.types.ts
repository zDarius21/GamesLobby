/**
 * Tipi del database (scritti a mano per allinearli alle migrazioni).
 * Puoi rigenerarli con: npx supabase gen types typescript --project-id <id> > src/lib/database.types.ts
 */
import type { Difficulty } from '@/features/game/engine/types';

export type GameStatus = 'in_progress' | 'won' | 'abandoned' | 'cancelled';

export type ProfileRow = {
  id: string;
  username: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export type GameRow = {
  id: string;
  user_id: string;
  difficulty: Difficulty;
  puzzle: string;
  solution: string;
  board: string;
  status: GameStatus;
  elapsed_ms: number;
  mistakes: number;
  hints_used: number;
  started_at: string;
  finished_at: string | null;
  played_on: string | null;
  updated_at: string;
}

export type StatsRow = {
  user_id: string;
  difficulty: Difficulty;
  played: number;
  won: number;
  best_ms: number | null;
  total_won_ms: number;
  updated_at: string;
}

export type StreakRow = {
  user_id: string;
  current_streak: number;
  best_streak: number;
  last_played_on: string | null;
}


export type RoomMode = 'race' | 'coop';
export type RoomStatus = 'lobby' | 'playing' | 'finished';

export type RoomRow = {
  id: string;
  code: string;
  host_id: string;
  mode: RoomMode;
  difficulty: Difficulty;
  puzzle: string;
  board: string;
  status: RoomStatus;
  winner_id: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type RoomPlayerRow = {
  room_id: string;
  user_id: string;
  color: string;
  progress: number;
  mistakes: number;
  joined_at: string;
  finished_at: string | null;
};

export type RoomCellRow = {
  room_id: string;
  idx: number;
  value: number;
  user_id: string | null;
  created_at: string;
};

export type RoomInviteRow = {
  room_id: string;
  from_user: string;
  to_user: string;
  created_at: string;
};

export type FriendshipRow = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted';
  created_at: string;
  responded_at: string | null;
};

export type FriendshipListItem = {
  id: string;
  status: 'pending' | 'accepted';
  direction: 'incoming' | 'outgoing';
  user_id: string;
  username: string;
  avatar_url: string | null;
  created_at: string;
};

type Fn<Args, Returns> = { Args: Args; Returns: Returns };

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, Pick<ProfileRow, 'id'> & Partial<ProfileRow>>;
      games: Table<
        GameRow,
        Omit<GameRow, 'user_id' | 'updated_at'> & { user_id?: string; updated_at?: string }
      >;
      stats: Table<StatsRow>;
      streaks: Table<StreakRow>;
      friendships: Table<FriendshipRow>;
      rooms: Table<RoomRow>;
      room_players: Table<RoomPlayerRow>;
      room_cells: Table<RoomCellRow>;
      room_invites: Table<RoomInviteRow>;
    };
    Views: { [_ in never]: never };
    Functions: {
      send_friend_request: Fn<{ p_username: string }, 'sent' | 'accepted' | 'already_friends' | 'already_sent'>;
      respond_friend_request: Fn<{ p_id: string; p_accept: boolean }, undefined>;
      remove_friendship: Fn<{ p_id: string }, undefined>;
      list_friendships: Fn<Record<string, never>, FriendshipListItem[]>;
      create_room: Fn<{ p_mode: RoomMode; p_difficulty: Difficulty }, string>;
      join_room: Fn<{ p_code: string }, string>;
      leave_room: Fn<{ p_room: string }, undefined>;
      invite_to_room: Fn<{ p_room: string; p_friend: string }, undefined>;
      dismiss_invite: Fn<{ p_room: string }, undefined>;
      start_room: Fn<{ p_room: string }, undefined>;
      submit_move: Fn<{ p_room: string; p_idx: number; p_value: number }, unknown>;
      get_room: Fn<{ p_room: string }, unknown>;
      my_invites: Fn<Record<string, never>, unknown>;
      my_active_rooms: Fn<Record<string, never>, unknown>;
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}
