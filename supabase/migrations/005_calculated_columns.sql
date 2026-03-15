-- 005_calculated_columns.sql
-- Calculated / derived columns per dataset

create table calculated_columns (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade,
  owner_id uuid references auth.users not null,
  name text not null,
  formula text not null,
  description text,
  data_type text,
  ai_suggested boolean default false,
  created_at timestamptz default now()
);

alter table calculated_columns enable row level security;
create policy "owner_access" on calculated_columns for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
