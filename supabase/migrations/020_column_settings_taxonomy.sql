-- Column-level user settings (aggregation, date format, etc.)
create table column_settings (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade not null,
  column_name text not null,
  owner_id uuid references auth.users not null,
  aggregation text,
  display_format text,
  format_locale text default 'us',
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(dataset_id, column_name)
);

alter table column_settings enable row level security;

create policy "column_settings_owner"
  on column_settings for all
  using (owner_id = auth.uid());

-- Extend dimension_taxonomies for position-specific delimiters
alter table dimension_taxonomies
  add column if not exists delimiter_mode text default 'global'
    check (delimiter_mode in ('global', 'position_specific')),
  add column if not exists position_delimiters jsonb;

-- Extend taxonomy_violations for AI corrections and status tracking
alter table taxonomy_violations
  add column if not exists ai_suggestion text,
  add column if not exists corrected_value text,
  add column if not exists status text default 'open'
    check (status in ('open', 'corrected', 'dismissed'));
