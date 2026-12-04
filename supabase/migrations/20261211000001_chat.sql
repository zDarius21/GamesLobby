-- =========================================================
-- GamesLobby · chat private e di gruppo con cifratura end-to-end
--
-- Contratto completo in docs/chat-e2e.md. Il server salva solo testo cifrato (messaggi e nomi dei gruppi) e le
-- chiavi delle conversazioni cifrate per ogni dispositivo: non vede mai una chiave in chiaro, quindi non può
-- generarle né ricifrarle. Per questo, quando cambiano i membri di un gruppo, si limita ad alzare key_version:
-- la chiave nuova la crea il primo client che se ne accorge (rotate_conversation_key).
--
-- Solo oggetti nuovi: nessuna tabella, funzione, policy o trigger esistente viene modificato.
-- La chat delle stanze (room_messages) resta separata e invariata.
-- =========================================================

-- ---------------------------------------------------------
-- TABELLE
-- ---------------------------------------------------------

/** Un dispositivo = un'installazione dell'app per un utente, con la sua chiave pubblica X25519. */
create table if not exists public.device_keys (
  device_id     uuid primary key,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  -- base64 standard di 32 byte
  public_key    text not null check (char_length(public_key) = 44),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index if not exists device_keys_user_idx on public.device_keys (user_id);

create table if not exists public.conversations (
  -- lo genera il client: serve prima della creazione, perché entra nell'AAD delle chiavi cifrate
  id                uuid primary key,
  kind              text not null check (kind in ('direct', 'group')),
  -- solo direct: "<uuid minore>:<uuid maggiore>", unico, così due amici hanno una sola chat 1 a 1
  direct_key        text unique,
  name_ciphertext   text check (char_length(name_ciphertext) <= 400),
  name_key_version  int,
  key_version       int not null default 1 check (key_version >= 1),
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  last_message_at   timestamptz not null default now(),
  check (
    (kind = 'direct' and direct_key is not null and name_ciphertext is null)
    or (kind = 'group' and direct_key is null)
  )
);

create table if not exists public.conversation_members (
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  role             text not null default 'member' check (role in ('admin', 'member')),
  joined_at        timestamptz not null default now(),
  last_read_id     bigint not null default 0,
  muted            boolean not null default false,
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

/** Chiave di ogni versione della conversazione, cifrata per ogni dispositivo dei membri ("w1.…"). */
create table if not exists public.conversation_keys (
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  key_version      int not null,
  device_id        uuid not null references public.device_keys (device_id) on delete cascade,
  wrapped_key      text not null check (char_length(wrapped_key) <= 200),
  created_at       timestamptz not null default now(),
  primary key (conversation_id, key_version, device_id)
);

create table if not exists public.messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  user_id          uuid references public.profiles (id) on delete set null,
  -- copia del nome al momento dell'invio, così il messaggio in tempo reale si mostra subito
  username         text,
  kind             text not null check (kind in ('text', 'invite', 'system')),
  key_version      int,
  ciphertext       text check (char_length(ciphertext) <= 6000),
  -- niente FK: il dispositivo può sparire (uscita dall'account, limite di 5) e il messaggio deve restare
  sender_device    uuid,
  -- inviti e messaggi di sistema sono in chiaro: il server li compone leggendo i propri dati
  payload          jsonb,
  created_at       timestamptz not null default now(),
  check (
    (kind = 'text' and ciphertext is not null and key_version is not null and payload is null)
    or (kind in ('invite', 'system') and payload is not null and ciphertext is null)
  )
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, id);
-- per il limite anti-spam (messaggi recenti di un utente su tutte le chat)
create index if not exists messages_user_idx on public.messages (user_id, created_at);

-- ---------------------------------------------------------
-- APPARTENENZA E RLS (solo lettura: si scrive soltanto con le funzioni qui sotto)
-- ---------------------------------------------------------

/** L'utente corrente è membro della conversazione? */
create or replace function public.is_conversation_member(p_conv uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conv and user_id = (select auth.uid())
  );
$$;

alter table public.device_keys enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.conversation_keys enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Vedo i miei dispositivi" on public.device_keys;
create policy "Vedo i miei dispositivi"
  on public.device_keys for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Vedo le mie conversazioni" on public.conversations;
create policy "Vedo le mie conversazioni"
  on public.conversations for select to authenticated
  using (public.is_conversation_member(id));

drop policy if exists "Vedo i membri delle mie conversazioni" on public.conversation_members;
create policy "Vedo i membri delle mie conversazioni"
  on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id));

-- solo le copie cifrate per i miei dispositivi
drop policy if exists "Vedo le chiavi dei miei dispositivi" on public.conversation_keys;
create policy "Vedo le chiavi dei miei dispositivi"
  on public.conversation_keys for select to authenticated
  using (exists (
    select 1 from public.device_keys d
    where d.device_id = conversation_keys.device_id and d.user_id = (select auth.uid())
  ));

-- un nuovo membro non vede i messaggi di prima del suo ingresso
drop policy if exists "Vedo i messaggi delle mie conversazioni" on public.messages;
create policy "Vedo i messaggi delle mie conversazioni"
  on public.messages for select to authenticated
  using (exists (
    select 1 from public.conversation_members m
    where m.conversation_id = messages.conversation_id
      and m.user_id = (select auth.uid())
      and messages.created_at >= m.joined_at
  ));

-- ---------------------------------------------------------
-- FUNZIONI INTERNE
-- ---------------------------------------------------------
create schema if not exists private;

/**
 * Controlla p_keys = [{ device_id, wrapped_key }]: formato (invalid_key) e che ogni dispositivo sia di un membro
 * attuale della conversazione (invalid_device). Va chiamata dopo aver inserito i membri.
 */
create or replace function private.chat_validate_keys(p_conv uuid, p_keys jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  e jsonb;
  v_device uuid;
  v_wrapped text;
begin
  if p_keys is null or jsonb_typeof(p_keys) <> 'array' or jsonb_array_length(p_keys) > 200 then
    raise exception 'invalid_key';
  end if;
  for e in select value from jsonb_array_elements(p_keys) loop
    if jsonb_typeof(e) <> 'object' then raise exception 'invalid_key'; end if;
    v_wrapped := e ->> 'wrapped_key';
    if v_wrapped is null or left(v_wrapped, 3) <> 'w1.' or char_length(v_wrapped) > 200 then
      raise exception 'invalid_key';
    end if;
    begin
      v_device := (e ->> 'device_id')::uuid;
    exception when others then
      raise exception 'invalid_device';
    end;
    if v_device is null or not exists (
      select 1 from public.device_keys d
      join public.conversation_members m on m.user_id = d.user_id and m.conversation_id = p_conv
      where d.device_id = v_device
    ) then
      raise exception 'invalid_device';
    end if;
  end loop;
end;
$$;

/**
 * Salva le chiavi di una versione (già validate). Con p_require_mine almeno una deve essere per un dispositivo
 * del chiamante (keys_missing): chi crea o ruota la chiave deve poterla rileggere.
 */
create or replace function private.chat_store_keys(p_conv uuid, p_version int, p_keys jsonb, p_require_mine boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.chat_validate_keys(p_conv, p_keys);
  if p_require_mine and not exists (
    select 1 from jsonb_array_elements(p_keys) e
    join public.device_keys d on d.device_id = (e.value ->> 'device_id')::uuid
    where d.user_id = auth.uid()
  ) then
    raise exception 'keys_missing';
  end if;
  insert into public.conversation_keys (conversation_id, key_version, device_id, wrapped_key)
  select p_conv, p_version, (e.value ->> 'device_id')::uuid, e.value ->> 'wrapped_key'
  from jsonb_array_elements(p_keys) e
  on conflict do nothing;
end;
$$;

/** Nome cifrato del gruppo: obbligatorio, formato "m1." e al massimo 400 caratteri. */
create or replace function private.chat_check_name(p_name_ciphertext text)
returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_name_ciphertext is null or p_name_ciphertext = '' then raise exception 'name_required'; end if;
  if left(p_name_ciphertext, 3) <> 'm1.' or char_length(p_name_ciphertext) > 400 then
    raise exception 'invalid_name';
  end if;
end;
$$;

/** Limite anti-spam comune a messaggi e inviti: 8 in 10 secondi per utente, su tutte le chat. */
create or replace function private.chat_rate_limit(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (
    select count(*) from public.messages
    where user_id = p_user and kind in ('text', 'invite') and created_at > now() - interval '10 seconds'
  ) >= 8 then
    raise exception 'chat_too_fast';
  end if;
end;
$$;

/**
 * Messaggio di sistema (in chiaro): payload { event, actor: {user_id, username}, targets: [{user_id, username}] }.
 * created_at = clock_timestamp(), così cade dopo il joined_at dei membri appena aggiunti e loro lo vedono.
 */
create or replace function private.chat_system_message(p_conv uuid, p_actor uuid, p_event text, p_targets uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
  v_targets jsonb;
begin
  select username into v_name from public.profiles where id = p_actor;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', t.u, 'username', p.username) order by t.ord), '[]'::jsonb)
    into v_targets
  from unnest(coalesce(p_targets, '{}'::uuid[])) with ordinality t (u, ord)
  left join public.profiles p on p.id = t.u;

  insert into public.messages (conversation_id, user_id, username, kind, payload, created_at)
  values (
    p_conv, p_actor, v_name, 'system',
    jsonb_build_object(
      'event', p_event,
      'actor', jsonb_build_object('user_id', p_actor, 'username', v_name),
      'targets', v_targets
    ),
    clock_timestamp()
  );
  update public.conversations set last_message_at = now() where id = p_conv;
end;
$$;

revoke execute on function private.chat_validate_keys(uuid, jsonb) from public, anon, authenticated;
revoke execute on function private.chat_store_keys(uuid, int, jsonb, boolean) from public, anon, authenticated;
revoke execute on function private.chat_check_name(text) from public, anon, authenticated;
revoke execute on function private.chat_rate_limit(uuid) from public, anon, authenticated;
revoke execute on function private.chat_system_message(uuid, uuid, text, uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------
-- DISPOSITIVI
-- ---------------------------------------------------------

/** Registra (o aggiorna) la chiave pubblica di questo dispositivo. Chiamata a ogni avvio. */
create or replace function public.register_device_key(p_device uuid, p_public_key text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_owner uuid;
  v_old text;
  v_len int;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_device is null then raise exception 'invalid_device'; end if;
  if p_public_key is null or char_length(p_public_key) <> 44 or p_public_key !~ '^[A-Za-z0-9+/]{43}=$' then
    raise exception 'invalid_key';
  end if;
  begin
    v_len := octet_length(decode(p_public_key, 'base64'));
  exception when others then
    raise exception 'invalid_key';
  end;
  if v_len <> 32 then raise exception 'invalid_key'; end if;

  select user_id, public_key into v_owner, v_old from public.device_keys where device_id = p_device for update;
  if found then
    if v_owner <> me then raise exception 'device_taken'; end if;
    update public.device_keys set public_key = p_public_key, last_seen_at = now() where device_id = p_device;
    -- chiave pubblica cambiata: le copie cifrate per quella vecchia sono inutili; tolte, il dispositivo torna
    -- tra i "pending" e gli altri membri gliele ricifrano
    if v_old <> p_public_key then
      delete from public.conversation_keys where device_id = p_device;
    end if;
  else
    insert into public.device_keys (device_id, user_id, public_key) values (p_device, me, p_public_key);
  end if;

  -- al massimo 5 dispositivi: si tiene questo e i 4 visti più di recente (a cascata spariscono le loro chiavi)
  delete from public.device_keys
  where user_id = me and device_id <> p_device
    and device_id not in (
      select device_id from public.device_keys
      where user_id = me and device_id <> p_device
      order by last_seen_at desc, created_at desc
      limit 4
    );
end;
$$;

/** All'uscita dall'account: toglie il dispositivo (e a cascata le sue chiavi). */
create or replace function public.remove_device_key(p_device uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  delete from public.device_keys where device_id = p_device and user_id = auth.uid();
end;
$$;

/** Chiavi pubbliche: solo mie, dei miei amici e di chi è in una conversazione con me. Gli altri sono ignorati. */
create or replace function public.get_device_keys(p_users uuid[])
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', d.user_id, 'device_id', d.device_id, 'public_key', d.public_key)
                     order by d.user_id, d.created_at)
    from public.device_keys d
    where d.user_id = any (p_users)
      and (
        d.user_id = me
        or public.are_friends(me, d.user_id)
        or exists (
          select 1 from public.conversation_members a
          join public.conversation_members b on b.conversation_id = a.conversation_id
          where a.user_id = me and b.user_id = d.user_id
        )
      )
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------
-- CREAZIONE DELLE CONVERSAZIONI
-- ---------------------------------------------------------

/** Chat 1 a 1 esistente con quell'utente, o null. */
create or replace function public.find_direct_chat(p_user uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_user is null then return null; end if;
  return (
    select c.id from public.conversations c
    where c.direct_key = least(me, p_user)::text || ':' || greatest(me, p_user)::text
      and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = me)
  );
end;
$$;

/**
 * Crea la chat 1 a 1 con un amico, con la chiave v1 già cifrata dal client. Se esiste già (anche creata
 * nello stesso istante dall'altro) ritorna il suo id e ignora le chiavi.
 */
create or replace function public.create_direct_chat(p_id uuid, p_user uuid, p_keys jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_key text;
  v_id uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_user is null or p_user = me then raise exception 'cannot_chat_self'; end if;
  if not public.are_friends(me, p_user) then raise exception 'not_friends'; end if;

  v_key := least(me, p_user)::text || ':' || greatest(me, p_user)::text;
  select id into v_id from public.conversations where direct_key = v_key;
  if found then return v_id; end if;

  -- due creazioni contemporanee: la seconda aspetta la prima e poi non inserisce niente
  insert into public.conversations (id, kind, direct_key, created_by)
  values (p_id, 'direct', v_key, me)
  on conflict (direct_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.conversations where direct_key = v_key;
    return v_id;
  end if;

  insert into public.conversation_members (conversation_id, user_id) values (v_id, me), (v_id, p_user);
  perform private.chat_store_keys(v_id, 1, p_keys, true);
  return v_id;
end;
$$;

/** Crea un gruppo (il chiamante è admin) con nome cifrato e chiave v1 già cifrata dal client. */
create or replace function public.create_group_chat(p_id uuid, p_name_ciphertext text, p_members uuid[], p_keys jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_members uuid[];
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'username_required';
  end if;
  perform private.chat_check_name(p_name_ciphertext);

  select coalesce(array_agg(distinct u), '{}') into v_members
  from unnest(coalesce(p_members, '{}'::uuid[])) u
  where u is not null and u <> me;
  if cardinality(v_members) < 1 then raise exception 'group_needs_members'; end if;
  if cardinality(v_members) + 1 > 20 then raise exception 'group_too_big'; end if;
  if exists (select 1 from unnest(v_members) u where not public.are_friends(me, u)) then
    raise exception 'not_friends';
  end if;

  insert into public.conversations (id, kind, name_ciphertext, name_key_version, key_version, created_by)
  values (p_id, 'group', p_name_ciphertext, 1, 1, me);
  insert into public.conversation_members (conversation_id, user_id, role) values (p_id, me, 'admin');
  insert into public.conversation_members (conversation_id, user_id, role)
  select p_id, u, 'member' from unnest(v_members) u;

  perform private.chat_store_keys(p_id, 1, p_keys, true);
  perform private.chat_system_message(p_id, me, 'created', v_members);
  return p_id;
end;
$$;

-- ---------------------------------------------------------
-- GESTIONE DEI GRUPPI
-- Ogni cambio di membri porta key_version a +1 nella stessa transazione, senza chiave: il server non può
-- generarla (non vede le chiavi in chiaro), la crea il primo client che se ne accorge. Finché manca,
-- send_message rifiuta con stale_key, così nessuno scrive con una chiave che conosce anche chi è uscito.
-- ---------------------------------------------------------

/** L'admin aggiunge amici suoi al gruppo (massimo 20 membri in tutto). */
create or replace function public.add_group_members(p_conv uuid, p_members uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  v_role text;
  v_new uuid[];
  v_joined timestamptz;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  -- il lock serializza i cambi di membri e gli invii (send_message usa for share)
  select * into c from public.conversations where id = p_conv for update;
  select role into v_role from public.conversation_members where conversation_id = p_conv and user_id = me;
  if c.id is null or v_role is null then raise exception 'not_member'; end if;
  if c.kind <> 'group' then raise exception 'not_group'; end if;
  if v_role <> 'admin' then raise exception 'not_admin'; end if;

  select coalesce(array_agg(distinct u), '{}') into v_new
  from unnest(coalesce(p_members, '{}'::uuid[])) u
  where u is not null
    and not exists (select 1 from public.conversation_members m where m.conversation_id = p_conv and m.user_id = u);
  if cardinality(v_new) = 0 then return; end if;
  if exists (select 1 from unnest(v_new) u where not public.are_friends(me, u)) then
    raise exception 'not_friends';
  end if;
  if (select count(*) from public.conversation_members where conversation_id = p_conv) + cardinality(v_new) > 20 then
    raise exception 'group_too_big';
  end if;

  -- clock_timestamp(): dopo il lock, quindi dopo ogni messaggio inviato con la chiave vecchia; i nuovi membri
  -- non vedono nemmeno quelli (non avrebbero la chiave per leggerli)
  v_joined := clock_timestamp();
  insert into public.conversation_members (conversation_id, user_id, role, joined_at)
  select p_conv, u, 'member', v_joined from unnest(v_new) u;
  update public.conversations set key_version = key_version + 1 where id = p_conv;
  perform private.chat_system_message(p_conv, me, 'added', v_new);
end;
$$;

/** L'admin toglie un membro (non se stesso: per uscire c'è leave_group). */
create or replace function public.remove_group_member(p_conv uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  v_role text;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into c from public.conversations where id = p_conv for update;
  select role into v_role from public.conversation_members where conversation_id = p_conv and user_id = me;
  if c.id is null or v_role is null then raise exception 'not_member'; end if;
  if c.kind <> 'group' then raise exception 'not_group'; end if;
  if v_role <> 'admin' then raise exception 'not_admin'; end if;
  if p_user = me then raise exception 'cannot_remove_self'; end if;

  delete from public.conversation_members where conversation_id = p_conv and user_id = p_user;
  -- già fuori: niente da fare (nessuna rotazione inutile)
  if not found then return; end if;
  update public.conversations set key_version = key_version + 1 where id = p_conv;
  perform private.chat_system_message(p_conv, me, 'removed', array[p_user]);
end;
$$;

/** Esco dal gruppo. Se ero l'ultimo admin, lo diventa il membro entrato prima; se non resta nessuno, si cancella. */
create or replace function public.leave_group(p_conv uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  v_next uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into c from public.conversations where id = p_conv for update;
  if c.id is null or not exists (
    select 1 from public.conversation_members where conversation_id = p_conv and user_id = me
  ) then
    raise exception 'not_member';
  end if;
  if c.kind <> 'group' then raise exception 'not_group'; end if;

  delete from public.conversation_members where conversation_id = p_conv and user_id = me;

  if not exists (select 1 from public.conversation_members where conversation_id = p_conv) then
    delete from public.conversations where id = p_conv;
    return;
  end if;

  if not exists (select 1 from public.conversation_members where conversation_id = p_conv and role = 'admin') then
    select user_id into v_next from public.conversation_members
    where conversation_id = p_conv order by joined_at, user_id limit 1;
    update public.conversation_members set role = 'admin' where conversation_id = p_conv and user_id = v_next;
  end if;

  update public.conversations set key_version = key_version + 1 where id = p_conv;
  perform private.chat_system_message(p_conv, me, 'left', '{}');
  -- dopo "left": l'id più alto lo mette dopo nella conversazione
  if v_next is not null then
    perform private.chat_system_message(p_conv, me, 'admin', array[v_next]);
  end if;
end;
$$;

/** L'admin cambia il nome, cifrato con la chiave della versione corrente. */
create or replace function public.rename_group(p_conv uuid, p_name_ciphertext text, p_key_version int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  v_role text;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into c from public.conversations where id = p_conv for update;
  select role into v_role from public.conversation_members where conversation_id = p_conv and user_id = me;
  if c.id is null or v_role is null then raise exception 'not_member'; end if;
  if c.kind <> 'group' then raise exception 'not_group'; end if;
  if v_role <> 'admin' then raise exception 'not_admin'; end if;
  if p_key_version is distinct from c.key_version then raise exception 'stale_key'; end if;
  perform private.chat_check_name(p_name_ciphertext);

  update public.conversations
  set name_ciphertext = p_name_ciphertext, name_key_version = p_key_version
  where id = p_conv;
  perform private.chat_system_message(p_conv, me, 'renamed', '{}');
end;
$$;

-- ---------------------------------------------------------
-- CHIAVI DELLE CONVERSAZIONI
-- ---------------------------------------------------------

/**
 * Prima chiave della versione corrente (dopo un cambio di membri). Vince il primo client: il lock sulla
 * conversazione serializza le chiamate e la seconda trova le chiavi già presenti (key_already_set).
 * Per i gruppi il nome va ricifrato con la chiave nuova (chi è uscito conosce quella vecchia).
 */
create or replace function public.rotate_conversation_key(
  p_conv uuid, p_version int, p_keys jsonb, p_name_ciphertext text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into c from public.conversations where id = p_conv for update;
  if c.id is null or not public.is_conversation_member(p_conv) then raise exception 'not_member'; end if;
  if p_version is distinct from c.key_version then raise exception 'stale_key'; end if;
  if exists (select 1 from public.conversation_keys where conversation_id = p_conv and key_version = p_version) then
    raise exception 'key_already_set';
  end if;
  if c.kind = 'group' then
    perform private.chat_check_name(p_name_ciphertext);
  end if;

  perform private.chat_store_keys(p_conv, p_version, p_keys, true);
  if c.kind = 'group' then
    update public.conversations
    set name_ciphertext = p_name_ciphertext, name_key_version = p_version
    where id = p_conv;
  end if;
end;
$$;

/**
 * Dispositivi dei membri a cui manca la chiave della versione corrente, nelle mie conversazioni in cui quella
 * versione ha già almeno una chiave (altrimenti serve prima la rotazione).
 */
create or replace function public.pending_conversation_keys()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'conversation_id', c.id, 'key_version', c.key_version,
      'user_id', d.user_id, 'device_id', d.device_id, 'public_key', d.public_key
    ) order by c.id, d.user_id, d.device_id)
    from public.conversation_members mine
    join public.conversations c on c.id = mine.conversation_id
    join public.conversation_members m on m.conversation_id = c.id
    join public.device_keys d on d.user_id = m.user_id
    where mine.user_id = me
      and exists (
        select 1 from public.conversation_keys k where k.conversation_id = c.id and k.key_version = c.key_version
      )
      and not exists (
        select 1 from public.conversation_keys k
        where k.conversation_id = c.id and k.key_version = c.key_version and k.device_id = d.device_id
      )
  ), '[]'::jsonb);
end;
$$;

/** Distribuisce la chiave corrente ai dispositivi che non ce l'hanno. Le copie già presenti non si toccano. */
create or replace function public.share_conversation_keys(p_conv uuid, p_version int, p_keys jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into c from public.conversations where id = p_conv for share;
  if c.id is null or not public.is_conversation_member(p_conv) then raise exception 'not_member'; end if;
  if p_version is distinct from c.key_version then raise exception 'stale_key'; end if;
  if not exists (select 1 from public.conversation_keys where conversation_id = p_conv and key_version = p_version) then
    raise exception 'key_not_set';
  end if;
  perform private.chat_store_keys(p_conv, p_version, p_keys, false);
end;
$$;

/** Tutte le versioni della chiave cifrate per un mio dispositivo. */
create or replace function public.get_conversation_keys(p_conv uuid, p_device uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not public.is_conversation_member(p_conv) then raise exception 'not_member'; end if;
  if not exists (select 1 from public.device_keys where device_id = p_device and user_id = me) then
    raise exception 'invalid_device';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('key_version', k.key_version, 'wrapped_key', k.wrapped_key)
                     order by k.key_version)
    from public.conversation_keys k
    where k.conversation_id = p_conv and k.device_id = p_device
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------
-- MESSAGGI
-- ---------------------------------------------------------

/** Messaggio cifrato ("m1.…") con la chiave della versione corrente. */
create or replace function public.send_message(p_conv uuid, p_key_version int, p_ciphertext text, p_device uuid)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  v_other uuid;
  v_id bigint;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  -- for share: aspetta un cambio di membri in corso, così non si scrive con una versione appena superata
  select * into c from public.conversations where id = p_conv for share;
  if c.id is null or not public.is_conversation_member(p_conv) then raise exception 'not_member'; end if;
  if p_key_version is distinct from c.key_version or not exists (
    select 1 from public.conversation_keys where conversation_id = p_conv and key_version = p_key_version
  ) then
    raise exception 'stale_key';
  end if;
  if p_ciphertext is null or left(p_ciphertext, 3) <> 'm1.' then raise exception 'invalid_message'; end if;
  if char_length(p_ciphertext) > 6000 then raise exception 'message_too_long'; end if;
  if not exists (select 1 from public.device_keys where device_id = p_device and user_id = me) then
    raise exception 'invalid_device';
  end if;
  if c.kind = 'direct' then
    select user_id into v_other from public.conversation_members where conversation_id = p_conv and user_id <> me;
    if v_other is null or not public.are_friends(me, v_other) then raise exception 'not_friends'; end if;
  end if;
  perform private.chat_rate_limit(me);

  insert into public.messages (conversation_id, user_id, username, kind, key_version, ciphertext, sender_device)
  values (p_conv, me, (select username from public.profiles where id = me), 'text', p_key_version, p_ciphertext, p_device)
  returning id into v_id;
  update public.conversations set last_message_at = now() where id = p_conv;
  update public.conversation_members set last_read_id = greatest(last_read_id, v_id)
  where conversation_id = p_conv and user_id = me;
  -- pulizia: i messaggi restano 180 giorni
  delete from public.messages where conversation_id = p_conv and created_at < now() - interval '180 days';
  return v_id;
end;
$$;

/**
 * Invito a giocare a una stanza in cui sono e che è ancora in attesa. Codice, gioco e nome li legge il server:
 * dal client arrivano solo tipo e id della stanza.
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
    v_label := case v_game
      when 'flags' then 'Indovina la bandiera'
      when 'words' then 'Indovina la parola'
      when 'angles' then 'Indovina l''angolo'
      when 'reflex' then 'Reflex tester'
      else v_game
    end;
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

/** Fino a p_limit (max 100) messaggi prima di p_before, dal più vecchio; solo da quando sono entrato. */
create or replace function public.get_messages(p_conv uuid, p_before bigint default null, p_limit int default 50)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_joined timestamptz;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select joined_at into v_joined from public.conversation_members where conversation_id = p_conv and user_id = me;
  if not found then raise exception 'not_member'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'user_id', g.user_id, 'username', g.username, 'kind', g.kind, 'key_version', g.key_version,
      'ciphertext', g.ciphertext, 'sender_device', g.sender_device, 'payload', g.payload, 'created_at', g.created_at
    ) order by g.id)
    from (
      select * from public.messages
      where conversation_id = p_conv and created_at >= v_joined and (p_before is null or id < p_before)
      order by id desc
      limit least(greatest(coalesce(p_limit, 50), 1), 100)
    ) g
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------
-- ELENCO E STATO DELLE CONVERSAZIONI
-- ---------------------------------------------------------

/** Le mie conversazioni, dalla più recente, con ultimo messaggio visibile e non letti (max 99). */
create or replace function public.list_conversations()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(x.obj order by x.last_message_at desc, x.id)
    from (
      select c.id, c.last_message_at, jsonb_build_object(
        'id', c.id,
        'kind', c.kind,
        'name_ciphertext', c.name_ciphertext,
        'name_key_version', c.name_key_version,
        'key_version', c.key_version,
        'has_key', exists (
          select 1 from public.conversation_keys k where k.conversation_id = c.id and k.key_version = c.key_version
        ),
        'role', m.role,
        'muted', m.muted,
        'member_count', (select count(*) from public.conversation_members mm where mm.conversation_id = c.id),
        'other', case when c.kind = 'direct' then (
          select jsonb_build_object('user_id', p.id, 'username', p.username, 'avatar_url', p.avatar_url)
          from public.conversation_members mm
          join public.profiles p on p.id = mm.user_id
          where mm.conversation_id = c.id and mm.user_id <> me
          limit 1
        ) end,
        'last', (
          select jsonb_build_object(
            'id', g.id, 'user_id', g.user_id, 'username', g.username, 'kind', g.kind, 'key_version', g.key_version,
            'ciphertext', g.ciphertext, 'payload', g.payload, 'created_at', g.created_at
          )
          from public.messages g
          where g.conversation_id = c.id and g.created_at >= m.joined_at
          order by g.id desc
          limit 1
        ),
        'unread', (
          select count(*) from (
            select 1 from public.messages g
            where g.conversation_id = c.id and g.id > m.last_read_id and g.created_at >= m.joined_at
              and g.user_id is distinct from me
            limit 99
          ) u
        ),
        'last_message_at', c.last_message_at
      ) as obj
      from public.conversation_members m
      join public.conversations c on c.id = m.conversation_id
      where m.user_id = me
    ) x
  ), '[]'::jsonb);
end;
$$;

/** Dettagli di una conversazione e dei suoi membri. */
create or replace function public.get_conversation(p_conv uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  m public.conversation_members;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into m from public.conversation_members where conversation_id = p_conv and user_id = me;
  if not found then raise exception 'not_member'; end if;
  select * into c from public.conversations where id = p_conv;
  return jsonb_build_object(
    'id', c.id,
    'kind', c.kind,
    'name_ciphertext', c.name_ciphertext,
    'name_key_version', c.name_key_version,
    'key_version', c.key_version,
    'has_key', exists (
      select 1 from public.conversation_keys k where k.conversation_id = c.id and k.key_version = c.key_version
    ),
    'created_by', c.created_by,
    'my_role', m.role,
    'muted', m.muted,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', mm.user_id, 'username', p.username, 'avatar_url', p.avatar_url,
        'role', mm.role, 'joined_at', mm.joined_at
      ) order by mm.joined_at, mm.user_id)
      from public.conversation_members mm
      left join public.profiles p on p.id = mm.user_id
      where mm.conversation_id = c.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.mark_conversation_read(p_conv uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  update public.conversation_members
  set last_read_id = greatest(
    last_read_id,
    coalesce((select max(id) from public.messages where conversation_id = p_conv), 0)
  )
  where conversation_id = p_conv and user_id = me;
  if not found then raise exception 'not_member'; end if;
end;
$$;

/** Silenzia (niente push) o riattiva una conversazione. */
create or replace function public.set_conversation_muted(p_conv uuid, p_muted boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  update public.conversation_members set muted = coalesce(p_muted, false)
  where conversation_id = p_conv and user_id = me;
  if not found then raise exception 'not_member'; end if;
end;
$$;

-- ---------------------------------------------------------
-- NOTIFICHE PUSH (senza il testo, che il server non conosce)
-- ---------------------------------------------------------

/**
 * Una notifica a ogni telefono dei membri, tranne il mittente e chi ha silenziato la conversazione, con una sola
 * richiesta al servizio push di Expo invece di una per membro. Expo accetta al massimo 100 notifiche per
 * richiesta (docs.expo.dev/push-notifications/sending-notifications, "HTTP/2 API"): oltre si divide in blocchi.
 * Stesso formato e stessa gestione degli errori di private.notify_user: non blocca mai l'invio del messaggio.
 */
create or replace function private.chat_notify_members(
  p_conv uuid, p_sender uuid, p_title text, p_body text, p_data jsonb
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_batch jsonb;
begin
  for v_batch in
    select jsonb_agg(jsonb_build_object(
      'to', t.token, 'title', p_title, 'body', p_body, 'data', p_data,
      'sound', 'default', 'channelId', 'default', 'priority', 'high'
    ) order by t.n)
    from (
      select pt.token, row_number() over (order by pt.token) - 1 as n
      from public.push_tokens pt
      join public.conversation_members m on m.user_id = pt.user_id
      where m.conversation_id = p_conv and m.user_id is distinct from p_sender and not m.muted
    ) t
    group by t.n / 100
    order by t.n / 100
  loop
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_batch,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
      );
    exception when others then
      raise warning 'Notifica push non inviata: %', sqlerrm;
    end;
  end loop;
exception when others then
  raise warning 'Notifica push non inviata: %', sqlerrm;
end;
$$;

revoke execute on function private.chat_notify_members(uuid, uuid, text, text, jsonb) from public, anon, authenticated;

create or replace function private.on_chat_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_kind text;
  v_name text := '@' || coalesce(new.username, 'qualcuno');
  v_title text;
  v_body text;
begin
  select kind into v_kind from public.conversations where id = new.conversation_id;
  if new.kind = 'invite' then
    v_title := 'Invito a giocare';
    v_body := v_name || ' ti invita a ' || coalesce(new.payload ->> 'label', 'giocare');
  elsif v_kind = 'group' then
    v_title := 'Nuovo messaggio nel gruppo';
    v_body := v_name || ' ha scritto nel gruppo';
  else
    v_title := v_name;
    v_body := 'Nuovo messaggio';
  end if;
  perform private.chat_notify_members(new.conversation_id, new.user_id, v_title, v_body,
    jsonb_build_object('url', '/chat/' || new.conversation_id));
  return new;
end;
$$;

drop trigger if exists messages_notify on public.messages;
create trigger messages_notify
  after insert on public.messages
  for each row when (new.kind in ('text', 'invite'))
  execute function private.on_chat_message();

-- ---------------------------------------------------------
-- REALTIME (le righe arrivano solo a chi le può leggere secondo le policy qui sopra)
-- ---------------------------------------------------------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages', 'conversations', 'conversation_members', 'conversation_keys'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
