-- =========================================================
-- GamesLobby · Statistiche dell'account per tutti i giochi
-- =========================================================
-- game_results: risultati inviati dal telefono (carte contro il computer e online, scacchi e dama
-- contro il computer, campo minato, solitari). L'id è calcolato sul telefono dalla partita:
-- inviarla di nuovo non crea doppioni.
-- my_play_stats(): riepilogo dell'utente corrente, unendo game_results con le partite che il
-- server conosce già (Sudoku in solitario e online, scacchi online).

create table if not exists public.game_results (
  id           uuid primary key,
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game         text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  mode         text not null check (mode in ('solo', 'cpu', 'online')),
  outcome      text not null check (outcome in ('won', 'lost', 'draw')),
  duration_ms  integer not null default 0 check (duration_ms between 0 and 86400000),
  -- avversari in carne e ossa (partite online), senza i compagni di squadra
  opponents    uuid[] not null default '{}' check (cardinality(opponents) <= 7),
  played_at    timestamptz not null check (played_at <= now() + interval '1 day'),
  created_at   timestamptz not null default now()
);

create index if not exists game_results_user_played_idx on public.game_results (user_id, played_at desc);

alter table public.game_results enable row level security;

drop policy if exists "Leggo solo i miei risultati" on public.game_results;
create policy "Leggo solo i miei risultati"
  on public.game_results for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Registro solo risultati miei" on public.game_results;
create policy "Registro solo risultati miei"
  on public.game_results for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Tutte le partite concluse dell'utente, da ogni fonte.
create or replace function private.my_play_rows(uid uuid)
returns table (game text, mode text, outcome text, duration_ms bigint, opponents uuid[], played_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  -- inviate dal telefono
  select r.game, r.mode, r.outcome, r.duration_ms::bigint, r.opponents, r.played_at
  from public.game_results r
  where r.user_id = uid
  union all
  -- Sudoku in solitario (anche le sfide del giorno)
  select 'sudoku', 'solo', case when g.status = 'won' then 'won' else 'lost' end,
         least(g.elapsed_ms, 86400000)::bigint, '{}'::uuid[], g.finished_at
  from public.games g
  where g.user_id = uid and g.status in ('won', 'abandoned') and g.finished_at is not null
  union all
  -- Sudoku online: gara (vince il primo) e cooperativa (completata = vinta)
  select 'sudoku', 'online',
         case when r.mode = 'coop' or r.winner_id = uid then 'won' else 'lost' end,
         least(extract(epoch from (r.finished_at - r.started_at)) * 1000, 86400000)::bigint,
         coalesce((select array_agg(o.user_id) from public.room_players o
                   where o.room_id = r.id and o.user_id <> uid and r.mode = 'race'), '{}'::uuid[]),
         r.finished_at
  from public.rooms r
  join public.room_players p on p.room_id = r.id and p.user_id = uid
  where r.status = 'finished' and r.started_at is not null and r.finished_at is not null
  union all
  -- scacchi online
  select 'chess', 'online',
         case when c.winner is null then 'draw'
              when (c.winner = 'w') = (c.white_id = uid) then 'won'
              else 'lost' end,
         least(extract(epoch from (c.finished_at - coalesce(c.started_at, c.created_at))) * 1000, 86400000)::bigint,
         array_remove(array[case when c.white_id = uid then c.black_id else c.white_id end], null),
         c.finished_at
  from public.chess_games c
  where c.status = 'finished' and c.finished_at is not null and uid in (c.white_id, c.black_id);
$$;

revoke execute on function private.my_play_rows(uuid) from public, anon, authenticated;

create or replace function public.my_play_stats()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  with r_all as (
    select * from private.my_play_rows(uid)
  ),
  -- serie di vittorie: gruppi di partite consecutive (in ordine di tempo) senza sconfitte
  ordered as (
    select outcome, played_at,
           count(*) filter (where outcome <> 'won') over (order by played_at rows unbounded preceding) as grp
    from r_all
  ),
  streaks as (
    select grp, count(*) filter (where outcome = 'won') as wins, max(played_at) as last_at
    from ordered group by grp
  ),
  rivals as (
    select o.opp,
           count(*) as played,
           count(*) filter (where r.outcome = 'won') as won,
           count(*) filter (where r.outcome = 'lost') as lost,
           count(*) filter (where r.outcome = 'draw') as draw,
           max(r.played_at) as last_at
    from r_all r cross join lateral unnest(r.opponents) as o(opp)
    where o.opp <> uid
    group by o.opp
  )
  select jsonb_build_object(
    'played', (select count(*) from r_all),
    'won', (select count(*) from r_all where outcome = 'won'),
    'lost', (select count(*) from r_all where outcome = 'lost'),
    'draw', (select count(*) from r_all where outcome = 'draw'),
    'ms', (select coalesce(sum(duration_ms), 0) from r_all),
    'online', (select count(*) from r_all where mode = 'online'),
    'days', (select count(distinct (played_at at time zone 'Europe/Rome')::date) from r_all),
    'first_at', (select min(played_at) from r_all),
    'best_streak', (select coalesce(max(wins), 0) from streaks),
    -- la serie in corso: le vittorie dopo l'ultima partita non vinta
    'current_streak', (select coalesce((select wins from streaks order by grp desc limit 1), 0)),
    'longest_ms', (select coalesce(max(duration_ms), 0) from r_all),
    'games', coalesce((
      select jsonb_agg(g order by (g->>'played')::int desc, g->>'game')
      from (
        select jsonb_build_object(
          'game', game,
          'played', count(*),
          'won', count(*) filter (where outcome = 'won'),
          'lost', count(*) filter (where outcome = 'lost'),
          'draw', count(*) filter (where outcome = 'draw'),
          'online', count(*) filter (where mode = 'online'),
          'ms', coalesce(sum(duration_ms), 0),
          'last_at', max(played_at)
        ) as g
        from r_all group by game
      ) per_game
    ), '[]'::jsonb),
    'rivals', coalesce((
      select jsonb_agg(x order by (x->>'played')::int desc, x->>'username')
      from (
        select jsonb_build_object(
          'user_id', rv.opp,
          'username', pr.username,
          'avatar_url', pr.avatar_url,
          'friend', public.are_friends(uid, rv.opp),
          'played', rv.played,
          'won', rv.won,
          'lost', rv.lost,
          'draw', rv.draw,
          'last_at', rv.last_at
        ) as x
        from rivals rv join public.profiles pr on pr.id = rv.opp
        order by rv.played desc
        limit 30
      ) top
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke execute on function public.my_play_stats() from public, anon;
grant execute on function public.my_play_stats() to authenticated;
