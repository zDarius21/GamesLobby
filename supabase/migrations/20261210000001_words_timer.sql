-- =========================================================
-- GamesLobby · Indovina la parola online: 3 minuti per ogni parola
--
-- Ogni round ha un orario d'inizio (round_started_at). In Indovina la parola si hanno 3 minuti: allo scadere
-- l'app chiama puzzle_timeout e il round è perso (0 punti); un tentativo arrivato fuori tempo non conta e chiude
-- il round. get_puzzle_room manda anche l'ora del server, così il conto alla rovescia è uguale per tutti.
-- Gli altri giochi restano senza limite (puzzle_round_ms = null).
-- =========================================================

alter table public.puzzle_room_players add column if not exists round_started_at timestamptz;

/** Durata massima di un round in millisecondi (null = senza limite). */
create or replace function private.puzzle_round_ms(p_game text)
returns int
language sql immutable set search_path = ''
as $$
  select case p_game when 'words' then 180000 else null end;
$$;

/** Il round iniziato a p_started è scaduto? (p_grace: margine per la rete) */
create or replace function private.puzzle_round_expired(p_game text, p_started timestamptz, p_grace interval)
returns boolean
language sql stable set search_path = ''
as $$
  select p_started is not null
    and private.puzzle_round_ms(p_game) is not null
    and now() >= p_started + make_interval(secs => private.puzzle_round_ms(p_game) / 1000.0) + p_grace;
$$;

/** Chiude il round in corso di un giocatore come perso per tempo scaduto. */
create or replace function private.puzzle_timeout_round(p_room uuid, p_user uuid, p_rounds int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.puzzle_room_players set
    status = 'lost',
    finished_at = now(),
    results = results || jsonb_build_object('s', 'lost', 'a', attempts, 'p', 0, 't', true),
    done_at = case when round >= p_rounds then now() else null end
    where room_id = p_room and user_id = p_user and status = 'playing';
  perform private.puzzle_check_end(p_room);
end;
$$;

revoke execute on function private.puzzle_round_ms(text) from public, anon, authenticated;
revoke execute on function private.puzzle_round_expired(text, timestamptz, interval) from public, anon, authenticated;
revoke execute on function private.puzzle_timeout_round(uuid, uuid, int) from public, anon, authenticated;

/** Tempo scaduto (lo chiama l'app allo zero del conto alla rovescia): il round in corso è perso. */
create or replace function public.puzzle_timeout(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.puzzle_rooms;
  pl public.puzzle_room_players;
begin
  select * into r from public.puzzle_rooms where id = p_room;
  if not found then raise exception 'room_not_found'; end if;
  if r.status <> 'playing' then return; end if;
  select * into pl from public.puzzle_room_players where room_id = p_room and user_id = auth.uid() for update;
  if not found then raise exception 'not_member'; end if;
  if pl.status <> 'playing' then return; end if;
  -- qualche secondo di tolleranza per gli orologi dei telefoni
  if private.puzzle_round_expired(r.game, pl.round_started_at, interval '-3 seconds') then
    perform private.puzzle_timeout_round(p_room, auth.uid(), r.rounds);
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
  elsif r.game = 'reflex' then
    -- riflessi: in ogni round la stessa attesa per tutti prima del verde, da 1,5 a 4,5 secondi
    select jsonb_agg(jsonb_build_object('t', (1500 + floor(random() * 3001))::int::text)) into v_rounds
      from generate_series(1, r.rounds);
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
    score = 0, results = '[]', done_at = null, round_started_at = now()
    where room_id = p_room;
  update public.puzzle_rooms set status = 'playing', started_at = now() where id = p_room;
  delete from public.puzzle_room_invites where room_id = p_room;
end;
$$;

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
    round = round + 1, attempts = 0, pattern = '[]', status = 'playing', finished_at = null, round_started_at = now()
    where room_id = p_room and user_id = me;
  update public.puzzle_room_boards set guesses = '[]', revealed = private.puzzle_round_block(v_rounds, pl.round + 1)
    where room_id = p_room and user_id = me;
end;
$$;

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
        'done', p.done_at is not null, 'done_at', p.done_at, 'left', p.left_at is not null,
        'round_started_at', p.round_started_at
      ) order by p.joined_at)
      from public.puzzle_room_players p join public.profiles pr on pr.id = p.user_id
      where p.room_id = p_room
    ), '[]'),
    -- tempo del server (per il conto alla rovescia) e durata massima di un round (null = senza limite)
    'server_now', now(),
    'round_limit_ms', private.puzzle_round_ms(r.game),
    'me', jsonb_build_object('guesses', coalesce(b.guesses, '[]'), 'revealed', coalesce(to_jsonb(b.revealed), '[]')),
    -- soluzione del round in corso: bandiera e angolo servono per il disegno; la parola solo a round finito
    'target', case
      when r.status = 'lobby' or v_cur is null then null
      when r.game in ('flags', 'angles', 'reflex') then v_cur -> 't'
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
  v_ms int;
  v_result jsonb;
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
  -- tempo del round scaduto: il round è perso e il tentativo non conta
  if private.puzzle_round_expired(r.game, pl.round_started_at, interval '5 seconds') then
    perform private.puzzle_timeout_round(p_room, me, r.rounds);
    return;
  end if;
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

  elsif r.game = 'reflex' then
    -- riflessi: il tempo di reazione in millisecondi, oppure "early" se si è toccato prima del verde.
    -- Sotto i 100 ms non è un riflesso ma un tocco d'anticipo: conta come partenza anticipata.
    if v = 'early' then
      v_ms := null;
    elsif v ~ '^[0-9]{1,5}$' then
      v_ms := v::int;
      if v_ms < 100 then v_ms := null; end if;
    else
      raise exception 'invalid_time';
    end if;
    v_won := v_ms is not null;
    v_lost := not v_won;
    v_pat := to_jsonb(coalesce(v_ms, -1));
    update public.puzzle_room_boards set guesses = guesses || jsonb_build_object('ms', v_ms)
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
  if r.game = 'reflex' then
    -- riflessi: 1000 punti meno i millisecondi (250 ms → 750 punti), 0 da un secondo in su o partendo prima
    v_points := case when v_won then greatest(0, 1000 - v_ms) else 0 end;
  else
    -- al primo tentativo il massimo dei punti, all'ultimo 1
    v_points := case when v_won then v_max - pl.attempts else 0 end;
  end if;
  v_result := jsonb_build_object('s', case when v_won then 'won' else 'lost' end, 'a', pl.attempts + 1, 'p', v_points);
  if r.game = 'reflex' then v_result := v_result || jsonb_build_object('m', v_ms); end if;
  update public.puzzle_room_players set
    attempts = attempts + 1,
    pattern = pattern || v_pat,
    status = case when v_won then 'won' when v_lost then 'lost' else 'playing' end,
    finished_at = case when v_end then now() else null end,
    score = score + v_points,
    results = case when v_end then results || v_result else results end,
    done_at = case when v_end and round >= r.rounds then now() else null end
    where room_id = p_room and user_id = me;
  perform private.puzzle_check_end(p_room);
end;
$$;

