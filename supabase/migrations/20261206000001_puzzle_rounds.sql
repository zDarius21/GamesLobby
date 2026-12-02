-- =========================================================
-- GamesLobby · online di parola, bandiera e angolo a 5 round
--
-- Una sfida non è più di un round solo ma di 5, e si aggiunge "Indovina l'angolo".
-- In ogni round tutti hanno la stessa soluzione (scelte all'avvio, in puzzle_room_secrets.rounds) e ognuno va
-- avanti al suo ritmo: finito un round (indovinato o tentativi esauriti) passa al successivo.
-- Punti per ogni round indovinato: tentativi massimi + 1 − tentativi usati (parola e bandiera da 6 a 1,
-- angolo da 4 a 1). Vince chi fa più punti; a parità, chi finisce prima.
--
-- In puzzle_room_players attempts, pattern, status e finished_at ora riguardano il round in corso;
-- score e results tutti i round finiti; done_at dice quando il giocatore ha finito la sfida.
-- Le stanze create prima di questa migrazione restano di un round solo.
-- =========================================================

-- ---------------------------------------------------------
-- TABELLE
-- ---------------------------------------------------------

alter table public.puzzle_rooms drop constraint if exists puzzle_rooms_game_check;
alter table public.puzzle_rooms add constraint puzzle_rooms_game_check check (game in ('flags', 'words', 'angles'));

-- le stanze già esistenti hanno un round solo, le nuove 5
alter table public.puzzle_rooms add column if not exists rounds smallint not null default 1 check (rounds between 1 and 10);
alter table public.puzzle_rooms alter column rounds set default 5;

-- soluzioni dei round: [{"t": soluzione, "b": quadratino iniziale della bandiera, "r": rotazione dell'angolo}]
alter table public.puzzle_room_secrets add column if not exists rounds jsonb not null default '[]';
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'puzzle_room_secrets' and column_name = 'target'
  ) then
    update public.puzzle_room_secrets set rounds = jsonb_build_array(jsonb_build_object('t', target)) where rounds = '[]'::jsonb;
    alter table public.puzzle_room_secrets drop column target;
  end if;
end;
$$;

alter table public.puzzle_room_players
  add column if not exists round    smallint not null default 1,
  add column if not exists score    int not null default 0,
  -- un elemento per round finito: {"s": "won" | "lost", "a": tentativi usati, "p": punti}
  add column if not exists results  jsonb not null default '[]',
  -- quando ha finito tutti i round (o ha abbandonato)
  add column if not exists done_at  timestamptz;

-- stanze di un round già finite o in corso (parola e bandiera: 6 tentativi)
update public.puzzle_room_players set
  score = case when status = 'won' then 7 - attempts else 0 end,
  results = jsonb_build_array(jsonb_build_object(
    's', status, 'a', attempts, 'p', case when status = 'won' then 7 - attempts else 0 end
  )),
  done_at = coalesce(finished_at, now())
where status <> 'playing' and done_at is null and results = '[]'::jsonb;

-- ---------------------------------------------------------
-- FUNZIONI DI SERVIZIO
-- ---------------------------------------------------------

create or replace function private.puzzle_max_guesses(p_game text)
returns int
language sql immutable set search_path = ''
as $$
  select case p_game when 'angles' then 4 else 6 end;
$$;

/** Caselle della bandiera scoperte all'inizio del round k (vuoto per parole e angoli). */
create or replace function private.puzzle_round_block(p_rounds jsonb, k int)
returns smallint[]
language sql immutable set search_path = ''
as $$
  select coalesce(
    array(select x.v::smallint from jsonb_array_elements_text(p_rounds -> (k - 1) -> 'b') as x(v)),
    '{}'::smallint[]
  );
$$;

/** Chiude la partita quando tutti hanno finito tutti i round (o hanno abbandonato). */
create or replace function private.puzzle_check_end(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.puzzle_room_players where room_id = p_room and done_at is null) then
    update public.puzzle_rooms set status = 'finished', finished_at = now() where id = p_room and status = 'playing';
  end if;
end;
$$;

revoke execute on function private.puzzle_max_guesses(text) from public, anon, authenticated;
revoke execute on function private.puzzle_round_block(jsonb, int) from public, anon, authenticated;
revoke execute on function private.puzzle_check_end(uuid) from public, anon, authenticated;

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
  if p_game not in ('flags', 'words', 'angles') then raise exception 'invalid_game'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.puzzle_rooms where code = v_code and status <> 'finished');
  end loop;
  insert into public.puzzle_rooms (code, game, host_id, rounds) values (v_code, p_game, me, 5) returning id into v_room;
  insert into public.puzzle_room_players (room_id, user_id) values (v_room, me);
  insert into public.puzzle_room_boards (room_id, user_id) values (v_room, me);
  return v_room;
end;
$$;

/**
 * Esce dalla stanza. In attesa: se esce chi l'ha creata la stanza si chiude.
 * Durante la partita: si abbandona (il round in corso è perso, quelli che mancano valgono 0).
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
    update public.puzzle_room_players set
      results = case when status = 'playing'
        then results || jsonb_build_object('s', 'lost', 'a', attempts, 'p', 0)
        else results end,
      status = case when status = 'playing' then 'lost' else status end,
      finished_at = coalesce(finished_at, now()),
      done_at = coalesce(done_at, now()),
      left_at = coalesce(left_at, now())
      where room_id = p_room and user_id = auth.uid();
    perform private.puzzle_check_end(p_room);
  end if;
end;
$$;

create or replace function public.start_puzzle_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.puzzle_rooms;
  v_rounds jsonb;
begin
  select * into r from public.puzzle_rooms where id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.host_id <> auth.uid() then raise exception 'not_host'; end if;
  if r.status <> 'lobby' then raise exception 'room_already_started'; end if;
  if (select count(*) from public.puzzle_room_players where room_id = p_room) < 2 then
    raise exception 'not_enough_players';
  end if;
  -- soluzioni diverse per ogni round
  if r.game = 'words' then
    select jsonb_agg(jsonb_build_object('t', x.word)) into v_rounds
      from (select word from public.puzzle_words where answer order by random() limit r.rounds) x;
  elsif r.game = 'flags' then
    -- bandiere: in ogni round tutti partono dallo stesso quadratino scoperto
    select jsonb_agg(jsonb_build_object('t', x.code, 'b', to_jsonb(private.flag_start_block()))) into v_rounds
      from (select code from public.puzzle_countries order by random() limit r.rounds) x;
  else
    -- angoli da 5° a 355° (come nell'app), disegno ruotato a caso
    select jsonb_agg(jsonb_build_object(
      't', (5 + floor(random() * 351))::int::text,
      'r', floor(random() * 360)::int
    )) into v_rounds
      from generate_series(1, r.rounds);
  end if;
  if v_rounds is null or jsonb_array_length(v_rounds) < r.rounds then raise exception 'puzzle_data_missing'; end if;
  insert into public.puzzle_room_secrets (room_id, rounds) values (p_room, v_rounds);
  update public.puzzle_room_boards set guesses = '[]', revealed = private.puzzle_round_block(v_rounds, 1)
    where room_id = p_room;
  update public.puzzle_room_players set
    round = 1, attempts = 0, pattern = '[]', status = 'playing', finished_at = null,
    score = 0, results = '[]', done_at = null
    where room_id = p_room;
  update public.puzzle_rooms set status = 'playing', started_at = now() where id = p_room;
  delete from public.puzzle_room_invites where room_id = p_room;
end;
$$;

/** Stato della stanza per chi la guarda: giocatori, progressi, i miei tentativi e le soluzioni che posso vedere. */
create or replace function public.get_puzzle_room(p_room uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r public.puzzle_rooms;
  me public.puzzle_room_players;
  b public.puzzle_room_boards;
  v_rounds jsonb;
  v_cur jsonb;
  v_seen int;
begin
  select * into r from public.puzzle_rooms where id = p_room;
  if not found then raise exception 'room_not_found'; end if;
  if not public.is_puzzle_room_member(p_room) then raise exception 'not_member'; end if;
  select * into me from public.puzzle_room_players where room_id = p_room and user_id = auth.uid();
  select * into b from public.puzzle_room_boards where room_id = p_room and user_id = auth.uid();
  select rounds into v_rounds from public.puzzle_room_secrets where room_id = p_room;
  v_cur := v_rounds -> (me.round - 1);
  -- round di cui posso vedere la soluzione: quelli che ho finito (tutti a sfida finita)
  v_seen := case
    when r.status = 'lobby' then 0
    when r.status = 'finished' then r.rounds
    when me.status <> 'playing' then me.round
    else me.round - 1
  end;
  return jsonb_build_object(
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'game', r.game, 'host_id', r.host_id, 'status', r.status, 'rounds', r.rounds,
      'started_at', r.started_at, 'finished_at', r.finished_at, 'rematch_id', r.rematch_id, 'rematch_by', r.rematch_by
    ),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'username', pr.username, 'avatar_url', pr.avatar_url,
        'round', p.round, 'attempts', p.attempts, 'pattern', p.pattern, 'status', p.status,
        'finished_at', p.finished_at, 'score', p.score, 'results', p.results,
        'done', p.done_at is not null, 'done_at', p.done_at, 'left', p.left_at is not null
      ) order by p.joined_at)
      from public.puzzle_room_players p join public.profiles pr on pr.id = p.user_id
      where p.room_id = p_room
    ), '[]'),
    'me', jsonb_build_object('guesses', coalesce(b.guesses, '[]'), 'revealed', coalesce(to_jsonb(b.revealed), '[]')),
    -- soluzione del round in corso: bandiera e angolo servono per il disegno; la parola solo a round finito
    'target', case
      when r.status = 'lobby' or v_cur is null then null
      when r.game in ('flags', 'angles') then v_cur -> 't'
      when r.status = 'finished' or me.status <> 'playing' then v_cur -> 't'
      else null
    end,
    'rotation', case when r.game = 'angles' then v_cur -> 'r' else null end,
    'solutions', coalesce((
      select jsonb_agg(x.e -> 't' order by x.i)
      from jsonb_array_elements(v_rounds) with ordinality as x(e, i)
      where x.i <= v_seen
    ), '[]')
  );
end;
$$;

/** Un tentativo nel round in corso: lo valuta il server e aggiorna i miei tentativi, i progressi e i punti. */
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
  v_max int;
  v_pat jsonb;
  v_won boolean;
  v_lost boolean;
  v_end boolean;
  v_points int;
  v_marks text;
  v_revealed smallint[];
  v_prox int;
  v_int int;
  v_angle int;
  t_colors text[];
  g_colors text[];
  cand int[];
  covered int[];
begin
  select * into r from public.puzzle_rooms where id = p_room;
  if not found then raise exception 'room_not_found'; end if;
  if r.status <> 'playing' then raise exception 'room_not_playing'; end if;
  select * into pl from public.puzzle_room_players where room_id = p_room and user_id = me for update;
  if not found then raise exception 'not_member'; end if;
  if pl.status <> 'playing' or pl.done_at is not null then raise exception 'player_out'; end if;
  select * into b from public.puzzle_room_boards where room_id = p_room and user_id = me for update;
  select rounds -> (pl.round - 1) ->> 't' into v_target from public.puzzle_room_secrets where room_id = p_room;
  if v_target is null then raise exception 'puzzle_data_missing'; end if;
  v_max := private.puzzle_max_guesses(r.game);

  if r.game = 'words' then
    if v !~ '^[a-z]{5}$' then raise exception 'invalid_word'; end if;
    if not exists (select 1 from public.puzzle_words where word = v) then raise exception 'unknown_word'; end if;
    if exists (select 1 from jsonb_array_elements(b.guesses) e where e ->> 'w' = v) then raise exception 'already_tried'; end if;
    v_marks := private.word_marks(v, v_target);
    v_won := v = v_target;
    v_lost := not v_won and pl.attempts + 1 >= v_max;
    v_pat := to_jsonb(v_marks);
    update public.puzzle_room_boards set guesses = guesses || jsonb_build_object('w', v, 'm', v_marks)
      where room_id = p_room and user_id = me;

  elsif r.game = 'flags' then
    if not exists (select 1 from public.puzzle_countries where code = v) then raise exception 'unknown_country'; end if;
    if exists (select 1 from jsonb_array_elements(b.guesses) e where e ->> 'c' = v) then raise exception 'already_tried'; end if;
    v_won := v = v_target;
    v_lost := not v_won and pl.attempts + 1 >= v_max;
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
    v_pat := to_jsonb(v_prox);
    update public.puzzle_room_boards set
      guesses = guesses || jsonb_build_object('c', v, 'p', v_prox),
      revealed = v_revealed
      where room_id = p_room and user_id = me;

  else
    -- angolo: un numero intero da 0 a 360, va detto il valore esatto
    if v !~ '^[0-9]{1,3}$' then raise exception 'invalid_angle'; end if;
    v_int := v::int;
    if v_int > 360 then raise exception 'invalid_angle'; end if;
    if exists (select 1 from jsonb_array_elements(b.guesses) e where (e ->> 'v')::int = v_int) then raise exception 'already_tried'; end if;
    v_angle := v_target::int;
    v_won := v_int = v_angle;
    v_lost := not v_won and pl.attempts + 1 >= v_max;
    -- vicinanza come nell'app: 100 = giusto, 0 = sbagliato di 180° o più
    v_prox := greatest(0, round(100 - abs(v_int - v_angle) * 100 / 180.0))::int;
    v_pat := to_jsonb(v_prox);
    update public.puzzle_room_boards set guesses = guesses || jsonb_build_object(
        'v', v_int, 'h', case when v_won then 'ok' when v_int < v_angle then 'up' else 'down' end
      )
      where room_id = p_room and user_id = me;
  end if;

  v_end := v_won or v_lost;
  -- al primo tentativo il massimo dei punti, all'ultimo 1
  v_points := case when v_won then v_max - pl.attempts else 0 end;
  update public.puzzle_room_players set
    attempts = attempts + 1,
    pattern = pattern || v_pat,
    status = case when v_won then 'won' when v_lost then 'lost' else 'playing' end,
    finished_at = case when v_end then now() else null end,
    score = score + v_points,
    results = case when v_end
      then results || jsonb_build_object('s', case when v_won then 'won' else 'lost' end, 'a', attempts + 1, 'p', v_points)
      else results end,
    done_at = case when v_end and round >= r.rounds then now() else null end
    where room_id = p_room and user_id = me;
  perform private.puzzle_check_end(p_room);
end;
$$;

/** Passa al round successivo (dopo aver finito quello in corso). */
create or replace function public.puzzle_next_round(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.puzzle_rooms;
  pl public.puzzle_room_players;
  v_rounds jsonb;
begin
  select * into r from public.puzzle_rooms where id = p_room;
  if not found then raise exception 'room_not_found'; end if;
  if r.status <> 'playing' then raise exception 'room_not_playing'; end if;
  select * into pl from public.puzzle_room_players where room_id = p_room and user_id = me for update;
  if not found then raise exception 'not_member'; end if;
  if pl.done_at is not null or pl.round >= r.rounds then raise exception 'player_out'; end if;
  if pl.status = 'playing' then raise exception 'round_in_progress'; end if;
  select rounds into v_rounds from public.puzzle_room_secrets where room_id = p_room;
  update public.puzzle_room_players set
    round = round + 1, attempts = 0, pattern = '[]', status = 'playing', finished_at = null
    where room_id = p_room and user_id = me;
  update public.puzzle_room_boards set guesses = '[]', revealed = private.puzzle_round_block(v_rounds, pl.round + 1)
    where room_id = p_room and user_id = me;
end;
$$;

-- ---------------------------------------------------------
-- NOTIFICHE PUSH PER GLI INVITI (anche all'angolo)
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
      case r.game when 'flags' then 'Indovina la bandiera' when 'angles' then 'Indovina l''angolo' else 'Indovina la parola' end,
    jsonb_build_object('url', '/' || r.game || '/online')
  );
  return new;
end;
$$;
