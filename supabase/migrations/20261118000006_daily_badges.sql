-- =========================================================
-- Sudoku+ · Fase 3: sfida giornaliera, badge, classifica tra amici
-- =========================================================

-- ---------------------------------------------------------
-- SFIDA GIORNALIERA
-- ---------------------------------------------------------

/** Giorno corrente in Italia (la sfida cambia a mezzanotte italiana). */
create or replace function public.today_rome()
returns date language sql stable as $$ select (now() at time zone 'Europe/Rome')::date $$;

/** Difficoltà per giorno della settimana: lun Facile … dom Esperto. */
create or replace function public.daily_difficulty(p_day date)
returns text language sql immutable as $$
  select (array['easy', 'medium', 'medium', 'hard', 'medium', 'hard', 'expert'])[extract(isodow from p_day)::int];
$$;

create table public.daily_challenges (
  day         date primary key,
  difficulty  text not null,
  puzzle      text not null check (puzzle ~ '^[0-9]{81}$'),
  solution    text not null check (solution ~ '^[1-9]{81}$')
);
alter table public.daily_challenges enable row level security;  -- nessuna policy: soluzione invisibile

create table public.daily_attempts (
  day          date not null references public.daily_challenges (day) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  board        text not null,
  mistakes     integer not null default 0,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  elapsed_ms   bigint,
  -- punteggio per la classifica: tempo + 30 secondi per ogni errore
  score_ms     bigint generated always as (elapsed_ms + mistakes::bigint * 30000) stored,
  primary key (day, user_id)
);
create index daily_attempts_rank_idx on public.daily_attempts (day, score_ms) where finished_at is not null;

alter table public.daily_attempts enable row level security;
create policy "Vedo i miei tentativi"
  on public.daily_attempts for select to authenticated
  using ((select auth.uid()) = user_id);

/**
 * Crea (se non esiste) la sfida del giorno in modo deterministico:
 * stesso giorno → stesso puzzle per tutti, scelto dalla banca e con le cifre rimescolate.
 */
create or replace function public.private_ensure_daily(p_day date)
returns public.daily_challenges
language plpgsql security definer set search_path = ''
as $$
declare
  c public.daily_challenges;
  diff text := public.daily_difficulty(p_day);
  n integer;
  b public.puzzle_bank;
  perm text;
begin
  select * into c from public.daily_challenges where day = p_day;
  if found then return c; end if;

  select count(*) into n from public.puzzle_bank where difficulty = diff;
  if n = 0 then raise exception 'no_puzzles'; end if;
  select * into b from public.puzzle_bank where difficulty = diff
  order by id offset (abs(hashtext('sudoku+:' || p_day::text)) % n) limit 1;

  -- permutazione delle cifre ricavata dalla data (deterministica)
  select string_agg(d::text, '' order by md5(p_day::text || ':' || d::text)) into perm
  from generate_series(1, 9) d;

  insert into public.daily_challenges (day, difficulty, puzzle, solution)
  values (p_day, diff, translate(b.puzzle, '123456789', perm), translate(b.solution, '123456789', perm))
  on conflict (day) do nothing;

  select * into c from public.daily_challenges where day = p_day;
  return c;
end;
$$;
revoke execute on function public.private_ensure_daily(date) from public, anon, authenticated;

/** Avvia (o riprende) la sfida di oggi. Il cronometro parte dal primo avvio. */
create or replace function public.start_daily()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.daily_challenges;
  a public.daily_attempts;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  c := public.private_ensure_daily(public.today_rome());

  insert into public.daily_attempts (day, user_id, board)
  values (c.day, me, c.puzzle)
  on conflict (day, user_id) do nothing;
  select * into a from public.daily_attempts where day = c.day and user_id = me;

  return jsonb_build_object(
    'day', c.day, 'difficulty', c.difficulty, 'puzzle', c.puzzle,
    'board', a.board, 'mistakes', a.mistakes,
    'started_at', a.started_at, 'finished_at', a.finished_at, 'elapsed_ms', a.elapsed_ms,
    'server_now', now()
  );
end;
$$;

/** Info sulla sfida di oggi senza avviare il cronometro (per la Home). */
create or replace function public.daily_status()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.daily_challenges;
  a public.daily_attempts;
  my_rank integer;
begin
  c := public.private_ensure_daily(public.today_rome());
  select * into a from public.daily_attempts where day = c.day and user_id = me;
  if a.finished_at is not null then
    select 1 + count(*) into my_rank from public.daily_attempts
    where day = c.day and finished_at is not null and score_ms < a.score_ms;
  end if;
  return jsonb_build_object(
    'day', c.day, 'difficulty', c.difficulty,
    'started', a.user_id is not null, 'finished', a.finished_at is not null,
    'elapsed_ms', a.elapsed_ms, 'mistakes', a.mistakes, 'rank', my_rank,
    'participants', (select count(*) from public.daily_attempts where day = c.day and finished_at is not null)
  );
end;
$$;

/** Mossa nella sfida del giorno, validata sul server. */
create or replace function public.submit_daily_move(p_day date, p_idx integer, p_value integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.daily_challenges;
  a public.daily_attempts;
  v_board text;
  total integer;
  done integer;
begin
  if p_idx is null or p_idx not between 0 and 80 or p_value is null or p_value not between 1 and 9 then
    raise exception 'invalid_move';
  end if;
  select * into a from public.daily_attempts where day = p_day and user_id = me for update;
  if not found then raise exception 'daily_not_started'; end if;
  if a.finished_at is not null then raise exception 'daily_finished'; end if;
  select * into c from public.daily_challenges where day = p_day;
  if substr(c.puzzle, p_idx + 1, 1) <> '0' then raise exception 'given_cell'; end if;

  if substr(c.solution, p_idx + 1, 1) <> p_value::text then
    update public.daily_attempts set mistakes = mistakes + 1 where day = p_day and user_id = me;
    return jsonb_build_object('correct', false);
  end if;

  update public.daily_attempts set board = overlay(board placing p_value::text from p_idx + 1 for 1)
  where day = p_day and user_id = me
  returning board into v_board;

  select count(*) filter (where substr(c.puzzle, i, 1) = '0'),
         count(*) filter (where substr(c.puzzle, i, 1) = '0' and substr(v_board, i, 1) <> '0')
    into total, done
  from generate_series(1, 81) i;

  if v_board = c.solution then
    update public.daily_attempts
       set finished_at = now(),
           elapsed_ms = (extract(epoch from (now() - started_at)) * 1000)::bigint
     where day = p_day and user_id = me;
    return jsonb_build_object('correct', true, 'finished', true, 'won', true, 'progress', 100);
  end if;
  return jsonb_build_object('correct', true, 'finished', false, 'progress', round(done * 100.0 / total));
end;
$$;

/** Classifica di un giorno: tutti o solo amici (io compreso). */
create or replace function public.daily_leaderboard(p_day date default null, p_friends boolean default false)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with d as (select coalesce(p_day, public.today_rome()) as day),
  ranked as (
    select a.user_id, p.username, p.avatar_url, a.elapsed_ms, a.mistakes, a.score_ms,
           rank() over (order by a.score_ms, a.finished_at) as rank
    from public.daily_attempts a
    join public.profiles p on p.id = a.user_id, d
    where a.day = d.day and a.finished_at is not null
      and (not p_friends or a.user_id = auth.uid() or public.are_friends(auth.uid(), a.user_id))
  )
  select jsonb_build_object(
    'day', (select day from d),
    'difficulty', public.daily_difficulty((select day from d)),
    'participants', (select count(*) from ranked),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'rank', rank, 'user_id', user_id, 'username', username, 'avatar_url', avatar_url,
        'elapsed_ms', elapsed_ms, 'mistakes', mistakes, 'score_ms', score_ms
      ) order by rank)
      from (select * from ranked order by rank limit 100) t
    ), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', rank, 'elapsed_ms', elapsed_ms, 'mistakes', mistakes, 'score_ms', score_ms)
           from ranked where user_id = auth.uid())
  );
$$;

-- ---------------------------------------------------------
-- BADGE (assegnati dal server controllando i dati reali)
-- ---------------------------------------------------------
create table public.user_badges (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  badge_id   text not null,
  earned_at  timestamptz not null default now(),
  primary key (user_id, badge_id)
);
alter table public.user_badges enable row level security;
create policy "Vedo i badge miei e dei miei amici"
  on public.user_badges for select to authenticated
  using ((select auth.uid()) = user_id or public.are_friends((select auth.uid()), user_id));

/** Controlla tutti i traguardi e assegna quelli nuovi. Restituisce gli id appena ottenuti. */
create or replace function public.refresh_my_badges()
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  solo_wins integer;
  race_wins integer;
  dailies integer;
  best_streak integer;
  friends integer;
  earned text[];
begin
  if me is null then return '{}'; end if;
  select count(*) into solo_wins from public.games where user_id = me and status = 'won';
  select count(*) into race_wins from public.rooms where winner_id = me and mode = 'race';
  select count(*) into dailies from public.daily_attempts where user_id = me and finished_at is not null;
  select coalesce(max(s.best_streak), 0) into best_streak from public.streaks s where s.user_id = me;
  select count(*) into friends from public.friendships
  where status = 'accepted' and me in (requester_id, addressee_id);

  with candidates(id, ok) as (
    values
      ('first_win',   solo_wins >= 1),
      ('wins_10',     solo_wins >= 10),
      ('wins_50',     solo_wins >= 50),
      ('expert_win',  exists (select 1 from public.games where user_id = me and status = 'won' and difficulty = 'expert')),
      ('perfect',     exists (select 1 from public.games where user_id = me and status = 'won' and mistakes = 0
                               and hints_used = 0 and difficulty in ('hard', 'expert'))),
      ('lightning',   exists (select 1 from public.games where user_id = me and status = 'won'
                               and difficulty = 'easy' and elapsed_ms < 240000)),
      ('streak_3',    best_streak >= 3),
      ('streak_7',    best_streak >= 7),
      ('streak_30',   best_streak >= 30),
      ('race_win',    race_wins >= 1),
      ('race_wins_10', race_wins >= 10),
      ('coop_win',    exists (select 1 from public.rooms r join public.room_players p on p.room_id = r.id
                               where p.user_id = me and r.mode = 'coop' and r.status = 'finished')),
      ('daily_first', dailies >= 1),
      ('daily_7',     dailies >= 7),
      ('daily_podium', exists (
                        select 1 from (
                          select user_id,
                                 rank() over (partition by day order by score_ms) as rk,
                                 count(*) over (partition by day) as n
                          from public.daily_attempts where finished_at is not null
                        ) x where x.user_id = me and x.rk <= 3 and x.n >= 3)),
      ('friends_3',   friends >= 3)
  ),
  ins as (
    insert into public.user_badges (user_id, badge_id)
    select me, id from candidates where ok
    on conflict do nothing
    returning badge_id
  )
  select coalesce(array_agg(badge_id), '{}') into earned from ins;
  return earned;
end;
$$;

create or replace function public.my_badges()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('badge_id', badge_id, 'earned_at', earned_at) order by earned_at), '[]'::jsonb)
  from public.user_badges where user_id = auth.uid();
$$;

-- ---------------------------------------------------------
-- CLASSIFICA TRA AMICI
-- Punti: vittoria in solitario 1 · gara vinta 3 · sfida del giorno 2 · badge 5
-- ---------------------------------------------------------
create or replace function public.friends_leaderboard()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with people as (
    select auth.uid() as id
    union
    select case when requester_id = auth.uid() then addressee_id else requester_id end
    from public.friendships
    where status = 'accepted' and auth.uid() in (requester_id, addressee_id)
  ),
  rows as (
    select p.id as user_id, pr.username, pr.avatar_url,
           coalesce((select sum(s.won) from public.stats s where s.user_id = p.id), 0)::int as solo_wins,
           (select count(*) from public.rooms r where r.winner_id = p.id and r.mode = 'race')::int as race_wins,
           (select count(*) from public.daily_attempts a where a.user_id = p.id and a.finished_at is not null)::int as dailies,
           (select count(*) from public.user_badges b where b.user_id = p.id)::int as badges,
           coalesce((select k.best_streak from public.streaks k where k.user_id = p.id), 0) as best_streak
    from people p join public.profiles pr on pr.id = p.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', user_id, 'username', username, 'avatar_url', avatar_url,
    'solo_wins', solo_wins, 'race_wins', race_wins, 'dailies', dailies,
    'badges', badges, 'best_streak', best_streak,
    'points', solo_wins + race_wins * 3 + dailies * 2 + badges * 5
  ) order by solo_wins + race_wins * 3 + dailies * 2 + badges * 5 desc, username), '[]'::jsonb)
  from rows;
$$;
