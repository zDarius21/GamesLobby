-- =========================================================
-- Sudoku+ · Gara: 3 vite e possibilità di arrendersi
-- Con 3 errori si è eliminati; chi si arrende esce dalla partita.
-- Se resta in gioco un solo giocatore, vince lui.
-- =========================================================

alter table public.room_players
  add column out_at timestamptz,
  add column out_reason text check (out_reason in ('lives', 'surrender'));

/** Vite per partita in Gara. */
create or replace function public.race_max_lives()
returns integer language sql immutable as $$ select 3 $$;

/**
 * Se in Gara resta un solo giocatore ancora in gioco, vince lui.
 * Se non ne resta nessuno, la partita finisce senza vincitore. (Uso interno.)
 */
create or replace function public.private_check_race_winner(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.rooms;
  active_count integer;
  last_player uuid;
begin
  select * into r from public.rooms where id = p_room;
  if r.mode <> 'race' or r.status <> 'playing' or r.winner_id is not null then return; end if;

  select count(*), min(user_id::text)::uuid into active_count, last_player
  from public.room_players
  where room_id = p_room and out_at is null and finished_at is null;

  if active_count = 1 then
    update public.rooms set winner_id = last_player, status = 'finished', finished_at = now() where id = p_room;
  elsif active_count = 0 then
    update public.rooms set status = 'finished', finished_at = now() where id = p_room;
  end if;
end;
$$;

revoke execute on function public.private_check_race_winner(uuid) from public, anon, authenticated;

/** Arrendersi: si esce dalla Gara e, in un 1v1, l'avversario vince. */
create or replace function public.surrender(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.mode <> 'race' then raise exception 'race_only'; end if;
  if r.status <> 'playing' then raise exception 'room_not_playing'; end if;

  update public.room_players set out_at = now(), out_reason = 'surrender'
  where room_id = p_room and user_id = auth.uid() and out_at is null and finished_at is null;
  if not found then raise exception 'player_out'; end if;

  perform public.private_check_race_winner(p_room);
end;
$$;

/** submit_move con le vite (sostituisce la versione della Fase 2). */
create or replace function public.submit_move(p_room uuid, p_idx integer, p_value integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
  pl public.room_players;
  sol text;
  correct boolean;
  v_board text;
  done integer;
  total integer;
  v_progress integer;
  v_won boolean := false;
  v_finished boolean := false;
  v_mistakes integer;
begin
  if p_idx is null or p_idx not between 0 and 80 or p_value is null or p_value not between 1 and 9 then
    raise exception 'invalid_move';
  end if;
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  select * into pl from public.room_players where room_id = p_room and user_id = me;
  if not found then raise exception 'not_member'; end if;
  if r.status <> 'playing' then raise exception 'room_not_playing'; end if;
  if pl.out_at is not null then raise exception 'player_out'; end if;
  if substr(r.puzzle, p_idx + 1, 1) <> '0' then raise exception 'given_cell'; end if;

  select solution into sol from public.room_secrets where room_id = p_room;
  correct := substr(sol, p_idx + 1, 1) = p_value::text;

  if not correct then
    update public.room_players set mistakes = mistakes + 1
    where room_id = p_room and user_id = me
    returning mistakes into v_mistakes;

    if r.mode = 'race' and v_mistakes >= public.race_max_lives() then
      update public.room_players set out_at = now(), out_reason = 'lives'
      where room_id = p_room and user_id = me;
      perform public.private_check_race_winner(p_room);
      return jsonb_build_object('correct', false, 'lives', 0, 'eliminated', true);
    end if;
    return jsonb_build_object(
      'correct', false,
      'lives', case when r.mode = 'race' then public.race_max_lives() - v_mistakes end,
      'eliminated', false
    );
  end if;

  select count(*) into total from generate_series(1, 81) i where substr(r.puzzle, i, 1) = '0';

  if r.mode = 'race' then
    update public.room_boards
       set board = overlay(board placing p_value::text from p_idx + 1 for 1)
     where room_id = p_room and user_id = me
    returning board into v_board;

    select count(*) into done from generate_series(1, 81) i
    where substr(r.puzzle, i, 1) = '0' and substr(v_board, i, 1) <> '0';
    v_progress := round(done * 100.0 / total);

    if v_board = sol then
      v_finished := true;
      update public.room_players set progress = 100, finished_at = now()
       where room_id = p_room and user_id = me and finished_at is null;
      if r.winner_id is null then
        update public.rooms set winner_id = me, status = 'finished', finished_at = now() where id = p_room;
        v_won := true;
      end if;
    else
      update public.room_players set progress = v_progress where room_id = p_room and user_id = me;
    end if;
  else
    insert into public.room_cells (room_id, idx, value, user_id)
    values (p_room, p_idx, p_value, me)
    on conflict (room_id, idx) do nothing;

    update public.rooms set board = overlay(board placing p_value::text from p_idx + 1 for 1)
     where id = p_room
    returning board into v_board;

    select count(*) into done from generate_series(1, 81) i
    where substr(r.puzzle, i, 1) = '0' and substr(v_board, i, 1) <> '0';
    v_progress := round(done * 100.0 / total);

    if v_board = sol then
      v_finished := true;
      v_won := true;
      update public.rooms set status = 'finished', finished_at = now() where id = p_room;
      update public.room_players set progress = 100, finished_at = now() where room_id = p_room;
    else
      update public.room_players set progress = v_progress where room_id = p_room;
    end if;
  end if;

  return jsonb_build_object('correct', true, 'progress', v_progress, 'finished', v_finished, 'won', v_won);
end;
$$;

/** get_room con lo stato di eliminazione/resa dei giocatori. */
create or replace function public.get_room(p_room uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if not found then raise exception 'room_not_found'; end if;
  if not public.is_room_member(p_room) then raise exception 'not_member'; end if;

  return jsonb_build_object(
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'host_id', r.host_id, 'mode', r.mode,
      'difficulty', r.difficulty, 'puzzle', r.puzzle, 'status', r.status,
      'winner_id', r.winner_id, 'started_at', r.started_at, 'finished_at', r.finished_at
    ),
    'players', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'username', pr.username, 'avatar_url', pr.avatar_url,
        'color', p.color, 'progress', p.progress, 'mistakes', p.mistakes,
        'finished_at', p.finished_at, 'joined_at', p.joined_at,
        'out_at', p.out_at, 'out_reason', p.out_reason
      ) order by p.joined_at), '[]'::jsonb)
      from public.room_players p join public.profiles pr on pr.id = p.user_id
      where p.room_id = p_room
    ),
    'my_board', (select board from public.room_boards where room_id = p_room and user_id = me),
    'cells', (
      select coalesce(jsonb_agg(jsonb_build_object('idx', idx, 'value', value, 'user_id', user_id)), '[]'::jsonb)
      from public.room_cells where room_id = p_room
    )
  );
end;
$$;
