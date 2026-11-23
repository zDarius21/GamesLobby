-- =========================================================
-- Sudoku+ · Bucket per le immagini del profilo
-- Percorso dei file: avatars/<user_id>/avatar-<timestamp>.jpg
-- =========================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "Avatar leggibili da tutti"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "Carico avatar solo nella mia cartella"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Aggiorno avatar solo nella mia cartella"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Cancello avatar solo nella mia cartella"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
