-- =========================================================
-- GamesLobby · Indovina la nazione online
--
-- Le sfide online dei giochi del giorno accolgono un sesto gioco, "country": trovare lo stato nascosto con il
-- mappamondo in 6 tentativi. In ogni round tutti hanno lo stesso stato (uno qualunque di public.puzzle_countries, anche i più
-- piccoli); per ogni tentativo il server dice la vicinanza tra i centri dei due stati, come per le bandiere
-- (100 = giusto, 0 = dall'altra parte del mondo), e agli altri giocatori mostra solo quella. Punti come per le
-- bandiere: 6 al primo tentativo, 1 all'ultimo. La soluzione del round in corso arriva all'app (come per la
-- bandiera) perché ci calcola direzione, confini e colori del mappamondo.
-- Stanze, inviti, notifiche (/country/online), chat e rivincita sono quelli delle altre sfide.
-- Serve dopo 20261214000001_pixel_online.sql.
-- =========================================================

alter table public.puzzle_rooms drop constraint if exists puzzle_rooms_game_check;
alter table public.puzzle_rooms add constraint puzzle_rooms_game_check
  check (game in ('flags', 'country', 'words', 'angles', 'pixel', 'reflex'));

/** Nome del gioco nelle notifiche e negli inviti in chat. */
create or replace function private.puzzle_game_name(p_game text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_game
    when 'flags' then 'Indovina la bandiera'
    when 'country' then 'Indovina la nazione'
    when 'words' then 'Indovina la parola'
    when 'angles' then 'Indovina l''angolo'
    when 'pixel' then 'Pixel Lettere'
    when 'reflex' then 'Reflex tester'
    else p_game
  end;
$$;

revoke execute on function private.puzzle_game_name(text) from public, anon, authenticated;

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
  if p_game not in ('flags', 'country', 'words', 'angles', 'pixel', 'reflex') then raise exception 'invalid_game'; end if;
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
  if r.game in ('words', 'pixel') then
    -- parola e Pixel Lettere: parole comuni di 5 lettere
    select jsonb_agg(jsonb_build_object('t', x.word)) into v_rounds
      from (select word from public.puzzle_words where answer order by random() limit r.rounds) x;
  elsif r.game = 'flags' then
    -- bandiere: in ogni round tutti partono dallo stesso quadratino scoperto
    select jsonb_agg(jsonb_build_object('t', x.code, 'b', to_jsonb(private.flag_start_block()))) into v_rounds
      from (select code from public.puzzle_countries order by random() limit r.rounds) x;
  elsif r.game = 'country' then
    -- nazioni: uno stato diverso per ogni round, anche tra i più piccoli
    select jsonb_agg(jsonb_build_object('t', x.code)) into v_rounds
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

  elsif r.game = 'pixel' then
    -- Pixel Lettere: come la parola, ma l'esito è quello dei pixel (vedi private.pixel_marks) e agli altri
    -- si mostrano solo le lettere giuste (r) e le altre (a)
    if v !~ '^[a-z]{5}$' then raise exception 'invalid_word'; end if;
    if not exists (select 1 from public.puzzle_words where word = v) then raise exception 'unknown_word'; end if;
    if exists (select 1 from jsonb_array_elements(b.guesses) e where e ->> 'w' = v) then raise exception 'already_tried'; end if;
    v_marks := private.pixel_marks(v, v_target, pl.attempts + 1);
    v_won := v = v_target;
    v_lost := not v_won and pl.attempts + 1 >= v_max;
    v_pat := to_jsonb(array_to_string(array(
      select case when substr(v, i, 1) = substr(v_target, i, 1) then 'r' else 'a' end
      from generate_series(1, 5) i order by i
    ), ''));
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

  elsif r.game = 'country' then
    -- nazione: come la bandiera (vicinanza tra i centri dei due stati), senza caselle da scoprire
    if not exists (select 1 from public.puzzle_countries where code = v) then raise exception 'unknown_country'; end if;
    if exists (select 1 from jsonb_array_elements(b.guesses) e where e ->> 'c' = v) then raise exception 'already_tried'; end if;
    v_won := v = v_target;
    v_lost := not v_won and pl.attempts + 1 >= v_max;
    v_prox := case when v_won then 100 else greatest(0, round(100 * (1 - private.country_km(v, v_target) / 20000.0)))::int end;
    v_pat := to_jsonb(v_prox);
    update public.puzzle_room_boards set guesses = guesses || jsonb_build_object('c', v, 'p', v_prox)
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
    -- soluzione del round in corso: bandiera, nazione e angolo servono all'app (disegno, direzione, confini); la
    -- parola solo a round finito
    'target', case
      when r.status = 'lobby' or v_cur is null then null
      when r.game in ('flags', 'country', 'angles', 'reflex') then v_cur -> 't'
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
