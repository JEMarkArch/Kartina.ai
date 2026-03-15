-- 004_storage.sql
-- Storage bucket for dataset files with RLS

insert into storage.buckets (id, name, public)
values ('datasets', 'datasets', false);

create policy "user_folder_access"
on storage.objects for all
using (
  bucket_id = 'datasets'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'datasets'
  and (storage.foldername(name))[1] = auth.uid()::text
);
