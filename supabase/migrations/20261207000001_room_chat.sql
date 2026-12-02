-- =========================================================
-- Chat delle stanze online (carte, scacchi, giochi del giorno, Sudoku) e presenza nelle partite di carte:
-- chi chiude l'app o sparisce per più di 90 secondi viene sostituito dal computer (lo decide la Edge Function
-- card-game), e chi è uscito da una partita iniziata non può più rientrare.
-- =========================================================

-- ---------------------------------------------------------
-- CHAT
-- ---------------------------------------------------------
create table if not exists public.room_messages (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('card', 'chess', 'puzzle', 'sudoku')),
  room_id     uuid not null,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  -- copia del nome al momento dell'invio, così il messaggio in tempo reale si mostra subito
  username    text,
  body        text not null check (char_length(body) between 1 and 300),
  created_at  timestamptz not null default now()
);
create index if not exists room_messages_room_idx on public.room_messages (room_id, created_at);

/** Fa parte della stanza (di qualsiasi tipo)? */
create or replace function public.is_chat_member(p_kind text, p_room uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_kind
    when 'card' then public.is_card_room_member(p_room)
    when 'chess' then exists (
      select 1 from public.chess_games g where g.id = p_room and (select auth.uid()) in (g.host_id, g.guest_id)
    )
    when 'puzzle' then public.is_puzzle_room_member(p_room)
    when 'sudoku' then public.is_room_member(p_room)
    else false
  end;
$$;

alter table public.room_messages enable row level security;
drop policy if exists "Leggo la chat delle mie stanze" on public.room_messages;
create policy "Leggo la chat delle mie stanze"
  on public.room_messages for select to authenticated
  using (public.is_chat_member(kind, room_id));
-- si scrive solo con send_room_message

create or replace function public.send_room_message(p_kind text, p_room uuid, p_body text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not public.is_chat_member(p_kind, p_room) then raise exception 'not_member'; end if;
  if char_length(v_body) = 0 then raise exception 'empty_message'; end if;
  if char_length(v_body) > 300 then raise exception 'message_too_long'; end if;
  if (select count(*) from public.room_messages where user_id = me and created_at > now() - interval '10 seconds') >= 5 then
    raise exception 'chat_too_fast';
  end if;
  insert into public.room_messages (kind, room_id, user_id, username, body)
  values (p_kind, p_room, me, (select username from public.profiles where id = me), v_body);
  -- pulizia: i messaggi restano una settimana
  delete from public.room_messages where room_id = p_room and created_at < now() - interval '7 days';
end;
$$;

/** Ultimi 100 messaggi della stanza, dal più vecchio. */
create or replace function public.get_room_messages(p_kind text, p_room uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_chat_member(p_kind, p_room) then raise exception 'not_member'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'user_id', m.user_id, 'username', m.username, 'body', m.body, 'created_at', m.created_at
    ) order by m.id)
    from (
      select * from public.room_messages where room_id = p_room and kind = p_kind order by id desc limit 100
    ) m
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------
-- PRESENZA NELLE PARTITE DI CARTE
-- ---------------------------------------------------------
create table if not exists public.room_presence (
  room_id    uuid not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  last_seen  timestamptz not null default now(),
  primary key (room_id, user_id)
);
-- nessun accesso diretto dai client: la scrive ping_card_room, la legge la Edge Function
alter table public.room_presence enable row level security;

/** "Sono ancora qui": l'app lo manda ogni 20 secondi mentre la partita è aperta. */
create or replace function public.ping_card_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.card_room_players where room_id = p_room and user_id = auth.uid() and left_at is null
  ) then
    return;
  end if;
  insert into public.room_presence (room_id, user_id, last_seen) values (p_room, auth.uid(), now())
  on conflict (room_id, user_id) do update set last_seen = now();
end;
$$;

-- ---------------------------------------------------------
-- NIENTE RIENTRO PER CHI È USCITO
-- ---------------------------------------------------------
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
  select min(s)::smallint into v_seat from generate_series(0, r.seats - 1) s
  where s not in (select seat from public.card_room_players where room_id = r.id);
  if v_seat is null then raise exception 'room_full'; end if;
  insert into public.card_room_players (room_id, user_id, seat) values (r.id, me, v_seat);
  delete from public.card_room_invites where room_id = r.id and to_user = me;
  return r.id;
end;
$$;

-- ---------------------------------------------------------
-- REALTIME
-- ---------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_messages'
    ) then
    alter publication supabase_realtime add table public.room_messages;
  end if;
end;
$$;
