-- =========================================================
-- GamesLobby · scacchi online
--
-- Una riga di chess_games è sia la stanza (attesa, codice, inviti) sia la partita.
-- Le stanze sono gestite da funzioni SQL; le mosse dalla Edge Function "chess-game",
-- che le valida con il motore e aggiorna orologi, risultato e punteggio Elo.
-- I client leggono la riga (i due giocatori) ma non la scrivono mai direttamente.
-- =========================================================

create table public.chess_games (
  id               uuid primary key default gen_random_uuid(),
  code             text not null check (code ~ '^[A-Z2-9]{6}$'),
  host_id          uuid not null references public.profiles (id) on delete cascade,
  guest_id         uuid references public.profiles (id) on delete cascade,
  white_id         uuid references public.profiles (id) on delete set null,
  black_id         uuid references public.profiles (id) on delete set null,
  host_color       text not null default 'random' check (host_color in ('w', 'b', 'random')),
  -- Tempo di riflessione: 0 = senza orologio (partita per corrispondenza).
  base_ms          integer not null default 0 check (base_ms between 0 and 10800000),
  inc_ms           integer not null default 0 check (inc_ms between 0 and 180000),
  rated            boolean not null default true,
  status           text not null default 'lobby' check (status in ('lobby', 'playing', 'finished', 'cancelled')),
  state            jsonb not null default '{"start":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1","fen":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1","moves":[],"keys":["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"],"check":false,"result":null}'::jsonb,
  version          integer not null default 1,
  white_ms         integer,
  black_ms         integer,
  -- Da quando corre l'orologio di chi deve muovere.
  turn_started_at  timestamptz,
  draw_offer       text check (draw_offer in ('w', 'b')),
  rematch_offer    text check (rematch_offer in ('w', 'b')),
  rematch_id       uuid references public.chess_games (id) on delete set null,
  winner           text check (winner in ('w', 'b')),
  reason           text,
  white_rating     integer,
  black_rating     integer,
  white_delta      integer,
  black_delta      integer,
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  finished_at      timestamptz,
  updated_at       timestamptz not null default now()
);
create unique index chess_games_active_code_idx on public.chess_games (code) where status in ('lobby', 'playing');
create index chess_games_white_idx on public.chess_games (white_id);
create index chess_games_black_idx on public.chess_games (black_id);

create table public.chess_invites (
  game_id     uuid not null references public.chess_games (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (game_id, to_user)
);

-- Punteggio Elo: tutti lo vedono (classifica), solo il server lo aggiorna.
create table public.chess_ratings (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  rating      integer not null default 1200,
  peak        integer not null default 1200,
  games       integer not null default 0,
  wins        integer not null default 0,
  draws       integer not null default 0,
  losses      integer not null default 0,
  updated_at  timestamptz not null default now()
);

alter table public.chess_games enable row level security;
alter table public.chess_invites enable row level security;
alter table public.chess_ratings enable row level security;

create policy "Vedo le partite a scacchi in cui gioco o a cui sono invitato"
  on public.chess_games for select to authenticated
  using (
    (select auth.uid()) in (host_id, guest_id)
    or exists (select 1 from public.chess_invites i where i.game_id = id and i.to_user = (select auth.uid()))
  );
create policy "Vedo gli inviti a scacchi che mi riguardano"
  on public.chess_invites for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));
create policy "Punteggi di scacchi visibili a tutti"
  on public.chess_ratings for select to authenticated
  using (true);

-- ---------------------------------------------------------
-- STANZE
-- ---------------------------------------------------------

create or replace function public.create_chess_game(
  p_color text default 'random',
  p_base_ms integer default 600000,
  p_inc_ms integer default 0,
  p_rated boolean default true
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_code text;
  v_id uuid;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.chess_games where code = v_code and status in ('lobby', 'playing'));
  end loop;
  insert into public.chess_games (code, host_id, host_color, base_ms, inc_ms, rated)
  values (v_code, me, coalesce(p_color, 'random'), coalesce(p_base_ms, 0), coalesce(p_inc_ms, 0), coalesce(p_rated, true))
  returning id into v_id;
  return v_id;
end;
$$;

/** Entra con il codice: il secondo giocatore fa partire subito la partita. */
create or replace function public.join_chess_game(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  g public.chess_games;
  host_white boolean;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  select * into g from public.chess_games
  where code = upper(trim(p_code)) and status in ('lobby', 'playing')
  for update;
  if not found then raise exception 'room_not_found'; end if;
  if me in (g.host_id, g.guest_id) then return g.id; end if;
  if g.status <> 'lobby' then raise exception 'room_full'; end if;

  host_white := case g.host_color when 'w' then true when 'b' then false else random() < 0.5 end;
  update public.chess_games set
    guest_id = me,
    white_id = case when host_white then g.host_id else me end,
    black_id = case when host_white then me else g.host_id end,
    status = 'playing',
    white_ms = nullif(g.base_ms, 0),
    black_ms = nullif(g.base_ms, 0),
    started_at = now(),
    turn_started_at = now(),
    version = g.version + 1,
    updated_at = now()
  where id = g.id;
  delete from public.chess_invites where game_id = g.id;
  return g.id;
end;
$$;

/** Chi ha creato la stanza la chiude finché nessuno è entrato. */
create or replace function public.cancel_chess_game(p_game uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.chess_games set status = 'cancelled', finished_at = now(), updated_at = now(), version = version + 1
  where id = p_game and host_id = auth.uid() and status = 'lobby';
end;
$$;

create or replace function public.invite_to_chess_game(p_game uuid, p_friend uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.chess_games where id = p_game and host_id = auth.uid() and status = 'lobby') then
    raise exception 'not_member';
  end if;
  if not public.are_friends(auth.uid(), p_friend) then raise exception 'not_friends'; end if;
  insert into public.chess_invites (game_id, from_user, to_user)
  values (p_game, auth.uid(), p_friend)
  on conflict (game_id, to_user) do nothing;
end;
$$;

create or replace function public.dismiss_chess_invite(p_game uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.chess_invites where game_id = p_game and to_user = auth.uid();
$$;

create or replace function public.my_chess_invites()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'game_id', g.id, 'code', g.code, 'from_username', p.username,
    'base_ms', g.base_ms, 'inc_ms', g.inc_ms, 'rated', g.rated, 'created_at', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  from public.chess_invites i
  join public.chess_games g on g.id = i.game_id and g.status = 'lobby'
  join public.profiles p on p.id = i.from_user
  where i.to_user = auth.uid();
$$;

/** Le mie partite in attesa o in corso, con l'avversario e a chi tocca. */
create or replace function public.my_chess_games()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'game_id', g.id, 'code', g.code, 'status', g.status,
    'base_ms', g.base_ms, 'inc_ms', g.inc_ms,
    'my_color', case when g.white_id = auth.uid() then 'w' when g.black_id = auth.uid() then 'b' else null end,
    'turn', split_part(g.state->>'fen', ' ', 2),
    'moves', jsonb_array_length(g.state->'moves'),
    'opponent', (select username from public.profiles where id = case when g.host_id = auth.uid() then g.guest_id else g.host_id end)
  ) order by g.updated_at desc), '[]'::jsonb)
  from public.chess_games g
  where auth.uid() in (g.host_id, g.guest_id) and g.status in ('lobby', 'playing');
$$;

/** Ora del server in millisecondi: i client la usano per allineare gli orologi della partita. */
create or replace function public.server_now_ms()
returns bigint
language sql stable
as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

-- ---------------------------------------------------------
-- PUNTEGGIO ELO
-- ---------------------------------------------------------

create or replace function public.my_chess_rating()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select to_jsonb(r) - 'user_id' from public.chess_ratings r where r.user_id = auth.uid()),
    jsonb_build_object('rating', 1200, 'peak', 1200, 'games', 0, 'wins', 0, 'draws', 0, 'losses', 0)
  );
$$;

create or replace function public.chess_leaderboard(p_limit integer default 50)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x.rating desc, x.games desc), '[]'::jsonb)
  from (
    select r.user_id, p.username, p.avatar_url, r.rating, r.games, r.wins, r.draws, r.losses
    from public.chess_ratings r join public.profiles p on p.id = r.user_id
    where r.games > 0 and p.username is not null
    order by r.rating desc, r.games desc
    limit least(coalesce(p_limit, 50), 100)
  ) x;
$$;

/**
 * Aggiorna l'Elo dopo una partita finita (una volta sola). La chiama la Edge Function.
 * K = 40 per le prime 30 partite, poi 20. Le partite con meno di 2 mosse non contano.
 */
create or replace function public.apply_chess_result(p_game uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  g public.chess_games;
  rw integer;
  rb integer;
  gw integer;
  gb integer;
  sw numeric;
  ew numeric;
  dw integer;
  db integer;
begin
  select * into g from public.chess_games where id = p_game for update;
  if not found or g.status <> 'finished' or g.white_delta is not null then return; end if;
  if not g.rated or g.white_id is null or g.black_id is null or jsonb_array_length(g.state->'moves') < 2 then return; end if;

  insert into public.chess_ratings (user_id) values (g.white_id), (g.black_id) on conflict (user_id) do nothing;
  select rating, games into rw, gw from public.chess_ratings where user_id = g.white_id for update;
  select rating, games into rb, gb from public.chess_ratings where user_id = g.black_id for update;

  sw := case g.winner when 'w' then 1 when 'b' then 0 else 0.5 end;
  ew := 1 / (1 + power(10::numeric, (rb - rw) / 400.0));
  dw := round((case when gw < 30 then 40 else 20 end) * (sw - ew));
  db := round((case when gb < 30 then 40 else 20 end) * ((1 - sw) - (1 - ew)));

  update public.chess_ratings set
    rating = rating + dw, peak = greatest(peak, rating + dw), games = games + 1,
    wins = wins + (sw = 1)::int, draws = draws + (sw = 0.5)::int, losses = losses + (sw = 0)::int,
    updated_at = now()
  where user_id = g.white_id;
  update public.chess_ratings set
    rating = rating + db, peak = greatest(peak, rating + db), games = games + 1,
    wins = wins + (sw = 0)::int, draws = draws + (sw = 0.5)::int, losses = losses + (sw = 1)::int,
    updated_at = now()
  where user_id = g.black_id;

  update public.chess_games set
    white_rating = rw, black_rating = rb, white_delta = dw, black_delta = db, updated_at = now()
  where id = p_game;
end;
$$;
revoke execute on function public.apply_chess_result(uuid) from public, anon, authenticated;
grant execute on function public.apply_chess_result(uuid) to service_role;

-- ---------------------------------------------------------
-- REALTIME
-- ---------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.chess_games, public.chess_invites;
  end if;
end;
$$;
