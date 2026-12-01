-- =========================================================
-- GamesLobby · online di "Indovina la parola" e "Indovina la bandiera"
--
-- Sfida da 2 a 4 giocatori: tutti hanno la stessa parola (o bandiera) e giocano ognuno per conto suo.
-- Vince chi indovina con meno tentativi; a parità, chi ci ha messo meno.
-- La soluzione sta in puzzle_room_secrets (nessuna policy) e i tentativi li valuta il server.
-- Gli avversari vedono solo i progressi (puzzle_room_players.pattern): per le parole i colori, per le
-- bandiere la vicinanza in percentuale. Ognuno vede i propri tentativi in puzzle_room_boards.
--
-- Le parole e gli stati (colori delle bandiere, coordinate) li carica 20261205000002_puzzle_data.sql.
-- =========================================================

create table if not exists public.puzzle_words (
  word    text primary key check (word ~ '^[a-z]{5}$'),
  answer  boolean not null default false
);
alter table public.puzzle_words enable row level security;

create table if not exists public.puzzle_countries (
  code    text primary key,
  lat     double precision not null,
  lng     double precision not null,
  -- 40 colori esadecimali (griglia 8×5, riga per riga) separati da spazi, "-" = trasparente
  colors  text not null
);
alter table public.puzzle_countries enable row level security;

create table public.puzzle_rooms (
  id           uuid primary key default gen_random_uuid(),
  code         text not null check (code ~ '^[A-Z2-9]{6}$'),
  game         text not null check (game in ('flags', 'words')),
  host_id      uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  rematch_id   uuid references public.puzzle_rooms (id) on delete set null,
  rematch_by   uuid references public.profiles (id) on delete set null
);
create unique index puzzle_rooms_active_code_idx on public.puzzle_rooms (code) where status <> 'finished';

create table public.puzzle_room_secrets (
  room_id  uuid primary key references public.puzzle_rooms (id) on delete cascade,
  target   text not null
);
alter table public.puzzle_room_secrets enable row level security;

create table public.puzzle_room_players (
  room_id      uuid not null references public.puzzle_rooms (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  joined_at    timestamptz not null default now(),
  attempts     smallint not null default 0,
  -- progressi visibili a tutti: parole = esiti ("rpa.." per tentativo), bandiere = vicinanza in %
  pattern      jsonb not null default '[]',
  status       text not null default 'playing' check (status in ('playing', 'won', 'lost')),
  finished_at  timestamptz,
  left_at      timestamptz,
  primary key (room_id, user_id)
);

-- Tentativi di ogni giocatore: li vede solo lui.
create table public.puzzle_room_boards (
  room_id   uuid not null,
  user_id   uuid not null,
  guesses   jsonb not null default '[]',
  revealed  smallint[] not null default '{}',
  primary key (room_id, user_id),
  foreign key (room_id, user_id) references public.puzzle_room_players (room_id, user_id) on delete cascade
);
alter table public.puzzle_room_boards enable row level security;

create table public.puzzle_room_invites (
  room_id     uuid not null references public.puzzle_rooms (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (room_id, to_user)
);

create or replace function public.is_puzzle_room_member(p_room uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.puzzle_room_players where room_id = p_room and user_id = auth.uid());
$$;

alter table public.puzzle_rooms enable row level security;
alter table public.puzzle_room_players enable row level security;
alter table public.puzzle_room_invites enable row level security;

create policy "Vedo le mie stanze di parole e bandiere"
  on public.puzzle_rooms for select to authenticated
  using (
    public.is_puzzle_room_member(id)
    or exists (select 1 from public.puzzle_room_invites i where i.room_id = id and i.to_user = (select auth.uid()))
  );
create policy "Vedo i giocatori delle mie stanze di parole e bandiere"
  on public.puzzle_room_players for select to authenticated
  using (public.is_puzzle_room_member(room_id));
create policy "Vedo gli inviti a parole e bandiere che mi riguardano"
  on public.puzzle_room_invites for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));

-- ---------------------------------------------------------
-- LOGICA DEI GIOCHI
-- ---------------------------------------------------------

create schema if not exists private;

/** Esiti di una parola: per ogni lettera r = al posto giusto, p = presente altrove, a = assente. */
create or replace function private.word_marks(g text, a text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  res text[] := array['a', 'a', 'a', 'a', 'a'];
  left_count jsonb := '{}';
  ch text;
  n int;
begin
  for i in 1..5 loop
    if substr(g, i, 1) = substr(a, i, 1) then
      res[i] := 'r';
    else
      ch := substr(a, i, 1);
      left_count := jsonb_set(left_count, array[ch], to_jsonb(coalesce((left_count ->> ch)::int, 0) + 1));
    end if;
  end loop;
  for i in 1..5 loop
    if res[i] <> 'r' then
      ch := substr(g, i, 1);
      n := coalesce((left_count ->> ch)::int, 0);
      if n > 0 then
        res[i] := 'p';
        left_count := jsonb_set(left_count, array[ch], to_jsonb(n - 1));
      end if;
    end if;
  end loop;
  return array_to_string(res, '');
end;
$$;

/** Distanza in km tra i centri di due stati. */
create or replace function private.country_km(a text, b text)
returns int
language sql stable set search_path = ''
as $$
  select round(2 * 6371 * asin(sqrt(
    power(sin(radians(y.lat - x.lat) / 2), 2) +
    cos(radians(x.lat)) * cos(radians(y.lat)) * power(sin(radians(y.lng - x.lng) / 2), 2)
  )))::int
  from public.puzzle_countries x, public.puzzle_countries y
  where x.code = a and y.code = b;
$$;

/** Due colori "uguali" a occhio (stessa soglia dell'app). */
create or replace function private.same_color(a text, b text)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  dr int; dg int; db int;
begin
  if a = '-' or b = '-' or a is null or b is null then return false; end if;
  dr := ('x' || substr(a, 1, 2))::bit(8)::int - ('x' || substr(b, 1, 2))::bit(8)::int;
  dg := ('x' || substr(a, 3, 2))::bit(8)::int - ('x' || substr(b, 3, 2))::bit(8)::int;
  db := ('x' || substr(a, 5, 2))::bit(8)::int - ('x' || substr(b, 5, 2))::bit(8)::int;
  return sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) < 130;
end;
$$;

/** Quadratino 2×2 scoperto all'inizio (indici 0..39 della griglia 8×5). */
create or replace function private.flag_start_block()
returns smallint[]
language plpgsql volatile set search_path = ''
as $$
declare
  c0 int := floor(random() * 7);
  r0 int := floor(random() * 4);
begin
  return array[r0 * 8 + c0, r0 * 8 + c0 + 1, (r0 + 1) * 8 + c0, (r0 + 1) * 8 + c0 + 1]::smallint[];
end;
$$;

revoke execute on function private.word_marks(text, text) from public, anon, authenticated;
revoke execute on function private.country_km(text, text) from public, anon, authenticated;
revoke execute on function private.same_color(text, text) from public, anon, authenticated;
revoke execute on function private.flag_start_block() from public, anon, authenticated;

-- ---------------------------------------------------------
-- STANZE
-- ---------------------------------------------------------

create or replace function public.create_puzzle_room(p_game text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_code text;
  v_room uuid;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_game not in ('flags', 'words') then raise exception 'invalid_game'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.puzzle_rooms where code = v_code and status <> 'finished');
  end loop;
  insert into public.puzzle_rooms (code, game, host_id) values (v_code, p_game, me) returning id into v_room;
  insert into public.puzzle_room_players (room_id, user_id) values (v_room, me);
  insert into public.puzzle_room_boards (room_id, user_id) values (v_room, me);
  return v_room;
end;
$$;

create or replace function public.join_puzzle_room(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.puzzle_rooms;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  select * into r from public.puzzle_rooms where code = upper(trim(p_code)) and status <> 'finished' for update;
  if not found then raise exception 'room_not_found'; end if;
  if exists (select 1 from public.puzzle_room_players where room_id = r.id and user_id = me) then
    return r.id;
  end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if (select count(*) from public.puzzle_room_players where room_id = r.id) >= 4 then raise exception 'room_full'; end if;
  insert into public.puzzle_room_players (room_id, user_id) values (r.id, me);
  insert into public.puzzle_room_boards (room_id, user_id) values (r.id, me);
  delete from public.puzzle_room_invites where room_id = r.id and to_user = me;
  return r.id;
end;
$$;

/** Chiude la partita se tutti hanno finito (indovinato, finito i tentativi o abbandonato). */
create or replace function private.puzzle_check_end(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.puzzle_room_players where room_id = p_room and status = 'playing') then
    update public.puzzle_rooms set status = 'finished', finished_at = now() where id = p_room and status = 'playing';
  end if;
end;
$$;
revoke execute on function private.puzzle_check_end(uuid) from public, anon, authenticated;

/**
 * Esce dalla stanza. In attesa: se esce chi l'ha creata la stanza si chiude.
 * Durante la partita: si abbandona (conta come persa).
 */
create or replace function public.leave_puzzle_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.puzzle_rooms;
begin
  select * into r from public.puzzle_rooms where id = p_room for update;
  if not found then return; end if;
  if r.status = 'lobby' then
    if r.host_id = auth.uid() then
      delete from public.puzzle_rooms where id = p_room;
    else
      delete from public.puzzle_room_players where room_id = p_room and user_id = auth.uid();
    end if;
  elsif r.status = 'playing' then
    update public.puzzle_room_players
      set status = case when status = 'playing' then 'lost' else status end,
          finished_at = coalesce(finished_at, now()),
          left_at = now()
      where room_id = p_room and user_id = auth.uid();
    perform private.puzzle_check_end(p_room);
  end if;
end;
$$;

create or replace function public.invite_to_puzzle_room(p_room uuid, p_friend uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_puzzle_room_member(p_room) then raise exception 'not_member'; end if;
  if not exists (select 1 from public.puzzle_rooms where id = p_room and status = 'lobby') then
    raise exception 'room_already_started';
  end if;
  if not public.are_friends(auth.uid(), p_friend) then raise exception 'not_friends'; end if;
  insert into public.puzzle_room_invites (room_id, from_user, to_user)
  values (p_room, auth.uid(), p_friend)
  on conflict (room_id, to_user) do nothing;
end;
$$;

create or replace function public.dismiss_puzzle_invite(p_room uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.puzzle_room_invites where room_id = p_room and to_user = auth.uid();
$$;

create or replace function public.my_puzzle_invites()
returns table (room_id uuid, code text, game text, from_username text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.code, r.game, p.username, i.created_at
  from public.puzzle_room_invites i
  join public.puzzle_rooms r on r.id = i.room_id
  join public.profiles p on p.id = i.from_user
  where i.to_user = auth.uid() and r.status = 'lobby'
  order by i.created_at desc;
$$;

/** Stanze in cui sto giocando o aspettando (per riprenderle). */
create or replace function public.my_puzzle_rooms(p_game text)
returns table (room_id uuid, code text, status text, players bigint)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.code, r.status, (select count(*) from public.puzzle_room_players x where x.room_id = r.id)
  from public.puzzle_rooms r
  join public.puzzle_room_players me on me.room_id = r.id and me.user_id = auth.uid() and me.left_at is null
  where r.game = p_game and r.status in ('lobby', 'playing')
  order by r.created_at desc;
$$;

create or replace function public.start_puzzle_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.puzzle_rooms;
  v_target text;
  v_block smallint[];
begin
  select * into r from public.puzzle_rooms where id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.host_id <> auth.uid() then raise exception 'not_host'; end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if (select count(*) from public.puzzle_room_players where room_id = p_room) < 2 then
    raise exception 'not_enough_players';
  end if;
  if r.game = 'words' then
    select word into v_target from public.puzzle_words where answer order by random() limit 1;
  else
    select code into v_target from public.puzzle_countries order by random() limit 1;
  end if;
  if v_target is null then raise exception 'puzzle_data_missing'; end if;
  insert into public.puzzle_room_secrets (room_id, target) values (p_room, v_target);
  -- bandiere: tutti partono dallo stesso quadratino scoperto
  v_block := case when r.game = 'flags' then private.flag_start_block() else '{}'::smallint[] end;
  update public.puzzle_room_boards set guesses = '[]', revealed = v_block where room_id = p_room;
  update public.puzzle_rooms set status = 'playing', started_at = now() where id = p_room;
  delete from public.puzzle_room_invites where room_id = p_room;
end;
$$;

/** Stato della stanza per chi la guarda: giocatori, progressi e i miei tentativi. */
create or replace function public.get_puzzle_room(p_room uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r public.puzzle_rooms;
  me public.puzzle_room_players;
  b public.puzzle_room_boards;
  v_target text;
begin
  select * into r from public.puzzle_rooms where id = p_room;
  if not found then raise exception 'room_not_found'; end if;
  if not public.is_puzzle_room_member(p_room) then raise exception 'not_member'; end if;
  select * into me from public.puzzle_room_players where room_id = p_room and user_id = auth.uid();
  select * into b from public.puzzle_room_boards where room_id = p_room and user_id = auth.uid();
  select target into v_target from public.puzzle_room_secrets where room_id = p_room;
  return jsonb_build_object(
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'game', r.game, 'host_id', r.host_id, 'status', r.status,
      'started_at', r.started_at, 'finished_at', r.finished_at, 'rematch_id', r.rematch_id, 'rematch_by', r.rematch_by
    ),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'username', pr.username, 'avatar_url', pr.avatar_url,
        'attempts', p.attempts, 'pattern', p.pattern, 'status', p.status,
        'finished_at', p.finished_at, 'left', p.left_at is not null
      ) order by p.joined_at)
      from public.puzzle_room_players p join public.profiles pr on pr.id = p.user_id
      where p.room_id = p_room
    ), '[]'),
    'me', jsonb_build_object('guesses', coalesce(b.guesses, '[]'), 'revealed', coalesce(to_jsonb(b.revealed), '[]')),
    -- bandiere: lo stato serve per mostrare l'immagine (si vede solo la parte scoperta);
    -- parole: la soluzione solo a partita finita (per me o per tutti)
    'target', case
      when r.game = 'flags' and r.status <> 'lobby' then v_target
      when r.game = 'words' and (r.status = 'finished' or me.status <> 'playing') then v_target
      else null
    end
  );
end;
$$;

/** Un tentativo: lo valuta il server e aggiorna i miei tentativi e i progressi visibili agli altri. */
create or replace function public.puzzle_guess(p_room uuid, p_value text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.puzzle_rooms;
  pl public.puzzle_room_players;
  b public.puzzle_room_boards;
  v_target text;
  v text := lower(trim(p_value));
  v_marks text;
  v_won boolean;
  v_lost boolean;
  v_revealed smallint[];
  v_prox int;
  t_colors text[];
  g_colors text[];
  cand int[];
  covered int[];
  pick int;
  k int;
begin
  select * into r from public.puzzle_rooms where id = p_room;
  if not found then raise exception 'room_not_found'; end if;
  if r.status <> 'playing' then raise exception 'room_not_playing'; end if;
  select * into pl from public.puzzle_room_players where room_id = p_room and user_id = me for update;
  if not found then raise exception 'not_member'; end if;
  if pl.status <> 'playing' then raise exception 'player_out'; end if;
  select * into b from public.puzzle_room_boards where room_id = p_room and user_id = me for update;
  select target into v_target from public.puzzle_room_secrets where room_id = p_room;

  if r.game = 'words' then
    if v !~ '^[a-z]{5}$' then raise exception 'invalid_word'; end if;
    if not exists (select 1 from public.puzzle_words where word = v) then raise exception 'unknown_word'; end if;
    if exists (select 1 from jsonb_array_elements(b.guesses) e where e ->> 'w' = v) then raise exception 'already_tried'; end if;
    v_marks := private.word_marks(v, v_target);
    v_won := v = v_target;
    v_lost := not v_won and pl.attempts + 1 >= 6;
    update public.puzzle_room_boards set guesses = guesses || jsonb_build_object('w', v, 'm', v_marks)
      where room_id = p_room and user_id = me;
    update public.puzzle_room_players set
      attempts = attempts + 1,
      pattern = pattern || to_jsonb(v_marks),
      status = case when v_won then 'won' when v_lost then 'lost' else 'playing' end,
      finished_at = case when v_won or v_lost then now() else null end
      where room_id = p_room and user_id = me;
  else
    if not exists (select 1 from public.puzzle_countries where code = v) then raise exception 'unknown_country'; end if;
    if exists (select 1 from jsonb_array_elements(b.guesses) e where e ->> 'c' = v) then raise exception 'already_tried'; end if;
    v_won := v = v_target;
    v_lost := not v_won and pl.attempts + 1 >= 6;
    v_prox := case when v_won then 100 else greatest(0, round(100 * (1 - private.country_km(v, v_target) / 20000.0)))::int end;
    if v_won or v_lost then
      v_revealed := array(select generate_series(0, 39))::smallint[];
    else
      v_revealed := b.revealed;
      select string_to_array(colors, ' ') into t_colors from public.puzzle_countries where code = v_target;
      select string_to_array(colors, ' ') into g_colors from public.puzzle_countries where code = v;
      -- fino a 3 caselle coperte dello stesso colore, scelte a caso…
      cand := array(
        select i - 1 from generate_series(1, 40) i
        where not ((i - 1)::smallint = any (v_revealed)) and private.same_color(t_colors[i], g_colors[i])
        order by random() limit 3
      );
      v_revealed := v_revealed || cand::smallint[];
      -- …e una a caso
      covered := array(select i from generate_series(0, 39) i where not (i::smallint = any (v_revealed)) order by random() limit 1);
      v_revealed := v_revealed || covered::smallint[];
    end if;
    update public.puzzle_room_boards set
      guesses = guesses || jsonb_build_object('c', v, 'p', v_prox),
      revealed = v_revealed
      where room_id = p_room and user_id = me;
    update public.puzzle_room_players set
      attempts = attempts + 1,
      pattern = pattern || to_jsonb(v_prox),
      status = case when v_won then 'won' when v_lost then 'lost' else 'playing' end,
      finished_at = case when v_won or v_lost then now() else null end
      where room_id = p_room and user_id = me;
  end if;
  perform private.puzzle_check_end(p_room);
end;
$$;

/** Rigioca: nuova stanza con lo stesso gioco (chi preme per primo la crea, gli altri ci entrano). */
create or replace function public.rematch_puzzle_room(p_room uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.puzzle_rooms;
  nr public.puzzle_rooms;
  v_new uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into r from public.puzzle_rooms where id = p_room for update;
  if not found or not public.is_puzzle_room_member(p_room) then raise exception 'not_member'; end if;
  if r.status <> 'finished' then raise exception 'room_not_finished'; end if;
  if r.rematch_id is not null then
    select * into nr from public.puzzle_rooms where id = r.rematch_id;
    if found and nr.status <> 'finished' then
      return public.join_puzzle_room(nr.code);
    end if;
  end if;
  v_new := public.create_puzzle_room(r.game);
  update public.puzzle_rooms set rematch_id = v_new, rematch_by = me where id = p_room;
  insert into public.puzzle_room_invites (room_id, from_user, to_user)
  select v_new, me, p.user_id from public.puzzle_room_players p
  where p.room_id = p_room and p.user_id <> me and p.left_at is null
  on conflict do nothing;
  return v_new;
end;
$$;

-- ---------------------------------------------------------
-- NOTIFICHE PUSH PER GLI INVITI
-- ---------------------------------------------------------
create or replace function private.on_puzzle_invite()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  name text;
  r public.puzzle_rooms;
begin
  select username into name from public.profiles where id = new.from_user;
  select * into r from public.puzzle_rooms where id = new.room_id;
  if not found then return new; end if;
  perform private.notify_user(
    new.to_user,
    'Invito a giocare',
    '@' || coalesce(name, 'Un amico') || ' ti sfida a ' ||
      case r.game when 'flags' then 'Indovina la bandiera' else 'Indovina la parola' end,
    jsonb_build_object('url', case r.game when 'flags' then '/flags/online' else '/words/online' end)
  );
  return new;
end;
$$;

drop trigger if exists puzzle_room_invites_notify on public.puzzle_room_invites;
create trigger puzzle_room_invites_notify
  after insert on public.puzzle_room_invites
  for each row execute function private.on_puzzle_invite();

-- ---------------------------------------------------------
-- REALTIME
-- ---------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.puzzle_rooms, public.puzzle_room_players, public.puzzle_room_invites;
  end if;
end;
$$;
