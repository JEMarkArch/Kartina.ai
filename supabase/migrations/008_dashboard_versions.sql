-- 008_dashboard_versions.sql
-- Dashboard version history and reusable templates

create table dashboard_versions (
  id uuid primary key default gen_random_uuid(),
  dashboard_id uuid references dashboards on delete cascade,
  owner_id uuid references auth.users not null,
  version_number int not null,
  snapshot jsonb not null,
  change_summary text,
  created_at timestamptz default now(),
  unique (dashboard_id, version_number)
);

create table dashboard_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  category text,
  thumbnail_url text,
  layout jsonb not null,
  widget_configs jsonb not null,
  required_columns jsonb,
  is_system boolean default false,
  owner_id uuid references auth.users,
  created_at timestamptz default now()
);

alter table dashboard_versions enable row level security;
create policy "owner_access" on dashboard_versions for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table dashboard_templates enable row level security;
create policy "system_readable" on dashboard_templates for select using (is_system = true);
create policy "owner_access" on dashboard_templates for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
