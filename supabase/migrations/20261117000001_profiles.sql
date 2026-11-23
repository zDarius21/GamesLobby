-- =========================================================
-- Sudoku+ · Profili utente
-- =========================================================

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is 'Profilo pubblico (username e avatar) di ogni utente.';

alter table public.profiles enable row level security;

-- Username e avatar sono visibili agli utenti autenticati (servirà per cercare gli amici).
create policy "Profili visibili agli utenti autenticati"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Ognuno modifica solo il proprio profilo"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Nessuna policy di insert/delete: il profilo viene creato dal trigger qui sotto
-- e cancellato insieme all'utente.

-- Aggiorna updated_at automaticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Crea il profilo alla registrazione (email, Google o Apple)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
