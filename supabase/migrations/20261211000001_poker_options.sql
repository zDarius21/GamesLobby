-- =========================================================
-- GamesLobby · Poker online: fiches iniziali e bui a scelta
--
-- Chi crea una stanza di Texas Hold'em sceglie:
--   - con quante fiches parte ciascuno: goal = 500, 1000, 2500, 5000 o 10000 (null = 1000);
--   - i bui, nella nuova colonna options: {"blindStart": piccolo buio iniziale, "blindIncrease": aumento a ogni
--     livello in percentuale (0, 25, 50, 100), "blindEvery": ogni quante mani (3, 6, 10, 15)}.
--     null = bui predefiniti (1% delle fiches, +50% ogni 6 mani). Qui si controlla solo la forma: i valori non
--     previsti li riporta a quelli ammessi la Edge Function.
-- "Rigioca" crea la nuova stanza con le stesse impostazioni.
-- La partita la arbitra la Edge Function card-game: va ripubblicata con la versione che legge goal e options.
-- =========================================================

alter table public.card_rooms add column if not exists options jsonb;

/** La lunghezza scelta è valida per il gioco? (null = quella predefinita; nel poker sono le fiches iniziali) */
create or replace function public.card_game_goal_allowed(p_game text, p_goal smallint)
returns boolean
language sql immutable
as $$
  select case
    when p_goal is null then true
    when p_game = 'briscola' then p_goal in (1, 2, 3)
    when p_game in ('tresette', 'tresette-perdere') then p_goal in (21, 31)
    when p_game = 'blackjack' then p_goal in (2500, 5000, 10000)
    when p_game = 'texas' then p_goal in (500, 1000, 2500, 5000, 10000)
    else false
  end;
$$;

/** Le impostazioni in più hanno la forma giusta? Per ora solo i bui del poker (numeri interi positivi o zero). */
create or replace function public.card_game_options_allowed(p_game text, p_options jsonb)
returns boolean
language sql immutable
as $$
  select case
    when p_options is null then true
    when p_game <> 'texas' or jsonb_typeof(p_options) <> 'object' then false
    else not exists (
      select 1 from jsonb_each(p_options) e
      where e.key not in ('blindStart', 'blindIncrease', 'blindEvery')
         or jsonb_typeof(e.value) <> 'number'
         or (e.value)::text::numeric < 0
         or (e.value)::text::numeric > 100000
    )
  end;
$$;

-- create_card_room prende anche le impostazioni: la versione a 4 argomenti va tolta, altrimenti le due
-- versioni sarebbero ambigue per le chiamate dall'app.
drop function if exists public.create_card_room(text, text, smallint, smallint);

create or replace function public.create_card_room(
  p_game text,
  p_level text default 'medium',
  p_seats smallint default null,
  p_goal smallint default null,
  p_options jsonb default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_code text;
  v_room uuid;
  v_seats smallint := coalesce(p_seats, public.card_game_seats(p_game));
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  if not public.card_game_seats_allowed(p_game, v_seats) then raise exception 'invalid_seats'; end if;
  if not public.card_game_goal_allowed(p_game, p_goal) then raise exception 'invalid_goal'; end if;
  if not public.card_game_options_allowed(p_game, p_options) then raise exception 'invalid_options'; end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.card_rooms where code = v_code and status <> 'finished');
  end loop;
  insert into public.card_rooms (code, game, host_id, bot_level, seats, goal, options)
  values (v_code, p_game, me, coalesce(p_level, 'medium'), v_seats, p_goal, p_options)
  returning id into v_room;
  insert into public.card_room_players (room_id, user_id, seat) values (v_room, me, 0);
  return v_room;
end;
$$;

-- Rigioca: come in 20261203000001_card_goal.sql, ma la nuova stanza mantiene anche le impostazioni (options).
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

  v_new := public.create_card_room(r.game, r.bot_level, r.seats, r.goal, r.options);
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
