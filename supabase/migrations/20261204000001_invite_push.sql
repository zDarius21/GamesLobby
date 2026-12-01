-- =========================================================
-- GamesLobby · notifiche push per gli inviti a carte e scacchi
--
-- Le richieste di amicizia e gli inviti al Sudoku avevano già la loro notifica
-- (20261118000003_push.sql); qui si aggiungono quelle per le stanze di carte e per gli scacchi.
-- Toccando la notifica si apre la scheda Online del gioco, dove c'è l'invito da accettare.
-- =========================================================

create or replace function private.card_game_name(p_game text)
returns text
language sql immutable
as $$
  select case p_game
    when 'briscola' then 'Briscola'
    when 'centocinquantuno' then '151'
    when 'scopa' then 'Scopa'
    when 'scopa-accusa' then 'Scopa accusa'
    when 'scopone' then 'Scopone'
    when 'tresette' then 'Tresette'
    when 'tresette-perdere' then 'Tresette a perdere'
    when 'scala40' then 'Scala 40'
    when 'texas' then 'Texas Hold''em'
    else p_game
  end;
$$;

create or replace function private.on_card_room_invite()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  name text;
  r public.card_rooms;
begin
  select username into name from public.profiles where id = new.from_user;
  select * into r from public.card_rooms where id = new.room_id;
  if not found then return new; end if;
  perform private.notify_user(
    new.to_user,
    'Invito a giocare',
    '@' || coalesce(name, 'Un amico') || ' ti invita a ' || private.card_game_name(r.game),
    jsonb_build_object('url', '/cards/' || r.game || '/online')
  );
  return new;
end;
$$;

drop trigger if exists card_room_invites_notify on public.card_room_invites;
create trigger card_room_invites_notify
  after insert on public.card_room_invites
  for each row execute function private.on_card_room_invite();

create or replace function private.on_chess_invite()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  name text;
begin
  select username into name from public.profiles where id = new.from_user;
  perform private.notify_user(
    new.to_user,
    'Sfida a scacchi',
    '@' || coalesce(name, 'Un amico') || ' ti sfida a una partita a scacchi',
    jsonb_build_object('url', '/chess/online')
  );
  return new;
end;
$$;

drop trigger if exists chess_invites_notify on public.chess_invites;
create trigger chess_invites_notify
  after insert on public.chess_invites
  for each row execute function private.on_chess_invite();
