-- =========================================================
-- Sudoku+ · Partite annullate e statistiche online
-- =========================================================

-- 1) Le partite in solitario si possono annullare: restano nel DB come 'cancelled'
--    ma non contano nelle statistiche né nelle serie di giorni.
alter table public.games drop constraint games_status_check;
alter table public.games add constraint games_status_check
  check (status in ('in_progress', 'won', 'abandoned', 'cancelled'));

drop trigger games_finished on public.games;
create trigger games_finished
  after insert or update of status on public.games
  for each row
  when (new.status <> 'cancelled')
  execute function public.on_game_finished();

-- 2) Statistiche delle partite online concluse dell'utente corrente.
create or replace function public.my_online_stats()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select r.id, r.mode, r.difficulty, r.winner_id, r.started_at, r.finished_at,
           p.finished_at as my_finished_at, p.out_reason, p.mistakes
    from public.rooms r
    join public.room_players p on p.room_id = r.id and p.user_id = auth.uid()
    where r.status = 'finished' and r.started_at is not null
  )
  select jsonb_build_object(
    'race_played',      count(*) filter (where mode = 'race'),
    'race_won',         count(*) filter (where mode = 'race' and winner_id = auth.uid()),
    'race_surrendered', count(*) filter (where mode = 'race' and out_reason = 'surrender'),
    'race_eliminated',  count(*) filter (where mode = 'race' and out_reason = 'lives'),
    'race_best_ms',     (min(extract(epoch from (my_finished_at - started_at)) * 1000)
                          filter (where mode = 'race' and winner_id = auth.uid() and my_finished_at is not null))::bigint,
    'coop_completed',   count(*) filter (where mode = 'coop'),
    'coop_best_ms',     (min(extract(epoch from (finished_at - started_at)) * 1000)
                          filter (where mode = 'coop'))::bigint,
    'coop_cells',       (select count(*) from public.room_cells c where c.user_id = auth.uid()),
    'recent', coalesce((
      select jsonb_agg(x order by x->>'finished_at' desc)
      from (
        select jsonb_build_object(
          'room_id', m.id,
          'mode', m.mode,
          'difficulty', m.difficulty,
          'finished_at', m.finished_at,
          'duration_ms', (extract(epoch from (m.finished_at - m.started_at)) * 1000)::bigint,
          'result', case
                      when m.mode = 'coop' then 'completed'
                      when m.winner_id = auth.uid() then 'won'
                      when m.out_reason = 'surrender' then 'surrendered'
                      when m.out_reason = 'lives' then 'eliminated'
                      else 'lost'
                    end,
          'opponents', (
            select coalesce(jsonb_agg(pr.username order by pr.username), '[]'::jsonb)
            from public.room_players o join public.profiles pr on pr.id = o.user_id
            where o.room_id = m.id and o.user_id <> auth.uid()
          )
        ) as x
        from mine m
        order by m.finished_at desc
        limit 20
      ) recent
    ), '[]'::jsonb)
  )
  from mine;
$$;
