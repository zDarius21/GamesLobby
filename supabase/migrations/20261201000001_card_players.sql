-- =========================================================
-- GamesLobby · carte online: numero di giocatori a scelta
--
-- Briscola si può giocare in 2 o in 4 (a coppie), Tresette e Tresette a perdere in 4 o in 2.
-- Chi crea la stanza sceglie i posti; per gli altri giochi resta quello predefinito.
-- =========================================================

/** Il numero di posti è valido per il gioco? */
create or replace function public.card_game_seats_allowed(p_game text, p_seats smallint)
returns boolean
language sql immutable
as $$
  select case
    when p_game = 'briscola' then p_seats in (2, 4)
    when p_game in ('tresette', 'tresette-perdere') then p_seats in (2, 4)
    else p_seats = public.card_game_seats(p_game)
  end;
$$;

-- La vecchia versione con due argomenti renderebbe ambigue le chiamate: la sostituisco.
drop function if exists public.create_card_room(text, text);

create or replace function public.create_card_room(p_game text, p_level text default 'medium', p_seats smallint default null)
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
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.card_rooms where code = v_code and status <> 'finished');
  end loop;
  insert into public.card_rooms (code, game, host_id, bot_level, seats)
  values (v_code, p_game, me, coalesce(p_level, 'medium'), v_seats)
  returning id into v_room;
  insert into public.card_room_players (room_id, user_id, seat) values (v_room, me, 0);
  return v_room;
end;
$$;
