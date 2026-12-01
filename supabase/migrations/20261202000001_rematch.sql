-- =========================================================
-- GamesLobby · "Rigioca" a fine partita online (Sudoku e carte)
--
-- Chi preme per primo "Rigioca" crea una nuova stanza con le stesse impostazioni (ne diventa l'host)
-- e la vecchia stanza la segnala in rematch_id; gli altri giocatori lo vedono in tempo reale e,
-- premendo "Rigioca", entrano direttamente nella nuova stanza (nelle carte riprendendo il proprio posto,
-- così le coppie restano le stesse). Ricevono anche un invito, nel caso abbiano già lasciato la schermata.
-- =========================================================

alter table public.rooms add column if not exists rematch_id uuid references public.rooms (id) on delete set null;
alter table public.rooms add column if not exists rematch_by uuid references public.profiles (id) on delete set null;
alter table public.card_rooms add column if not exists rematch_id uuid references public.card_rooms (id) on delete set null;
alter table public.card_rooms add column if not exists rematch_by uuid references public.profiles (id) on delete set null;

-- ---------------------------------------------------------
-- Sudoku
-- ---------------------------------------------------------
create or replace function public.rematch_room(p_room uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
  nr public.rooms;
  v_new uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into r from public.rooms where id = p_room for update;
  if not found or not public.is_room_member(p_room) then raise exception 'not_member'; end if;
  if r.status <> 'finished' then raise exception 'room_not_finished'; end if;

  -- C'è già una rivincita in attesa: ci si entra.
  if r.rematch_id is not null then
    select * into nr from public.rooms where id = r.rematch_id;
    if found and nr.status <> 'finished' then
      return public.join_room(nr.code);
    end if;
  end if;

  v_new := public.create_room(r.mode, r.difficulty);
  update public.rooms set rematch_id = v_new, rematch_by = me where id = p_room;
  insert into public.room_invites (room_id, from_user, to_user)
  select v_new, me, p.user_id from public.room_players p where p.room_id = p_room and p.user_id <> me
  on conflict do nothing;
  return v_new;
end;
$$;

-- ---------------------------------------------------------
-- Carte
-- ---------------------------------------------------------
create or replace function public.rematch_card_room(p_room uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.card_rooms;
  nr public.card_rooms;
  v_new uuid;
  v_old smallint;
  v_seat smallint;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into r from public.card_rooms where id = p_room for update;
  if not found or not public.is_card_room_member(p_room) then raise exception 'not_member'; end if;
  if r.status <> 'finished' then raise exception 'room_not_finished'; end if;
  select seat into v_old from public.card_room_players where room_id = p_room and user_id = me;

  -- C'è già una rivincita in attesa: ci si entra, se possibile nello stesso posto di prima.
  if r.rematch_id is not null then
    select * into nr from public.card_rooms where id = r.rematch_id for update;
    if found and nr.status <> 'finished' then
      if exists (select 1 from public.card_room_players where room_id = nr.id and user_id = me) then
        return nr.id;
      end if;
      if nr.status <> 'lobby' then raise exception 'room_already_started'; end if;
      if not exists (select 1 from public.card_room_players where room_id = nr.id and seat = v_old) then
        v_seat := v_old;
      else
        select min(s)::smallint into v_seat from generate_series(0, nr.seats - 1) s
        where s not in (select seat from public.card_room_players where room_id = nr.id);
      end if;
      if v_seat is null then raise exception 'room_full'; end if;
      insert into public.card_room_players (room_id, user_id, seat) values (nr.id, me, v_seat);
      delete from public.card_room_invites where room_id = nr.id and to_user = me;
      return nr.id;
    end if;
  end if;

  v_new := public.create_card_room(r.game, r.bot_level, r.seats);
  if v_old is not null and v_old <> 0 then
    update public.card_room_players set seat = v_old where room_id = v_new and user_id = me;
  end if;
  update public.card_rooms set rematch_id = v_new, rematch_by = me where id = p_room;
  insert into public.card_room_invites (room_id, from_user, to_user)
  select v_new, me, p.user_id from public.card_room_players p
  where p.room_id = p_room and p.user_id <> me and p.left_at is null
  on conflict do nothing;
  return v_new;
end;
$$;
