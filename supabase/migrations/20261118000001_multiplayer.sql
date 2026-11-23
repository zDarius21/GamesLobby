-- =========================================================
-- Sudoku+ · Fase 2: amicizie e stanze multiplayer
--
-- Principio di sicurezza: i client non vedono MAI le soluzioni.
-- Tutte le scritture passano da funzioni "security definer" che validano
-- ogni operazione; le tabelle hanno solo policy di lettura.
-- =========================================================

-- ---------------------------------------------------------
-- AMICIZIE
-- ---------------------------------------------------------
create table public.friendships (
  id            uuid primary key default gen_random_uuid(),
  requester_id  uuid not null references public.profiles (id) on delete cascade,
  addressee_id  uuid not null references public.profiles (id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  constraint not_self check (requester_id <> addressee_id)
);

-- Una sola relazione per coppia, in qualunque direzione.
create unique index friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id);

alter table public.friendships enable row level security;

create policy "Vedo le amicizie che mi riguardano"
  on public.friendships for select
  to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.friendships
    where status = 'accepted'
      and least(requester_id, addressee_id) = least(a, b)
      and greatest(requester_id, addressee_id) = greatest(a, b)
  );
$$;

/** Invia una richiesta. Se l'altro me l'aveva già mandata, diventiamo subito amici. */
create or replace function public.send_friend_request(p_username text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target uuid;
  f public.friendships;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select id into target from public.profiles where username = lower(trim(p_username));
  if target is null then raise exception 'user_not_found'; end if;
  if target = me then raise exception 'cannot_add_self'; end if;

  select * into f from public.friendships
  where least(requester_id, addressee_id) = least(me, target)
    and greatest(requester_id, addressee_id) = greatest(me, target);

  if found then
    if f.status = 'accepted' then return 'already_friends'; end if;
    if f.requester_id = me then return 'already_sent'; end if;
    update public.friendships set status = 'accepted', responded_at = now() where id = f.id;
    return 'accepted';
  end if;

  insert into public.friendships (requester_id, addressee_id) values (me, target);
  return 'sent';
end;
$$;

create or replace function public.respond_friend_request(p_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_accept then
    update public.friendships set status = 'accepted', responded_at = now()
    where id = p_id and addressee_id = auth.uid() and status = 'pending';
  else
    delete from public.friendships
    where id = p_id and addressee_id = auth.uid() and status = 'pending';
  end if;
  if not found then raise exception 'request_not_found'; end if;
end;
$$;

/** Rimuove un amico o annulla una richiesta inviata. */
create or replace function public.remove_friendship(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.friendships where id = p_id and auth.uid() in (requester_id, addressee_id);
  if not found then raise exception 'request_not_found'; end if;
end;
$$;

create or replace function public.list_friendships()
returns table (
  id uuid, status text, direction text,
  user_id uuid, username text, avatar_url text, created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.status,
         case when f.requester_id = auth.uid() then 'outgoing' else 'incoming' end,
         p.id, p.username, p.avatar_url, f.created_at
  from public.friendships f
  join public.profiles p
    on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where auth.uid() in (f.requester_id, f.addressee_id)
  order by p.username;
$$;

-- ---------------------------------------------------------
-- BANCA DEI PUZZLE (riempita da 20261118000002_puzzle_bank.sql)
-- ---------------------------------------------------------
create table public.puzzle_bank (
  id          serial primary key,
  difficulty  text not null check (difficulty in ('easy', 'medium', 'hard', 'expert')),
  puzzle      text not null check (puzzle ~ '^[0-9]{81}$'),
  solution    text not null check (solution ~ '^[1-9]{81}$')
);
create index puzzle_bank_difficulty_idx on public.puzzle_bank (difficulty);
alter table public.puzzle_bank enable row level security;  -- nessuna policy: invisibile ai client

-- ---------------------------------------------------------
-- STANZE
-- ---------------------------------------------------------
create table public.rooms (
  id           uuid primary key default gen_random_uuid(),
  code         text not null check (code ~ '^[A-Z2-9]{6}$'),
  host_id      uuid not null references public.profiles (id) on delete cascade,
  mode         text not null check (mode in ('race', 'coop')),
  difficulty   text not null check (difficulty in ('easy', 'medium', 'hard', 'expert')),
  puzzle       text not null check (puzzle ~ '^[0-9]{81}$'),
  board        text not null check (board ~ '^[0-9]{81}$'),  -- griglia condivisa (cooperativa)
  status       text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  winner_id    uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz
);
create unique index rooms_active_code_idx on public.rooms (code) where status <> 'finished';

-- La soluzione sta in una tabella separata, senza alcuna policy.
create table public.room_secrets (
  room_id   uuid primary key references public.rooms (id) on delete cascade,
  solution  text not null
);
alter table public.room_secrets enable row level security;

create table public.room_players (
  room_id      uuid not null references public.rooms (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  color        text not null,
  progress     integer not null default 0 check (progress between 0 and 100),
  mistakes     integer not null default 0,
  joined_at    timestamptz not null default now(),
  finished_at  timestamptz,
  primary key (room_id, user_id)
);

-- Griglia personale di ogni giocatore in Gara: nessuna policy, così gli avversari
-- vedono solo la percentuale (in room_players), mai i numeri.
create table public.room_boards (
  room_id  uuid not null,
  user_id  uuid not null,
  board    text not null,
  primary key (room_id, user_id),
  foreign key (room_id, user_id) references public.room_players (room_id, user_id) on delete cascade
);
alter table public.room_boards enable row level security;

-- Celle inserite in Cooperativa (solo quelle corrette), con chi le ha messe.
create table public.room_cells (
  room_id     uuid not null references public.rooms (id) on delete cascade,
  idx         smallint not null check (idx between 0 and 80),
  value       smallint not null check (value between 1 and 9),
  user_id     uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (room_id, idx)
);

create table public.room_invites (
  room_id     uuid not null references public.rooms (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (room_id, to_user)
);

create or replace function public.is_room_member(p_room uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.room_players where room_id = p_room and user_id = auth.uid());
$$;

alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.room_cells enable row level security;
alter table public.room_invites enable row level security;

create policy "Vedo le stanze di cui faccio parte"
  on public.rooms for select to authenticated
  using (public.is_room_member(id));

create policy "Vedo i giocatori delle mie stanze"
  on public.room_players for select to authenticated
  using (public.is_room_member(room_id));

create policy "Vedo le celle delle mie stanze"
  on public.room_cells for select to authenticated
  using (public.is_room_member(room_id));

create policy "Vedo gli inviti che mi riguardano"
  on public.room_invites for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));

-- ---------------------------------------------------------
-- FUNZIONI DELLE STANZE
-- ---------------------------------------------------------
/** Primo colore libero nella stanza (uso interno). */
create or replace function public.private_next_color(p_room uuid)
returns text
language sql stable set search_path = ''
as $$
  select c from unnest(array['#6366f1', '#10b981', '#f59e0b', '#f43f5e']) with ordinality as t(c, ord)
  where c not in (select color from public.room_players where room_id = p_room)
  order by ord limit 1;
$$;

/** Crea una stanza: il server sceglie e rimescola il puzzle, il client non vede la soluzione. */
create or replace function public.create_room(p_mode text, p_difficulty text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  b public.puzzle_bank;
  perm text;
  v_code text;
  v_room uuid;
  v_puzzle text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_mode not in ('race', 'coop') then raise exception 'invalid_mode'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;

  select * into b from public.puzzle_bank where difficulty = p_difficulty order by random() limit 1;
  if not found then raise exception 'no_puzzles'; end if;

  -- Permutazione casuale delle cifre: stesso puzzle, numeri diversi.
  select string_agg(d::text, '' order by random()) into perm from generate_series(1, 9) d;
  v_puzzle := translate(b.puzzle, '123456789', perm);

  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.rooms where code = v_code and status <> 'finished');
  end loop;

  insert into public.rooms (code, host_id, mode, difficulty, puzzle, board)
  values (v_code, me, p_mode, p_difficulty, v_puzzle, v_puzzle)
  returning id into v_room;

  insert into public.room_secrets (room_id, solution)
  values (v_room, translate(b.solution, '123456789', perm));

  insert into public.room_players (room_id, user_id, color) values (v_room, me, '#6366f1');
  return v_room;
end;
$$;

create or replace function public.join_room(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  select * into r from public.rooms
  where code = upper(trim(p_code)) and status <> 'finished'
  for update;
  if not found then raise exception 'room_not_found'; end if;

  if exists (select 1 from public.room_players where room_id = r.id and user_id = me) then
    return r.id;  -- già dentro: rientro
  end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if (select count(*) from public.room_players where room_id = r.id) >= 4 then
    raise exception 'room_full';
  end if;

  insert into public.room_players (room_id, user_id, color)
  values (r.id, me, public.private_next_color(r.id));
  delete from public.room_invites where room_id = r.id and to_user = me;
  return r.id;
end;
$$;

/** Esce dalla stanza in attesa; se esce l'host la stanza viene chiusa. */
create or replace function public.leave_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.status <> 'lobby' then return; end if;
  if r.host_id = auth.uid() then
    delete from public.rooms where id = p_room;
  else
    delete from public.room_players where room_id = p_room and user_id = auth.uid();
  end if;
end;
$$;

create or replace function public.invite_to_room(p_room uuid, p_friend uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not public.is_room_member(p_room) then raise exception 'not_member'; end if;
  if not exists (select 1 from public.rooms where id = p_room and status = 'lobby') then
    raise exception 'room_already_started';
  end if;
  if not public.are_friends(me, p_friend) then raise exception 'not_friends'; end if;
  if exists (select 1 from public.room_players where room_id = p_room and user_id = p_friend) then
    return;
  end if;
  insert into public.room_invites (room_id, from_user, to_user)
  values (p_room, me, p_friend)
  on conflict (room_id, to_user) do nothing;
end;
$$;

create or replace function public.dismiss_invite(p_room uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.room_invites where room_id = p_room and to_user = auth.uid();
$$;

create or replace function public.start_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.host_id <> auth.uid() then raise exception 'not_host'; end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if (select count(*) from public.room_players where room_id = p_room) < 2 then
    raise exception 'not_enough_players';
  end if;

  if r.mode = 'race' then
    insert into public.room_boards (room_id, user_id, board)
    select room_id, user_id, r.puzzle from public.room_players where room_id = p_room;
  end if;
  delete from public.room_invites where room_id = p_room;
  update public.rooms set status = 'playing', started_at = now() where id = p_room;
end;
$$;

/**
 * Valida una mossa sul server.
 * Gara: aggiorna la griglia personale e la percentuale; il primo a finire vince.
 * Cooperativa: le cifre corrette entrano nella griglia condivisa con l'autore.
 * Restituisce solo {correct, progress, finished, won}: mai la soluzione.
 */
create or replace function public.submit_move(p_room uuid, p_idx integer, p_value integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
  sol text;
  correct boolean;
  v_board text;
  done integer;
  total integer;
  v_progress integer;
  v_won boolean := false;
  v_finished boolean := false;
begin
  if p_idx is null or p_idx not between 0 and 80 or p_value is null or p_value not between 1 and 9 then
    raise exception 'invalid_move';
  end if;
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  if not exists (select 1 from public.room_players where room_id = p_room and user_id = me) then
    raise exception 'not_member';
  end if;
  if r.status <> 'playing' then raise exception 'room_not_playing'; end if;
  if substr(r.puzzle, p_idx + 1, 1) <> '0' then raise exception 'given_cell'; end if;

  select solution into sol from public.room_secrets where room_id = p_room;
  correct := substr(sol, p_idx + 1, 1) = p_value::text;

  if not correct then
    update public.room_players set mistakes = mistakes + 1 where room_id = p_room and user_id = me;
    return jsonb_build_object('correct', false);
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

/** Stato completo di una stanza per il caricamento iniziale. */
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
        'finished_at', p.finished_at, 'joined_at', p.joined_at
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

create or replace function public.my_invites()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id', r.id, 'code', r.code, 'mode', r.mode, 'difficulty', r.difficulty,
    'from_username', p.username, 'created_at', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  from public.room_invites i
  join public.rooms r on r.id = i.room_id
  join public.profiles p on p.id = i.from_user
  where i.to_user = auth.uid() and r.status = 'lobby';
$$;

create or replace function public.my_active_rooms()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id', r.id, 'code', r.code, 'mode', r.mode, 'difficulty', r.difficulty,
    'status', r.status,
    'players', (select count(*) from public.room_players x where x.room_id = r.id)
  ) order by r.created_at desc), '[]'::jsonb)
  from public.rooms r
  join public.room_players me on me.room_id = r.id and me.user_id = auth.uid()
  where r.status in ('lobby', 'playing');
$$;

-- Le funzioni interne non devono essere chiamabili dai client.
revoke execute on function public.private_next_color(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------
-- REALTIME
-- ---------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.rooms, public.room_players, public.room_cells, public.room_invites, public.friendships;
  end if;
end;
$$;
