-- =========================================================
-- GamesLobby · Arcobaleno online fino a 8 giocatori
--
-- Le stanze di carte possono avere fino a 8 posti (posti 0-7). Per ora solo l'Arcobaleno ne usa più di 4:
-- da 2 a 8. Va eseguita dopo 20261218000001_card_humans.sql.
-- La partita la arbitra la Edge Function card-game: va ripubblicata con la versione che accetta 8 giocatori
-- (npm run build:edge).
-- =========================================================

-- I controlli sui posti erano scritti nelle colonne (2-4 posti, posto 0-3): il loro nome l'ha scelto Postgres,
-- quindi li cerco dal contenuto e li sostituisco.
do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass as tabella, conname
    from pg_constraint
    where contype = 'c'
      and conrelid in ('public.card_rooms'::regclass, 'public.card_room_players'::regclass)
      and (pg_get_constraintdef(oid) ~ '\mseats\M.*\m4\M' or pg_get_constraintdef(oid) ~ '\mseat\M.*\m3\M')
  loop
    execute format('alter table %s drop constraint %I', c.tabella, c.conname);
  end loop;
end;
$$;

-- (si può rieseguire: i controlli nuovi si tolgono e si rimettono)
alter table public.card_rooms drop constraint if exists card_rooms_seats_check;
alter table public.card_rooms add constraint card_rooms_seats_check check (seats between 2 and 8);
alter table public.card_room_players drop constraint if exists card_room_players_seat_check;
alter table public.card_room_players add constraint card_room_players_seat_check check (seat between 0 and 7);

/** Il numero di posti è valido per il gioco? (l'Arcobaleno arriva a 8) */
create or replace function public.card_game_seats_allowed(p_game text, p_seats smallint)
returns boolean
language sql immutable
as $$
  select case
    when p_game = 'briscola' then p_seats in (2, 4)
    when p_game in ('tresette', 'tresette-perdere') then p_seats in (2, 4)
    when p_game = 'burraco' then p_seats in (2, 4)
    when p_game = 'arcobaleno' then p_seats between 2 and 8
    when p_game = 'blackjack' then p_seats in (2, 3, 4)
    else p_seats = public.card_game_seats(p_game)
  end;
$$;
