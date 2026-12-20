-- =========================================================
-- GamesLobby · Stanze online abbandonate: si chiudono da sole
-- =========================================================
-- Una stanza (in attesa o in corso) in cui nessuno dà segni di vita da 5 minuti si chiude, in tutti i giochi
-- online: carte, scacchi, Sudoku, giochi «Indovina» (parola, nazione, bandiere, angolo, Pixel Lettere, Reflex).
--
-- Segni di vita: l'app manda "sono ancora qui" (ping_room, o ping_card_room per le carte) ogni 20 secondi
-- mentre la stanza è aperta sullo schermo, sia in attesa sia durante la partita. Valgono anche le mosse.
-- Le app vecchie non mandano il ping (tranne nelle partite di carte): se in una stanza non c'è mai stato un ping
-- si aspetta 60 minuti dall'ultima mossa, per non chiudere una partita in corso tra app non aggiornate.
--
-- Cosa vuol dire "chiudere":
-- - in attesa: la stanza si cancella (come quando chi l'ha creata esce); scacchi: annullata;
-- - carte in corso: finita, e tutti risultano usciti (riaprendola: «Hai lasciato questa partita»);
-- - Sudoku in corso: sfida finita con tutti arresi (nessun vincitore); cooperativa cancellata (non conta);
-- - «Indovina» in corso: chi non aveva finito perde i round che mancano, come se avesse abbandonato;
-- - scacchi in corso: annullata, senza toccare il punteggio. Le partite per corrispondenza (senza orologio)
--   non si chiudono mai: si giocano apposta a distanza di giorni.
-- Nelle sfide «Indovina» anche un singolo giocatore sparito da 5 minuti (con l'app nuova) viene dato per
-- uscito, così gli altri non restano ad aspettarlo per sempre. Nelle carte lo fa già il server (dopo 90 secondi).
--
-- Quando: ogni 2 minuti con pg_cron (se si può attivare), e comunque ogni volta che qualcuno apre l'elenco
-- delle sue stanze. Va eseguita dopo tutte le migrazioni precedenti.

-- ---------------------------------------------------------
-- 1) "Sono ancora qui" per tutte le stanze
-- ---------------------------------------------------------
create or replace function public.ping_room(p_room uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then return; end if;
  if exists (select 1 from public.card_room_players where room_id = p_room and user_id = me and left_at is null)
     or exists (select 1 from public.puzzle_room_players where room_id = p_room and user_id = me and left_at is null)
     or exists (select 1 from public.room_players where room_id = p_room and user_id = me)
     or exists (select 1 from public.chess_games where id = p_room and me in (host_id, guest_id))
  then
    insert into public.room_presence (room_id, user_id, last_seen) values (p_room, me, now())
    on conflict (room_id, user_id) do update set last_seen = now();
  end if;
end;
$$;

-- ---------------------------------------------------------
-- 2) Quando una stanza è abbandonata
-- ---------------------------------------------------------
/** Nessun segno di vita da 5 minuti (60 se nessuno ha mai mandato il ping). `p_activity`: ultima mossa o avvio. */
create or replace function private.room_abandoned(p_room uuid, p_activity timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when max(s.last_seen) is null then coalesce(p_activity, '-infinity') < now() - interval '60 minutes'
    else greatest(max(s.last_seen), coalesce(p_activity, '-infinity')) < now() - interval '5 minutes'
  end
  from public.room_presence s
  where s.room_id = p_room;
$$;

/** Segna un giocatore delle sfide «Indovina» come uscito (come leave_puzzle_room) e chiude la sfida se era l'ultimo. */
create or replace function private.puzzle_player_gone(p_room uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.puzzle_room_players set
    results = case when status = 'playing'
      then results || jsonb_build_object('s', 'lost', 'a', attempts, 'p', 0)
      else results end,
    status = case when status = 'playing' then 'lost' else status end,
    finished_at = coalesce(finished_at, now()),
    done_at = coalesce(done_at, now()),
    left_at = coalesce(left_at, now())
    where room_id = p_room and user_id = p_user;
  perform private.puzzle_check_end(p_room);
end;
$$;

-- ---------------------------------------------------------
-- 3) Pulizia
-- ---------------------------------------------------------
create or replace function private.close_abandoned_rooms()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_user uuid;
  v_status text;
  v_mode text;
begin
  -- Carte
  for v_id, v_status in
    select r.id, r.status
    from public.card_rooms r
    left join public.card_games g on g.room_id = r.id
    where r.status in ('lobby', 'playing')
      and private.room_abandoned(r.id, greatest(r.created_at, r.started_at, g.updated_at))
    for update of r skip locked
  loop
    if v_status = 'lobby' then
      delete from public.card_rooms where id = v_id;
    else
      update public.card_room_players set left_at = now() where room_id = v_id and left_at is null;
      update public.card_rooms set status = 'finished', finished_at = now() where id = v_id;
    end if;
  end loop;

  -- Scacchi (non quelle per corrispondenza)
  update public.chess_games g
  set status = 'cancelled', finished_at = now(), updated_at = now(), version = g.version + 1
  where g.status in ('lobby', 'playing')
    and g.base_ms > 0
    and private.room_abandoned(g.id, greatest(g.created_at, g.started_at, g.updated_at));

  -- Sudoku
  for v_id, v_status, v_mode in
    select r.id, r.status, r.mode
    from public.rooms r
    where r.status in ('lobby', 'playing')
      and private.room_abandoned(
        r.id,
        greatest(r.created_at, r.started_at, (select max(c.created_at) from public.room_cells c where c.room_id = r.id))
      )
    for update skip locked
  loop
    if v_status = 'lobby' or v_mode = 'coop' then
      delete from public.rooms where id = v_id;
    else
      update public.room_players set out_at = now(), out_reason = 'surrender'
      where room_id = v_id and out_at is null and finished_at is null;
      update public.rooms set status = 'finished', finished_at = now() where id = v_id;
    end if;
  end loop;

  -- «Indovina»: prima i singoli giocatori spariti (solo chi ha l'app nuova ha i ping)...
  for v_id, v_user in
    select p.room_id, p.user_id
    from public.puzzle_room_players p
    join public.puzzle_rooms r on r.id = p.room_id and r.status = 'playing'
    join public.room_presence s on s.room_id = p.room_id and s.user_id = p.user_id
    where p.done_at is null and p.left_at is null and s.last_seen < now() - interval '5 minutes'
  loop
    perform private.puzzle_player_gone(v_id, v_user);
  end loop;
  -- ...poi le stanze in cui non c'è più nessuno
  for v_id, v_status in
    select r.id, r.status
    from public.puzzle_rooms r
    where r.status in ('lobby', 'playing')
      and private.room_abandoned(
        r.id,
        greatest(r.created_at, r.started_at,
          (select max(greatest(p.finished_at, p.done_at)) from public.puzzle_room_players p where p.room_id = r.id))
      )
    for update skip locked
  loop
    if v_status = 'lobby' then
      delete from public.puzzle_rooms where id = v_id;
    else
      for v_user in select p.user_id from public.puzzle_room_players p where p.room_id = v_id and p.done_at is null loop
        perform private.puzzle_player_gone(v_id, v_user);
      end loop;
      -- se tutti avevano già finito ma la stanza era rimasta aperta
      perform private.puzzle_check_end(v_id);
    end if;
  end loop;

  -- I segni di vita vecchi non servono più
  delete from public.room_presence where last_seen < now() - interval '2 days';
end;
$$;

revoke execute on function private.room_abandoned(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function private.puzzle_player_gone(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.close_abandoned_rooms() from public, anon, authenticated;

-- ---------------------------------------------------------
-- 4) Gli elenchi delle stanze puliscono prima di rispondere
-- ---------------------------------------------------------
-- Stessi risultati di prima (20261123000001, 20261130000001, 20261205000001, 20261118000001), ma senza le
-- stanze abbandonate anche se pg_cron non c'è.

create or replace function public.my_card_rooms()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.close_abandoned_rooms();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'room_id', r.id, 'code', r.code, 'game', r.game, 'status', r.status,
      'players', (select count(*) from public.card_room_players x where x.room_id = r.id and x.left_at is null),
      'seats', r.seats
    ) order by r.created_at desc), '[]'::jsonb)
    from public.card_rooms r
    join public.card_room_players me on me.room_id = r.id and me.user_id = auth.uid() and me.left_at is null
    where r.status in ('lobby', 'playing')
  );
end;
$$;

create or replace function public.my_chess_games()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.close_abandoned_rooms();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'game_id', g.id, 'code', g.code, 'status', g.status,
      'base_ms', g.base_ms, 'inc_ms', g.inc_ms,
      'my_color', case when g.white_id = auth.uid() then 'w' when g.black_id = auth.uid() then 'b' else null end,
      'turn', split_part(g.state->>'fen', ' ', 2),
      'moves', jsonb_array_length(g.state->'moves'),
      'opponent', (select username from public.profiles where id = case when g.host_id = auth.uid() then g.guest_id else g.host_id end)
    ) order by g.updated_at desc), '[]'::jsonb)
    from public.chess_games g
    where auth.uid() in (g.host_id, g.guest_id) and g.status in ('lobby', 'playing')
  );
end;
$$;

create or replace function public.my_puzzle_rooms(p_game text)
returns table (room_id uuid, code text, status text, players bigint)
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.close_abandoned_rooms();
  return query
    select r.id, r.code, r.status, (select count(*) from public.puzzle_room_players x where x.room_id = r.id)
    from public.puzzle_rooms r
    join public.puzzle_room_players me on me.room_id = r.id and me.user_id = auth.uid() and me.left_at is null
    where r.game = p_game and r.status in ('lobby', 'playing')
    order by r.created_at desc;
end;
$$;

create or replace function public.my_active_rooms()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.close_abandoned_rooms();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'room_id', r.id, 'code', r.code, 'mode', r.mode, 'difficulty', r.difficulty,
      'status', r.status,
      'players', (select count(*) from public.room_players x where x.room_id = r.id)
    ) order by r.created_at desc), '[]'::jsonb)
    from public.rooms r
    join public.room_players me on me.room_id = r.id and me.user_id = auth.uid()
    where r.status in ('lobby', 'playing')
  );
end;
$$;

-- ---------------------------------------------------------
-- 5) Ogni 2 minuti con pg_cron (se il progetto lo permette)
-- ---------------------------------------------------------
do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
exception when others then
  raise notice 'pg_cron non disponibile (%): le stanze si chiudono quando qualcuno apre l''elenco delle stanze', sqlerrm;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'gameslobby-stanze-abbandonate';
    perform cron.schedule('gameslobby-stanze-abbandonate', '*/2 * * * *', 'select private.close_abandoned_rooms()');
  end if;
exception when others then
  raise notice 'Pianificazione con pg_cron non riuscita (%): le stanze si chiudono quando qualcuno apre l''elenco', sqlerrm;
end;
$$;
