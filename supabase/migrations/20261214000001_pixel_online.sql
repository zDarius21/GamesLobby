-- =========================================================
-- GamesLobby · Pixel Lettere online
--
-- Le sfide online dei giochi del giorno accolgono un quinto gioco, "pixel": la parola italiana di 5 lettere da
-- indovinare in 5 tentativi, scritta con lettere a pixel (5 × 5). Per ogni lettera provata il server dice se è
-- quella giusta oppure, pixel per pixel nelle righe scoperte (1 riga al primo tentativo, 2 al secondo, …), se la
-- lettera giusta ha anche lei quel pixel acceso (g) o no (r). Agli altri giocatori si mostra solo quali lettere
-- sono giuste. 4 minuti per ogni parola; punti come in Indovina la parola (5 al primo tentativo, 1 all'ultimo).
-- Stanze, inviti, notifiche, chat e rivincita sono quelli delle altre sfide (vedi 20261205000001 e seguenti).
-- Serve dopo 20261212000001_chat.sql (send_game_invite).
-- =========================================================

alter table public.puzzle_rooms drop constraint if exists puzzle_rooms_game_check;
alter table public.puzzle_rooms add constraint puzzle_rooms_game_check
  check (game in ('flags', 'words', 'angles', 'pixel', 'reflex'));

/** Nome del gioco nelle notifiche e negli inviti in chat. */
create or replace function private.puzzle_game_name(p_game text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_game
    when 'flags' then 'Indovina la bandiera'
    when 'words' then 'Indovina la parola'
    when 'angles' then 'Indovina l''angolo'
    when 'pixel' then 'Pixel Lettere'
    when 'reflex' then 'Reflex tester'
    else p_game
  end;
$$;

create or replace function private.puzzle_max_guesses(p_game text)
returns int
language sql immutable set search_path = ''
as $$
  select case p_game when 'angles' then 4 when 'reflex' then 1 when 'pixel' then 5 else 6 end;
$$;

/** Durata massima di un round in millisecondi (null = senza limite): parola 3 minuti, Pixel Lettere 4. */
create or replace function private.puzzle_round_ms(p_game text)
returns int
language sql immutable set search_path = ''
as $$
  select case p_game when 'words' then 180000 when 'pixel' then 240000 else null end;
$$;

/**
 * Alfabeto a pixel: i 25 pixel di una lettera, riga per riga ("#" = acceso).
 * È lo stesso di src/features/pixel/font.ts: se lo cambi qui, cambialo anche lì (un test li confronta).
 */
create or replace function private.pixel_font(p_letter text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_letter
    when 'a' then '.###.#...#######...##...#'
    when 'b' then '####.#...#####.#...#####.'
    when 'c' then '.#####....#....#.....####'
    when 'd' then '####.#...##...##...#####.'
    when 'e' then '######....####.#....#####'
    when 'f' then '######....####.#....#....'
    when 'g' then '.#####....#..###...#.###.'
    when 'h' then '#...##...#######...##...#'
    when 'i' then '#####..#....#....#..#####'
    when 'j' then '..###...#....#.#..#..##..'
    when 'k' then '#...##..#.###..#..#.#...#'
    when 'l' then '#....#....#....#....#####'
    when 'm' then '#...###.###.#.##...##...#'
    when 'n' then '#...###..##.#.##..###...#'
    when 'o' then '.###.#...##...##...#.###.'
    when 'p' then '####.#...#####.#....#....'
    when 'q' then '.###.#...##.#.##..#..##.#'
    when 'r' then '####.#...#####.#..#.#...#'
    when 's' then '.#####.....###.....#####.'
    when 't' then '#####..#....#....#....#..'
    when 'u' then '#...##...##...##...#.###.'
    when 'v' then '#...##...#.#.#..#.#...#..'
    when 'w' then '#...##...##.#.###.###...#'
    when 'x' then '#...#.#.#...#...#.#.#...#'
    when 'y' then '#...#.#.#...#....#....#..'
    when 'z' then '#####...#...#...#...#####'
  end;
$$;

/**
 * Esito di un tentativo di Pixel Lettere (lo stesso di pixelMarks in src/features/pixel/engine.ts): una parte per
 * lettera separata da virgole, "c" se la lettera è quella giusta, altrimenti un carattere per ogni pixel delle righe
 * scoperte dal tentativo numero p_attempt: g = acceso anche nella lettera giusta, r = no, . = spento.
 */
create or replace function private.pixel_marks(g text, a text, p_attempt int)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  n int := least(5, greatest(1, p_attempt)) * 5;
  parts text[] := array[]::text[];
  gp text;
  ap text;
  s text;
begin
  for i in 1..5 loop
    if substr(g, i, 1) = substr(a, i, 1) then
      parts := array_append(parts, 'c');
    else
      gp := private.pixel_font(substr(g, i, 1));
      ap := private.pixel_font(substr(a, i, 1));
      s := '';
      for k in 1..n loop
        if substr(gp, k, 1) = '#' then
          s := s || case when substr(ap, k, 1) = '#' then 'g' else 'r' end;
        else
          s := s || '.';
        end if;
      end loop;
      parts := array_append(parts, s);
    end if;
  end loop;
  return array_to_string(parts, ',');
end;
$$;

revoke execute on function private.puzzle_game_name(text) from public, anon, authenticated;
revoke execute on function private.puzzle_max_guesses(text) from public, anon, authenticated;
revoke execute on function private.puzzle_round_ms(text) from public, anon, authenticated;
revoke execute on function private.pixel_font(text) from public, anon, authenticated;
revoke execute on function private.pixel_marks(text, text, int) from public, anon, authenticated;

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
  if p_game not in ('flags', 'words', 'angles', 'pixel', 'reflex') then raise exception 'invalid_game'; end if;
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
      private.puzzle_game_name(r.game),
    jsonb_build_object('url', '/' || r.game || '/online')
  );
  return new;
end;
$$;

/**
 * Invito a giocare a una stanza in cui sono e che è ancora in attesa (come in 20261212000001_chat.sql, con il nome
 * dei giochi del giorno preso da private.puzzle_game_name).
 */
create or replace function public.send_game_invite(p_conv uuid, p_kind text, p_room uuid)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  v_other uuid;
  v_code text;
  v_status text;
  v_game text;
  v_label text;
  v_id bigint;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into c from public.conversations where id = p_conv for share;
  if c.id is null or not public.is_conversation_member(p_conv) then raise exception 'not_member'; end if;
  if p_kind is null or p_kind not in ('card', 'chess', 'puzzle', 'sudoku') then raise exception 'invalid_kind'; end if;
  if not public.is_chat_member(p_kind, p_room) then raise exception 'not_in_room'; end if;

  if p_kind = 'card' then
    select code, status, game into v_code, v_status, v_game from public.card_rooms where id = p_room;
    v_label := private.card_game_name(v_game);
  elsif p_kind = 'chess' then
    select code, status into v_code, v_status from public.chess_games where id = p_room;
    v_game := 'chess';
    v_label := 'Scacchi';
  elsif p_kind = 'puzzle' then
    select code, status, game into v_code, v_status, v_game from public.puzzle_rooms where id = p_room;
    v_label := private.puzzle_game_name(v_game);
  else
    select code, status into v_code, v_status from public.rooms where id = p_room;
    v_game := 'sudoku';
    v_label := 'Sudoku';
  end if;
  if v_status is distinct from 'lobby' then raise exception 'room_not_open'; end if;

  -- come per i messaggi: nella chat 1 a 1 si scrive solo tra amici
  if c.kind = 'direct' then
    select user_id into v_other from public.conversation_members where conversation_id = p_conv and user_id <> me;
    if v_other is null or not public.are_friends(me, v_other) then raise exception 'not_friends'; end if;
  end if;
  perform private.chat_rate_limit(me);

  insert into public.messages (conversation_id, user_id, username, kind, payload)
  values (
    p_conv, me, (select username from public.profiles where id = me), 'invite',
    jsonb_build_object('kind', p_kind, 'room_id', p_room, 'code', v_code, 'game', v_game, 'label', v_label)
  )
  returning id into v_id;
  update public.conversations set last_message_at = now() where id = p_conv;
  update public.conversation_members set last_read_id = greatest(last_read_id, v_id)
  where conversation_id = p_conv and user_id = me;
  return v_id;
end;
$$;
