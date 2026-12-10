-- =========================================================
-- GamesLobby · Arcobaleno online
--
-- Le stanze di carte accolgono l'Arcobaleno: da 2 a 4 giocatori, ognuno per sé; i posti liberi li occupa il
-- computer. Chi crea la stanza sceglie a quanti punti si gioca (goal = 150, 300 o 500; null = 500).
-- La partita la arbitra la Edge Function card-game, come gli altri giochi di carte: va ripubblicata con la
-- versione che contiene l'Arcobaleno (npm run build:edge).
-- =========================================================

-- le stanze accettano anche l'Arcobaleno
alter table public.card_rooms drop constraint if exists card_rooms_game_check;
alter table public.card_rooms add constraint card_rooms_game_check check (game in (
  'briscola', 'centocinquantuno', 'scopa', 'scopa-accusa', 'scopone',
  'tresette', 'tresette-perdere', 'scala40', 'burraco', 'arcobaleno', 'texas', 'blackjack'));

/** Il numero di posti è valido per il gioco? */
create or replace function public.card_game_seats_allowed(p_game text, p_seats smallint)
returns boolean
language sql immutable
as $$
  select case
    when p_game = 'briscola' then p_seats in (2, 4)
    when p_game in ('tresette', 'tresette-perdere') then p_seats in (2, 4)
    when p_game = 'burraco' then p_seats in (2, 4)
    when p_game = 'arcobaleno' then p_seats in (2, 3, 4)
    when p_game = 'blackjack' then p_seats in (2, 3, 4)
    else p_seats = public.card_game_seats(p_game)
  end;
$$;

/** La lunghezza scelta è valida per il gioco? (null = quella predefinita; nel poker sono le fiches iniziali) */
create or replace function public.card_game_goal_allowed(p_game text, p_goal smallint)
returns boolean
language sql immutable
as $$
  select case
    when p_goal is null then true
    when p_game = 'briscola' then p_goal in (1, 2, 3)
    when p_game in ('tresette', 'tresette-perdere') then p_goal in (21, 31)
    when p_game = 'burraco' then p_goal in (1005, 1505, 2005)
    when p_game = 'arcobaleno' then p_goal in (150, 300, 500)
    when p_game = 'blackjack' then p_goal in (2500, 5000, 10000)
    when p_game = 'texas' then p_goal in (500, 1000, 2500, 5000, 10000)
    else false
  end;
$$;

/** Nome del gioco nelle notifiche e negli inviti in chat (aggiunto l'Arcobaleno). */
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
    when 'burraco' then 'Burraco'
    when 'arcobaleno' then 'Arcobaleno'
    when 'texas' then 'Texas Hold''em'
    when 'blackjack' then 'Blackjack'
    else p_game
  end;
$$;
