-- 001_core_schema.sql
-- Core tables for the Dashboard tool

create table datasets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  name text not null,
  created_at timestamptz default now()
);

create table data_sources (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade,
  owner_id uuid references auth.users not null,
  file_name text,
  file_type text,
  storage_path text,
  table_name text unique,
  schema_meta jsonb,
  row_count int,
  last_updated_at timestamptz default now(),
  update_count int default 0,
  created_at timestamptz default now()
);

create table column_links (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade,
  owner_id uuid references auth.users not null,
  source_a_col text,
  source_b_col text,
  source_a_id uuid references data_sources,
  source_b_id uuid references data_sources,
  link_type text,
  ai_confidence float,
  ai_reasoning text,
  user_override boolean default false,
  created_at timestamptz default now()
);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade,
  owner_id uuid references auth.users not null,
  title text,
  model_used text default 'claude-sonnet-4-20250514',
  created_at timestamptz default now()
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references conversations on delete cascade,
  owner_id uuid references auth.users not null,
  role text check (role in ('user', 'assistant', 'system', 'tool')),
  content jsonb,
  created_at timestamptz default now()
);

create table dashboards (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade,
  owner_id uuid references auth.users not null,
  title text,
  layout jsonb,
  filters jsonb,
  is_public boolean default false,
  share_token text unique,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table widgets (
  id uuid primary key default gen_random_uuid(),
  dashboard_id uuid references dashboards on delete cascade,
  owner_id uuid references auth.users not null,
  widget_type text check (widget_type in ('chart', 'text', 'filter')),
  chart_config jsonb,
  text_content text,
  source_query text,
  position jsonb,
  filter_scope text default 'global',
  style_overrides jsonb,
  created_at timestamptz default now()
);

create table user_api_keys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  provider text not null,
  encrypted_key text not null,
  created_at timestamptz default now()
);

create table dimension_taxonomies (
  id uuid primary key default gen_random_uuid(),
  data_source_id uuid references data_sources on delete cascade,
  owner_id uuid references auth.users not null,
  column_name text not null,
  delimiter text not null,
  expected_levels int,
  level_definitions jsonb not null,
  violation_mode text default 'flag' check (violation_mode in ('flag', 'exclude', 'include_only')),
  created_at timestamptz default now()
);

create table taxonomy_violations (
  id uuid primary key default gen_random_uuid(),
  taxonomy_id uuid references dimension_taxonomies on delete cascade,
  owner_id uuid references auth.users not null,
  row_index int,
  column_value text,
  violation_type text,
  violation_detail jsonb,
  created_at timestamptz default now()
);

create table data_source_schedules (
  id uuid primary key default gen_random_uuid(),
  data_source_id uuid references data_sources on delete cascade,
  owner_id uuid references auth.users not null,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly', 'custom')),
  custom_interval_days int,
  next_due_at timestamptz not null,
  grace_period_hours int default 24,
  is_active boolean default true,
  last_notified_at timestamptz,
  created_at timestamptz default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  type text not null,
  title text not null,
  body text,
  metadata jsonb,
  is_read boolean default false,
  email_sent boolean default false,
  created_at timestamptz default now()
);

create table data_connectors (
  id uuid primary key default gen_random_uuid(),
  data_source_id uuid references data_sources on delete cascade,
  owner_id uuid references auth.users not null,
  connector_type text not null check (connector_type in ('s3', 'gcs', 'azure_blob', 'sftp', 'http', 'google_sheets')),
  config jsonb not null,
  credentials_enc bytea,
  file_pattern text,
  update_mode text default 'replace' check (update_mode in ('replace', 'append')),
  auto_sync boolean default false,
  last_sync_at timestamptz,
  last_sync_status text check (last_sync_status in ('success', 'failed', 'in_progress')),
  last_sync_error text,
  created_at timestamptz default now()
);

create table connector_sync_logs (
  id uuid primary key default gen_random_uuid(),
  connector_id uuid references data_connectors on delete cascade,
  owner_id uuid references auth.users not null,
  status text not null check (status in ('success', 'failed')),
  trigger_type text not null check (trigger_type in ('manual', 'scheduled', 'test')),
  file_name text,
  file_size_bytes bigint,
  rows_processed int,
  update_mode text,
  error_message text,
  duration_ms int,
  created_at timestamptz default now()
);
