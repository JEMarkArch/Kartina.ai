-- 006_query_cache.sql
-- Query caching, performance logging, and saved queries

create table query_cache (
  id uuid primary key default gen_random_uuid(),
  query_hash text not null,
  dataset_id uuid references datasets on delete cascade,
  result jsonb not null,
  row_count int,
  created_at timestamptz default now(),
  expires_at timestamptz not null,
  data_version int not null
);

create index idx_query_cache_lookup on query_cache (query_hash, dataset_id, data_version);

create table query_performance_log (
  id uuid primary key default gen_random_uuid(),
  query_hash text,
  dataset_id uuid references datasets,
  duration_ms int,
  row_count int,
  created_at timestamptz default now()
);

create table saved_queries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  dataset_id uuid references datasets on delete cascade,
  workspace_id uuid,
  name text not null,
  description text,
  query text not null,
  tags text[],
  source_message_id uuid,
  usage_count int default 0,
  last_used_at timestamptz,
  created_at timestamptz default now()
);

alter table saved_queries enable row level security;
create policy "owner_access" on saved_queries for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
