-- =========================================================
-- GamesLobby · carte online: quanti amici veri
--
-- Chi crea una stanza sceglie, oltre ai posti al tavolo, quanti amici aspettare: per esempio Arcobaleno in 4
-- contro 1 amico = tu, un amico e due giocatori del computer. Nella nuova colonna humans c'è quante persone
-- possono sedersi (chi crea la stanza compreso): quando sono arrivate, gli altri non entrano più ("stanza
-- piena") e i posti rimasti li occupa il computer. null = tutti i posti sono per persone, come prima.
-- Le partite non cambiano: la Edge Function card-game dà già al computer i posti senza nessuno seduto.
-- =========================================================

alter table public.card_rooms add column if not exists humans smallint check (humans between 1 and 8);

/** La stanza ha già tutte le persone che aspettava? */
create or replace function private.card_room_humans_full(p_room uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select r.humans is not null
       and (select count(*) from public.card_room_players p where p.room_id = r.id) >= r.humans
    from public.card_rooms r where r.id = p_room
  ), false);
$$;
revoke execute on function private.card_room_humans_full(uuid) from public, anon, authenticated;

-- create_card_room prende anche quanti amici aspettare: la versione a 5 argomenti va tolta, altrimenti le due
-- versioni sarebbero ambigue per le chiamate dall'app.
drop function if exists public.create_card_room(text, text, smallint, smallint, jsonb);

create or replace function public.create_card_room(
  p_game text,
  p_level text default 'medium',
  p_seats smallint default null,
  p_goal smallint default null,
  p_options jsonb default null,
  p_humans smallint default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_code text;
  v_room uuid;
  v_seats smallint := coalesce(p_seats, public.card_game_seats(p_game));
  v_humans smallint := p_humans;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  if not public.card_game_seats_allowed(p_game, v_seats) then raise exception 'invalid_seats'; end if;
  if not public.card_game_goal_allowed(p_game, p_goal) then raise exception 'invalid_goal'; end if;
  if not public.card_game_options_allowed(p_game, p_options) then raise exception 'invalid_options'; end if;
  -- almeno un amico; tutti i posti per persone = nessun limite
  if v_humans is not null and (v_humans < 2 or v_humans > v_seats) then raise exception 'invalid_humans'; end if;
  if v_humans = v_seats then v_humans := null; end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.card_rooms where code = v_code and status <> 'finished');
  end loop;
  insert into public.card_rooms (code, game, host_id, bot_level, seats, goal, options, humans)
  values (v_code, p_game, me, coalesce(p_level, 'medium'), v_seats, p_goal, p_options, v_humans)
  returning id into v_room;
  insert into public.card_room_players (room_id, user_id, seat) values (v_room, me, 0);
  return v_room;
end;
$$;

-- Entrare: come in 20261207000001_room_chat.sql, ma non si entra più quando sono arrivati tutti gli amici attesi.
create or replace function public.join_card_room(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.card_rooms;
  v_seat smallint;
  v_left timestamptz;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  select * into r from public.card_rooms
  where code = upper(trim(p_code)) and status <> 'finished'
  for update;
  if not found then raise exception 'room_not_found'; end if;
  select left_at into v_left from public.card_room_players where room_id = r.id and user_id = me;
  if found then
    -- chi ha abbandonato una partita iniziata non rientra: al suo posto gioca il computer
    if v_left is not null then raise exception 'left_room'; end if;
    return r.id;
  end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if private.card_room_humans_full(r.id) then raise exception 'room_full'; end if;
  select min(s)::smallint into v_seat from generate_series(0, r.seats - 1) s
  where s not in (select seat from public.card_room_players where room_id = r.id);
  if v_seat is null then raise exception 'room_full'; end if;
  insert into public.card_room_players (room_id, user_id, seat) values (r.id, me, v_seat);
  delete from public.card_room_invites where room_id = r.id and to_user = me;
  return r.id;
end;
$$;

-- Invitare: come prima, ma non quando la stanza ha già tutti gli amici attesi.
create or replace function public.invite_to_card_room(p_room uuid, p_friend uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_card_room_member(p_room) then raise exception 'not_member'; end if;
  if not public.are_friends(auth.uid(), p_friend) then raise exception 'not_friends'; end if;
  if private.card_room_humans_full(p_room) then raise exception 'room_full'; end if;
  insert into public.card_room_invites (room_id, from_user, to_user)
  values (p_room, auth.uid(), p_friend)
  on conflict (room_id, to_user) do nothing;
end;
$$;

-- La stanza per l'app: come prima, più humans.
create or replace function public.get_card_room(p_room uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r public.card_rooms;
begin
  select * into r from public.card_rooms where id = p_room;
  if not found or not public.is_card_room_member(p_room) then raise exception 'not_member'; end if;
  return jsonb_build_object(
    'id', r.id, 'code', r.code, 'game', r.game, 'host_id', r.host_id, 'bot_level', r.bot_level,
    'seats', r.seats, 'humans', r.humans, 'status', r.status,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'seat', p.seat, 'left', p.left_at is not null,
        'username', pr.username, 'avatar_url', pr.avatar_url
      ) order by p.seat)
      from public.card_room_players p join public.profiles pr on pr.id = p.user_id
      where p.room_id = r.id
    ), '[]'::jsonb)
  );
end;
$$;

-- Rigioca: come in 20261211000001_poker_options.sql, ma la nuova stanza aspetta lo stesso numero di amici.
create or replace function public.rematch_card_room(p_room uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.card_rooms;
  nr public.card_rooms;
  v_new uuid;
  v_old smallint;
  v_seat smallint;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into r from public.card_rooms where id = p_room for update;
  if not found or not public.is_card_room_member(p_room) then raise exception 'not_member'; end if;
  if r.status <> 'finished' then raise exception 'room_not_finished'; end if;
  select seat into v_old from public.card_room_players where room_id = p_room and user_id = me;

  if r.rematch_id is not null then
    select * into nr from public.card_rooms where id = r.rematch_id for update;
    if found and nr.status <> 'finished' then
      if exists (select 1 from public.card_room_players where room_id = nr.id and user_id = me) then
        return nr.id;
      end if;
      if nr.status <> 'lobby' then raise exception 'room_already_started'; end if;
      if private.card_room_humans_full(nr.id) then raise exception 'room_full'; end if;
      if not exists (select 1 from public.card_room_players where room_id = nr.id and seat = v_old) then
        v_seat := v_old;
      else
        select min(s)::smallint into v_seat from generate_series(0, nr.seats - 1) s
        where s not in (select seat from public.card_room_players where room_id = nr.id);
      end if;
      if v_seat is null then raise exception 'room_full'; end if;
      insert into public.card_room_players (room_id, user_id, seat) values (nr.id, me, v_seat);
      delete from public.card_room_invites where room_id = nr.id and to_user = me;
      return nr.id;
    end if;
  end if;

  v_new := public.create_card_room(r.game, r.bot_level, r.seats, r.goal, r.options, r.humans);
  if v_old is not null and v_old <> 0 then
    update public.card_room_players set seat = v_old where room_id = v_new and user_id = me;
  end if;
  update public.card_rooms set rematch_id = v_new, rematch_by = me where id = p_room;
  insert into public.card_room_invites (room_id, from_user, to_user)
  select v_new, me, p.user_id from public.card_room_players p
  where p.room_id = p_room and p.user_id <> me and p.left_at is null
  on conflict do nothing;
  return v_new;
end;
$$;
