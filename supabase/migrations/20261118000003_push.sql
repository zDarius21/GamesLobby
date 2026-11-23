-- =========================================================
-- Sudoku+ · Notifiche push (richieste di amicizia e inviti)
-- Il database invia direttamente al servizio push di Expo tramite pg_net.
-- =========================================================

create extension if not exists pg_net;

create table public.push_tokens (
  token       text primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  updated_at  timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

create policy "Vedo solo i miei token"
  on public.push_tokens for select to authenticated
  using ((select auth.uid()) = user_id);

/** Associa il token di questo telefono all'utente corrente (anche se prima era di un altro account). */
create or replace function public.register_push_token(p_token text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_token !~ '^Expo(nent)?PushToken\[.+\]$' then raise exception 'invalid_token'; end if;
  insert into public.push_tokens (token, user_id) values (p_token, auth.uid())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

create schema if not exists private;

/** Invia una notifica a tutti i telefoni di un utente. Non blocca mai l'operazione che la genera. */
create or replace function private.notify_user(p_user uuid, p_title text, p_body text, p_data jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  msgs jsonb;
begin
  select jsonb_agg(jsonb_build_object(
    'to', token, 'title', p_title, 'body', p_body, 'data', p_data,
    'sound', 'default', 'channelId', 'default', 'priority', 'high'
  )) into msgs
  from public.push_tokens where user_id = p_user;

  if msgs is null then return; end if;

  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := msgs,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
  );
exception when others then
  raise warning 'Notifica push non inviata: %', sqlerrm;
end;
$$;

create or replace function private.on_friendship_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  name text;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    select username into name from public.profiles where id = new.requester_id;
    perform private.notify_user(new.addressee_id, 'Nuova richiesta di amicizia',
      '@' || name || ' vuole giocare con te', jsonb_build_object('url', '/friends'));
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    select username into name from public.profiles where id = new.addressee_id;
    perform private.notify_user(new.requester_id, 'Richiesta accettata',
      '@' || name || ' ora è tuo amico', jsonb_build_object('url', '/friends'));
  end if;
  return new;
end;
$$;

create trigger friendships_notify
  after insert or update of status on public.friendships
  for each row execute function private.on_friendship_change();

create or replace function private.on_room_invite()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  name text;
  r public.rooms;
begin
  select username into name from public.profiles where id = new.from_user;
  select * into r from public.rooms where id = new.room_id;
  perform private.notify_user(
    new.to_user,
    'Invito a giocare',
    '@' || name || ' ti invita: ' ||
      case r.mode when 'race' then 'Gara' else 'Cooperativa' end || ' · ' ||
      case r.difficulty when 'easy' then 'Facile' when 'medium' then 'Medio'
                        when 'hard' then 'Difficile' else 'Esperto' end,
    jsonb_build_object('url', '/join/' || r.code)
  );
  return new;
end;
$$;

create trigger room_invites_notify
  after insert on public.room_invites
  for each row execute function private.on_room_invite();
