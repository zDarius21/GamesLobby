-- =========================================================
-- GamesLobby · giochi di carte online
--
-- Le stanze (attesa, posti, inviti) sono gestite da funzioni SQL.
-- La partita vera è gestita dalla Edge Function "card-game": il server tiene lo stato
-- completo in card_games (nessuna policy: i client non lo vedono mai) e scrive per ogni
-- giocatore una "vista" in card_views con le sole carte che può vedere.
-- I posti liberi sono occupati da giocatori automatici.
-- =========================================================

create table public.card_rooms (
  id           uuid primary key default gen_random_uuid(),
  code         text not null check (code ~ '^[A-Z2-9]{6}$'),
  game         text not null check (game in (
                 'briscola', 'centocinquantuno', 'scopa', 'scopa-accusa', 'scopone',
                 'tresette', 'tresette-perdere', 'scala40', 'texas')),
  host_id      uuid not null references public.profiles (id) on delete cascade,
  bot_level    text not null default 'medium' check (bot_level in ('easy', 'medium', 'hard')),
  seats        smallint not null check (seats between 2 and 4),
  status       text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz
);
create unique index card_rooms_active_code_idx on public.card_rooms (code) where status <> 'finished';

create table public.card_room_players (
  room_id    uuid not null references public.card_rooms (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  seat       smallint not null check (seat between 0 and 3),
  joined_at  timestamptz not null default now(),
  left_at    timestamptz,
  primary key (room_id, user_id),
  unique (room_id, seat)
);

-- Stato completo della partita: solo la Edge Function (service role) lo legge e lo scrive.
create table public.card_games (
  room_id     uuid primary key references public.card_rooms (id) on delete cascade,
  state       jsonb not null,
  version     integer not null default 1,
  bots        smallint[] not null default '{}',
  ready       smallint[] not null default '{}',
  updated_at  timestamptz not null default now()
);
alter table public.card_games enable row level security;

-- Vista personale: ognuno legge solo la propria.
create table public.card_views (
  room_id     uuid not null references public.card_rooms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  seat        smallint not null,
  view        jsonb not null,
  meta        jsonb not null default '{}',
  version     integer not null,
  updated_at  timestamptz not null default now(),
  primary key (room_id, user_id)
);
alter table public.card_views enable row level security;
create policy "Vedo solo la mia vista"
  on public.card_views for select to authenticated
  using (user_id = (select auth.uid()));

create table public.card_room_invites (
  room_id     uuid not null references public.card_rooms (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (room_id, to_user)
);

create or replace function public.is_card_room_member(p_room uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.card_room_players where room_id = p_room and user_id = auth.uid());
$$;

alter table public.card_rooms enable row level security;
alter table public.card_room_players enable row level security;
alter table public.card_room_invites enable row level security;

create policy "Vedo le stanze di carte di cui faccio parte o a cui sono invitato"
  on public.card_rooms for select to authenticated
  using (
    public.is_card_room_member(id)
    or exists (select 1 from public.card_room_invites i where i.room_id = id and i.to_user = (select auth.uid()))
  );
create policy "Vedo i giocatori delle mie stanze di carte"
  on public.card_room_players for select to authenticated
  using (public.is_card_room_member(room_id));
create policy "Vedo gli inviti alle stanze di carte che mi riguardano"
  on public.card_room_invites for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));

-- ---------------------------------------------------------
-- FUNZIONI DELLE STANZE
-- ---------------------------------------------------------

create or replace function public.card_game_seats(p_game text)
returns smallint
language sql immutable
as $$
  select (case when p_game in ('scopone', 'tresette', 'tresette-perdere', 'texas') then 4 else 2 end)::smallint;
$$;

create or replace function public.create_card_room(p_game text, p_level text default 'medium')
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
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.card_rooms where code = v_code and status <> 'finished');
  end loop;
  insert into public.card_rooms (code, game, host_id, bot_level, seats)
  values (v_code, p_game, me, coalesce(p_level, 'medium'), public.card_game_seats(p_game))
  returning id into v_room;
  insert into public.card_room_players (room_id, user_id, seat) values (v_room, me, 0);
  return v_room;
end;
$$;

create or replace function public.join_card_room(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.card_rooms;
  v_seat smallint;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  select * into r from public.card_rooms
  where code = upper(trim(p_code)) and status <> 'finished'
  for update;
  if not found then raise exception 'room_not_found'; end if;
  if exists (select 1 from public.card_room_players where room_id = r.id and user_id = me) then
    return r.id;
  end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  select min(s)::smallint into v_seat from generate_series(0, r.seats - 1) s
  where s not in (select seat from public.card_room_players where room_id = r.id);
  if v_seat is null then raise exception 'room_full'; end if;
  insert into public.card_room_players (room_id, user_id, seat) values (r.id, me, v_seat);
  delete from public.card_room_invites where room_id = r.id and to_user = me;
  return r.id;
end;
$$;

/** Cambia posto mentre si aspetta (es. per scegliere il compagno). */
create or replace function public.choose_card_seat(p_room uuid, p_seat smallint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.card_rooms;
begin
  select * into r from public.card_rooms where id = p_room for update;
  if not found or not public.is_card_room_member(p_room) then raise exception 'not_member'; end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if p_seat < 0 or p_seat >= r.seats then raise exception 'invalid_seat'; end if;
  if exists (select 1 from public.card_room_players where room_id = p_room and seat = p_seat) then
    raise exception 'seat_taken';
  end if;
  update public.card_room_players set seat = p_seat where room_id = p_room and user_id = auth.uid();
end;
$$;

/** Esce da una stanza in attesa; se esce chi l'ha creata, la stanza viene chiusa. */
create or replace function public.leave_card_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.card_rooms;
begin
  select * into r from public.card_rooms where id = p_room for update;
  if not found then return; end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if r.host_id = auth.uid() then
    delete from public.card_rooms where id = p_room;
  else
    delete from public.card_room_players where room_id = p_room and user_id = auth.uid();
  end if;
end;
$$;

create or replace function public.invite_to_card_room(p_room uuid, p_friend uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_card_room_member(p_room) then raise exception 'not_member'; end if;
  if not public.are_friends(auth.uid(), p_friend) then raise exception 'not_friends'; end if;
  insert into public.card_room_invites (room_id, from_user, to_user)
  values (p_room, auth.uid(), p_friend)
  on conflict (room_id, to_user) do nothing;
end;
$$;

create or replace function public.dismiss_card_invite(p_room uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.card_room_invites where room_id = p_room and to_user = auth.uid();
$$;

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
    'seats', r.seats, 'status', r.status,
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

create or replace function public.my_card_invites()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id', r.id, 'code', r.code, 'game', r.game,
    'from_username', p.username, 'created_at', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  from public.card_room_invites i
  join public.card_rooms r on r.id = i.room_id and r.status = 'lobby'
  join public.profiles p on p.id = i.from_user
  where i.to_user = auth.uid();
$$;

create or replace function public.my_card_rooms()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id', r.id, 'code', r.code, 'game', r.game, 'status', r.status,
    'players', (select count(*) from public.card_room_players x where x.room_id = r.id and x.left_at is null),
    'seats', r.seats
  ) order by r.created_at desc), '[]'::jsonb)
  from public.card_rooms r
  join public.card_room_players me on me.room_id = r.id and me.user_id = auth.uid() and me.left_at is null
  where r.status in ('lobby', 'playing');
$$;

-- ---------------------------------------------------------
-- REALTIME
-- ---------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.card_rooms, public.card_room_players, public.card_views, public.card_room_invites;
  end if;
end;
$$;
