-- =========================================================
-- Sudoku+ · Partite, statistiche e serie di giorni
-- =========================================================

create table public.games (
  id           uuid primary key,              -- generato sul telefono: l'upsert offline è idempotente
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  difficulty   text not null check (difficulty in ('easy', 'medium', 'hard', 'expert')),
  puzzle       text not null check (puzzle ~ '^[0-9]{81}$'),
  solution     text not null check (solution ~ '^[1-9]{81}$'),
  board        text not null check (board ~ '^[0-9]{81}$'),
  status       text not null default 'in_progress' check (status in ('in_progress', 'won', 'abandoned')),
  elapsed_ms   integer not null default 0 check (elapsed_ms >= 0),
  mistakes     integer not null default 0 check (mistakes >= 0),
  hints_used   integer not null default 0 check (hints_used between 0 and 3),
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  played_on    date,                           -- giorno locale del giocatore (per le serie)
  updated_at   timestamptz not null default now(),

  -- Una partita vinta deve avere la griglia uguale alla soluzione.
  constraint won_board_matches check (status <> 'won' or board = solution),
  constraint finished_has_date check (status = 'in_progress' or finished_at is not null)
);

create index games_user_finished_idx on public.games (user_id, finished_at desc);

alter table public.games enable row level security;

create policy "Leggo solo le mie partite"
  on public.games for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Creo solo partite mie"
  on public.games for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Una partita conclusa non si può più modificare.
create policy "Aggiorno solo le mie partite in corso"
  on public.games for update
  to authenticated
  using ((select auth.uid()) = user_id and status = 'in_progress')
  with check ((select auth.uid()) = user_id);

create trigger games_updated_at
  before update on public.games
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------
-- Statistiche per utente e difficoltà (scritte solo dal trigger)
-- ---------------------------------------------------------
create table public.stats (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  difficulty    text not null check (difficulty in ('easy', 'medium', 'hard', 'expert')),
  played        integer not null default 0,
  won           integer not null default 0,
  best_ms       integer,
  total_won_ms  bigint not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (user_id, difficulty)
);

alter table public.stats enable row level security;

create policy "Leggo solo le mie statistiche"
  on public.stats for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Serie di giorni consecutivi con almeno una vittoria
create table public.streaks (
  user_id         uuid primary key references public.profiles (id) on delete cascade,
  current_streak  integer not null default 0,
  best_streak     integer not null default 0,
  last_played_on  date
);

alter table public.streaks enable row level security;

create policy "Leggo solo la mia serie"
  on public.streaks for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------
-- Aggiorna statistiche e serie quando una partita si conclude
-- ---------------------------------------------------------
create or replace function public.on_game_finished()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_won boolean := new.status = 'won';
  day date := coalesce(new.played_on, (new.finished_at at time zone 'utc')::date);
begin
  -- Solo al passaggio da "in corso" (o inserimento diretto) a "conclusa".
  if new.status = 'in_progress' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'in_progress' then
    return new;
  end if;

  insert into public.stats as s (user_id, difficulty, played, won, best_ms, total_won_ms)
  values (
    new.user_id,
    new.difficulty,
    1,
    case when is_won then 1 else 0 end,
    case when is_won then new.elapsed_ms end,
    case when is_won then new.elapsed_ms else 0 end
  )
  on conflict (user_id, difficulty) do update set
    played       = s.played + 1,
    won          = s.won + excluded.won,
    best_ms      = case
                     when excluded.best_ms is null then s.best_ms
                     when s.best_ms is null then excluded.best_ms
                     else least(s.best_ms, excluded.best_ms)
                   end,
    total_won_ms = s.total_won_ms + excluded.total_won_ms,
    updated_at   = now();

  if is_won then
    insert into public.streaks as k (user_id, current_streak, best_streak, last_played_on)
    values (new.user_id, 1, 1, day)
    on conflict (user_id) do update set
      current_streak = case
                         when k.last_played_on is null then 1
                         when day = k.last_played_on then k.current_streak
                         when day = k.last_played_on + 1 then k.current_streak + 1
                         when day < k.last_played_on then k.current_streak  -- sync tardivo: ignora
                         else 1
                       end,
      best_streak    = greatest(
                         k.best_streak,
                         case
                           when k.last_played_on is null then 1
                           when day = k.last_played_on + 1 then k.current_streak + 1
                           else k.current_streak
                         end,
                         1
                       ),
      last_played_on = greatest(coalesce(k.last_played_on, day), day);
  end if;

  return new;
end;
$$;

create trigger games_finished
  after insert or update of status on public.games
  for each row execute function public.on_game_finished();
