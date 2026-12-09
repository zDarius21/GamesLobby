-- Invitare di nuovo un amico (dopo 20 secondi dal tasto «Invita» delle sale d'attesa).
--
-- Le funzioni invite_to_* fanno `insert ... on conflict do nothing`: un secondo invito alla stessa persona
-- non cambiava niente (niente notifica push, niente popup). Questo trigger, prima dell'inserimento,
-- toglie l'invito vecchio: così l'insert va a buon fine e partono di nuovo notifica e popup.
-- Se l'invito vecchio è troppo recente l'insert viene saltato (l'app aspetta 20 secondi; qui 15 di
-- margine per gli orologi non allineati), così non si possono mandare raffiche di notifiche.

create or replace function public.replace_old_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  key_col text := tg_argv[0];  -- room_id oppure game_id
  key_val uuid := (to_jsonb(new) ->> key_col)::uuid;
  last_at timestamptz;
begin
  execute format('select created_at from public.%I where %I = $1 and to_user = $2', tg_table_name, key_col)
    into last_at using key_val, new.to_user;
  if last_at is null then
    return new;
  end if;
  if last_at > now() - interval '15 seconds' then
    return null;  -- troppo presto: resta l'invito di prima
  end if;
  execute format('delete from public.%I where %I = $1 and to_user = $2', tg_table_name, key_col)
    using key_val, new.to_user;
  return new;
end;
$$;

drop trigger if exists room_invites_replace on public.room_invites;
create trigger room_invites_replace
  before insert on public.room_invites
  for each row execute function public.replace_old_invite('room_id');

drop trigger if exists card_room_invites_replace on public.card_room_invites;
create trigger card_room_invites_replace
  before insert on public.card_room_invites
  for each row execute function public.replace_old_invite('room_id');

drop trigger if exists chess_invites_replace on public.chess_invites;
create trigger chess_invites_replace
  before insert on public.chess_invites
  for each row execute function public.replace_old_invite('game_id');

drop trigger if exists puzzle_room_invites_replace on public.puzzle_room_invites;
create trigger puzzle_room_invites_replace
  before insert on public.puzzle_room_invites
  for each row execute function public.replace_old_invite('room_id');
