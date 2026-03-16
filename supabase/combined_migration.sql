-- ============================================
-- Combined Supabase Migration (fully idempotent)
-- Safe to run on fresh or existing databases
-- No destructive operations — nothing is dropped
-- ============================================

-- ============================================
-- Migration: 001_core_schema.sql
-- ============================================

create table if not exists datasets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  name text not null,
  created_at timestamptz default now()
);

create table if not exists data_sources (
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

create table if not exists column_links (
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
  excluded_columns jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade,
  owner_id uuid references auth.users not null,
  title text,
  model_used text default 'claude-sonnet-4-20250514',
  pinned boolean default false,
  created_at timestamptz default now()
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references conversations on delete cascade,
  owner_id uuid references auth.users not null,
  role text check (role in ('user', 'assistant', 'system', 'tool')),
  content jsonb,
  created_at timestamptz default now()
);

create table if not exists dashboards (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid references datasets on delete cascade,
  owner_id uuid references auth.users not null,
  title text,
  layout jsonb,
  filters jsonb,
  is_public boolean default false,
  share_token text unique,
  scope text default 'dataset' check (scope in ('datalake', 'dataset', 'file')),
  source_id uuid references data_sources,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists widgets (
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

create table if not exists user_api_keys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  provider text not null,
  encrypted_key text not null,
  created_at timestamptz default now()
);

create table if not exists dimension_taxonomies (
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

create table if not exists taxonomy_violations (
  id uuid primary key default gen_random_uuid(),
  taxonomy_id uuid references dimension_taxonomies on delete cascade,
  owner_id uuid references auth.users not null,
  row_index int,
  column_value text,
  violation_type text,
  violation_detail jsonb,
  created_at timestamptz default now()
);

create table if not exists data_source_schedules (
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

create table if not exists notifications (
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

create table if not exists data_connectors (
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

create table if not exists connector_sync_logs (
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

-- ============================================
-- Migration: 002_rls_policies.sql
-- ============================================

alter table datasets enable row level security;
alter table data_sources enable row level security;
alter table column_links enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table dashboards enable row level security;
alter table widgets enable row level security;
alter table user_api_keys enable row level security;
alter table dimension_taxonomies enable row level security;
alter table taxonomy_violations enable row level security;
alter table data_source_schedules enable row level security;
alter table notifications enable row level security;
alter table data_connectors enable row level security;
alter table connector_sync_logs enable row level security;

do $$
begin
  -- owner_access policies
  begin create policy "owner_access" on datasets for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on data_sources for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on column_links for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on conversations for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on messages for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on dashboards for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on widgets for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on user_api_keys for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on dimension_taxonomies for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on taxonomy_violations for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on data_source_schedules for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on notifications for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on data_connectors for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on connector_sync_logs for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;

  -- public access policies
  begin create policy "public_view" on dashboards for select using (is_public = true); exception when duplicate_object then null; end;
  begin
    create policy "public_view" on widgets for select using (
      exists (select 1 from dashboards where dashboards.id = widgets.dashboard_id and dashboards.is_public = true)
    );
  exception when duplicate_object then null; end;
end;
$$;

-- ============================================
-- Migration: 003_functions.sql
-- ============================================

create or replace function apply_rls_to_dynamic_table(table_name text, user_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  policy_name text;
begin
  execute format('alter table %I enable row level security', table_name);
  policy_name := 'user_' || replace(user_id::text, '-', '_') || '_access';
  execute format(
    'create policy %I on %I for all using (owner_id = %L::uuid) with check (owner_id = %L::uuid)',
    policy_name, table_name, user_id, user_id
  );
end;
$$;

-- ============================================
-- Migration: 004_storage.sql
-- ============================================

insert into storage.buckets (id, name, public)
values ('datasets', 'datasets', false)
on conflict (id) do nothing;

do $$
begin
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
exception when duplicate_object then null;
end;
$$;

-- ============================================
-- Migration: 005_calculated_columns.sql
-- ============================================

create table if not exists calculated_columns (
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
do $$ begin create policy "owner_access" on calculated_columns for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end; $$;

-- ============================================
-- Migration: 006_query_cache.sql
-- ============================================

create table if not exists query_cache (
  id uuid primary key default gen_random_uuid(),
  query_hash text not null,
  dataset_id uuid references datasets on delete cascade,
  result jsonb not null,
  row_count int,
  created_at timestamptz default now(),
  expires_at timestamptz not null,
  data_version int not null
);

create index if not exists idx_query_cache_lookup on query_cache (query_hash, dataset_id, data_version);

create table if not exists query_performance_log (
  id uuid primary key default gen_random_uuid(),
  query_hash text,
  dataset_id uuid references datasets,
  duration_ms int,
  row_count int,
  created_at timestamptz default now()
);

create table if not exists saved_queries (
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
do $$ begin create policy "owner_access" on saved_queries for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end; $$;

-- ============================================
-- Migration: 007_workspaces.sql
-- ============================================

create table if not exists workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  owner_id uuid references auth.users not null,
  settings jsonb default '{}',
  created_at timestamptz default now()
);

create table if not exists workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  invited_by uuid references auth.users,
  joined_at timestamptz default now(),
  unique (workspace_id, user_id)
);

alter table datasets add column if not exists workspace_id uuid references workspaces;
alter table dashboards add column if not exists workspace_id uuid references workspaces;
alter table conversations add column if not exists workspace_id uuid references workspaces;

do $$
begin
  if not exists (
    select 1 from information_schema.table_constraints
    where constraint_name = 'saved_queries_workspace_id_fkey'
      and table_name = 'saved_queries'
  ) then
    alter table saved_queries
      add constraint saved_queries_workspace_id_fkey
      foreign key (workspace_id) references workspaces;
  end if;
end;
$$;

alter table workspaces enable row level security;
alter table workspace_members enable row level security;

do $$
begin
  begin create policy "owner_access" on workspaces for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin
    create policy "member_access" on workspace_members for select using (
      user_id = auth.uid()
      or exists (
        select 1 from workspace_members wm
        where wm.workspace_id = workspace_members.workspace_id
          and wm.user_id = auth.uid()
      )
    );
  exception when duplicate_object then null; end;
  begin
    create policy "owner_manage" on workspace_members for all using (
      exists (select 1 from workspaces w where w.id = workspace_members.workspace_id and w.owner_id = auth.uid())
    ) with check (
      exists (select 1 from workspaces w where w.id = workspace_members.workspace_id and w.owner_id = auth.uid())
    );
  exception when duplicate_object then null; end;
end;
$$;

-- ============================================
-- Migration: 008_dashboard_versions.sql
-- ============================================

create table if not exists dashboard_versions (
  id uuid primary key default gen_random_uuid(),
  dashboard_id uuid references dashboards on delete cascade,
  owner_id uuid references auth.users not null,
  version_number int not null,
  snapshot jsonb not null,
  change_summary text,
  created_at timestamptz default now(),
  unique (dashboard_id, version_number)
);

create table if not exists dashboard_templates (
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
alter table dashboard_templates enable row level security;

do $$
begin
  begin create policy "owner_access" on dashboard_versions for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "system_readable" on dashboard_templates for select using (is_system = true); exception when duplicate_object then null; end;
  begin create policy "owner_access" on dashboard_templates for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
end;
$$;

-- ============================================
-- Migration: 009_templates_seed.sql
-- ============================================

do $$
begin
  if not exists (select 1 from dashboard_templates where is_system = true limit 1) then
    insert into dashboard_templates (name, description, category, layout, widget_configs, required_columns, is_system, owner_id)
    values
      (
        'Sales Overview',
        'Track revenue, units sold, and sales trends over time.',
        'sales',
        '{"rows": [{"height": "1fr", "widgets": ["revenue_kpi", "units_kpi"]}, {"height": "2fr", "widgets": ["sales_trend"]}, {"height": "2fr", "widgets": ["top_products", "region_breakdown"]}]}'::jsonb,
        '{"revenue_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "revenue"}, "units_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "units_sold"}, "sales_trend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "revenue"}, "top_products": {"type": "chart", "chartType": "bar", "xAxis": "product", "yAxis": "revenue", "sort": "desc", "limit": 10}, "region_breakdown": {"type": "chart", "chartType": "pie", "dimension": "region", "metric": "revenue"}}'::jsonb,
        '["revenue", "units_sold", "date", "product", "region"]'::jsonb,
        true,
        null
      ),
      (
        'Marketing Funnel',
        'Visualise impressions, clicks, conversions, and cost efficiency.',
        'marketing',
        '{"rows": [{"height": "1fr", "widgets": ["impressions_kpi", "clicks_kpi", "conversions_kpi", "cpa_kpi"]}, {"height": "2fr", "widgets": ["funnel_chart"]}, {"height": "2fr", "widgets": ["channel_performance", "daily_spend"]}]}'::jsonb,
        '{"impressions_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "impressions"}, "clicks_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "clicks"}, "conversions_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "conversions"}, "cpa_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "cost_per_acquisition"}, "funnel_chart": {"type": "chart", "chartType": "funnel", "stages": ["impressions", "clicks", "conversions"]}, "channel_performance": {"type": "chart", "chartType": "bar", "xAxis": "channel", "yAxis": "conversions"}, "daily_spend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "spend"}}'::jsonb,
        '["impressions", "clicks", "conversions", "spend", "channel", "date"]'::jsonb,
        true,
        null
      ),
      (
        'Financial Summary',
        'Monitor income, expenses, profit margins, and cash flow.',
        'finance',
        '{"rows": [{"height": "1fr", "widgets": ["income_kpi", "expenses_kpi", "profit_kpi"]}, {"height": "2fr", "widgets": ["income_vs_expenses"]}, {"height": "2fr", "widgets": ["category_breakdown", "monthly_cashflow"]}]}'::jsonb,
        '{"income_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "income"}, "expenses_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "expenses"}, "profit_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "profit"}, "income_vs_expenses": {"type": "chart", "chartType": "bar", "xAxis": "month", "series": ["income", "expenses"], "grouped": true}, "category_breakdown": {"type": "chart", "chartType": "pie", "dimension": "category", "metric": "expenses"}, "monthly_cashflow": {"type": "chart", "chartType": "line", "xAxis": "month", "yAxis": "cashflow"}}'::jsonb,
        '["income", "expenses", "profit", "month", "category"]'::jsonb,
        true,
        null
      ),
      (
        'Operations Dashboard',
        'Track throughput, cycle times, and operational bottlenecks.',
        'operations',
        '{"rows": [{"height": "1fr", "widgets": ["throughput_kpi", "avg_cycle_kpi", "error_rate_kpi"]}, {"height": "2fr", "widgets": ["throughput_trend"]}, {"height": "2fr", "widgets": ["bottleneck_bar", "status_breakdown"]}]}'::jsonb,
        '{"throughput_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "units_processed"}, "avg_cycle_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "cycle_time"}, "error_rate_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "error_rate"}, "throughput_trend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "units_processed"}, "bottleneck_bar": {"type": "chart", "chartType": "bar", "xAxis": "stage", "yAxis": "avg_cycle_time", "sort": "desc"}, "status_breakdown": {"type": "chart", "chartType": "pie", "dimension": "status", "metric": "count"}}'::jsonb,
        '["units_processed", "cycle_time", "error_rate", "date", "stage", "status"]'::jsonb,
        true,
        null
      ),
      (
        'Customer Analytics',
        'Understand customer segments, retention, and lifetime value.',
        'customers',
        '{"rows": [{"height": "1fr", "widgets": ["total_customers_kpi", "avg_ltv_kpi", "churn_kpi"]}, {"height": "2fr", "widgets": ["retention_cohort"]}, {"height": "2fr", "widgets": ["segment_bar", "acquisition_trend"]}]}'::jsonb,
        '{"total_customers_kpi": {"type": "chart", "chartType": "kpi", "metric": "count", "column": "customer_id"}, "avg_ltv_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "lifetime_value"}, "churn_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "churn_rate"}, "retention_cohort": {"type": "chart", "chartType": "heatmap", "xAxis": "cohort_month", "yAxis": "months_since_signup", "metric": "retention_rate"}, "segment_bar": {"type": "chart", "chartType": "bar", "xAxis": "segment", "yAxis": "customer_count"}, "acquisition_trend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "new_customers"}}'::jsonb,
        '["customer_id", "lifetime_value", "churn_rate", "segment", "date"]'::jsonb,
        true,
        null
      );
  end if;
end;
$$;

-- ============================================
-- Migration: 010_api_keys_webhooks.sql
-- ============================================

create table if not exists api_keys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  workspace_id uuid references workspaces,
  name text not null,
  key_hash text not null,
  key_prefix text not null,
  scopes text[] not null,
  last_used_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists webhooks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  workspace_id uuid references workspaces,
  name text not null,
  url text not null,
  events text[] not null,
  secret text not null,
  is_active boolean default true,
  last_triggered_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid references webhooks on delete cascade,
  event text not null,
  payload jsonb,
  response_code int,
  status text check (status in ('success', 'failed', 'pending')),
  attempts int default 0,
  created_at timestamptz default now()
);

alter table api_keys enable row level security;
alter table webhooks enable row level security;
alter table webhook_deliveries enable row level security;

do $$
begin
  begin create policy "owner_access" on api_keys for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin create policy "owner_access" on webhooks for all using (owner_id = auth.uid()) with check (owner_id = auth.uid()); exception when duplicate_object then null; end;
  begin
    create policy "owner_access" on webhook_deliveries for all using (
      exists (select 1 from webhooks w where w.id = webhook_deliveries.webhook_id and w.owner_id = auth.uid())
    ) with check (
      exists (select 1 from webhooks w where w.id = webhook_deliveries.webhook_id and w.owner_id = auth.uid())
    );
  exception when duplicate_object then null; end;
end;
$$;

-- ============================================
-- Migration: 011_conversation_share.sql
-- ============================================

alter table conversations add column if not exists share_token text;
do $$
begin
  if not exists (
    select 1 from pg_indexes
    where tablename = 'conversations' and indexname = 'conversations_share_token_key'
  ) then
    alter table conversations add constraint conversations_share_token_key unique (share_token);
  end if;
end;
$$;

-- ============================================
-- Migration: 012_rpc_functions.sql
-- ============================================

create or replace function execute_sql(sql_text text)
returns void
language plpgsql
security definer
as $$
begin
  execute sql_text;
end;
$$;

drop function if exists execute_query(text);
create or replace function execute_query(query_text text)
returns jsonb
language plpgsql
security definer
as $$
declare
  result jsonb;
begin
  execute 'select coalesce(jsonb_agg(row_to_json(t)), ''[]''::jsonb) from (' || query_text || ') t'
    into result;
  return result;
end;
$$;

-- ============================================
-- Migration: 013_conversation_pinned.sql
-- ============================================

alter table conversations add column if not exists pinned boolean default false;

-- ============================================
-- Migration: 014_excluded_columns.sql
-- ============================================

alter table column_links add column if not exists excluded_columns jsonb default '[]'::jsonb;

-- ============================================
-- Migration: 015_dashboard_scope.sql
-- ============================================

alter table dashboards add column if not exists scope text default 'dataset' check (scope in ('datalake', 'dataset', 'file'));
alter table dashboards add column if not exists source_id uuid references data_sources;
alter table dashboards alter column dataset_id drop not null;

-- ============================================
-- Migration: 016_widget_types.sql
-- ============================================

do $$
begin
  alter table widgets drop constraint if exists widgets_widget_type_check;
  alter table widgets add constraint widgets_widget_type_check
    check (widget_type in ('chart', 'text', 'filter', 'title', 'image'));
exception when others then null;
end;
$$;

-- ============================================
-- Migration: 017_enforce_clients.sql
-- Multi-client architecture with RBAC
-- Safe to re-run — all operations are idempotent
-- ============================================

-- 1a. Role rename: 'owner' -> 'admin' (idempotent — no-op if already done)
UPDATE workspace_members SET role = 'admin' WHERE role = 'owner';

-- 1b. Update role constraint to allow 4 roles
ALTER TABLE workspace_members DROP CONSTRAINT IF EXISTS workspace_members_role_check;
DO $$
BEGIN
  ALTER TABLE workspace_members
    ADD CONSTRAINT workspace_members_role_check
    CHECK (role IN ('admin', 'editor', 'reviewer', 'viewer'));
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

-- 1c. Add is_published to dashboards
ALTER TABLE dashboards ADD COLUMN IF NOT EXISTS is_published boolean DEFAULT false;

-- 1d. Add workspace_id to notifications
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces;

-- 1e. Auto-create a "Default" workspace for every user who owns data but has no workspace yet
INSERT INTO workspaces (name, slug, owner_id)
SELECT 'Default', 'default-' || u.id::text, u.id
FROM (
  SELECT DISTINCT owner_id AS id FROM datasets
  UNION
  SELECT DISTINCT owner_id AS id FROM dashboards
  UNION
  SELECT DISTINCT owner_id AS id FROM conversations
) u
WHERE NOT EXISTS (
  SELECT 1 FROM workspace_members wm WHERE wm.user_id = u.id
)
ON CONFLICT (slug) DO NOTHING;

-- 1f. Add workspace owner as admin member (covers the workspace we just created + any existing)
INSERT INTO workspace_members (workspace_id, user_id, role, invited_by)
SELECT w.id, w.owner_id, 'admin', w.owner_id
FROM workspaces w
WHERE NOT EXISTS (
  SELECT 1 FROM workspace_members wm
  WHERE wm.workspace_id = w.id AND wm.user_id = w.owner_id
);

-- 1g. Ensure ALL existing workspace_members who are the workspace owner get admin
--     (catches any rows that were 'editor'/'viewer' for the owner — shouldn't happen, but safe)
UPDATE workspace_members wm
SET role = 'admin'
FROM workspaces w
WHERE w.id = wm.workspace_id
  AND w.owner_id = wm.user_id
  AND wm.role != 'admin';

-- 1h. Backfill workspace_id on all existing rows (no-op for rows that already have it)
UPDATE datasets SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = datasets.owner_id LIMIT 1
) WHERE workspace_id IS NULL;

UPDATE dashboards SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = dashboards.owner_id LIMIT 1
) WHERE workspace_id IS NULL;

UPDATE conversations SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = conversations.owner_id LIMIT 1
) WHERE workspace_id IS NULL;

UPDATE saved_queries SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = saved_queries.owner_id LIMIT 1
) WHERE workspace_id IS NULL;

UPDATE api_keys SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = api_keys.owner_id LIMIT 1
) WHERE workspace_id IS NULL;

UPDATE webhooks SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = webhooks.owner_id LIMIT 1
) WHERE workspace_id IS NULL;

UPDATE notifications SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = notifications.owner_id LIMIT 1
) WHERE workspace_id IS NULL;

-- 1i. Add NOT NULL constraints (safe — wrapped in exception handlers)
DO $$ BEGIN ALTER TABLE datasets ALTER COLUMN workspace_id SET NOT NULL; EXCEPTION WHEN others THEN NULL; END; $$;
DO $$ BEGIN ALTER TABLE dashboards ALTER COLUMN workspace_id SET NOT NULL; EXCEPTION WHEN others THEN NULL; END; $$;
DO $$ BEGIN ALTER TABLE conversations ALTER COLUMN workspace_id SET NOT NULL; EXCEPTION WHEN others THEN NULL; END; $$;

-- ============================================
-- 2. RLS policy overhaul: workspace-member-based access
-- Drop old owner_access, create new workspace_member_access
-- All wrapped in exception handlers for idempotency
-- ============================================

-- datasets
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON datasets; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON datasets FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = datasets.workspace_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = datasets.workspace_id AND wm.user_id = auth.uid()
      AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- data_sources (scoped through dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON data_sources; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON data_sources FOR ALL
    USING (EXISTS (
      SELECT 1 FROM datasets d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = data_sources.dataset_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM datasets d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = data_sources.dataset_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- column_links (scoped through dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON column_links; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON column_links FOR ALL
    USING (EXISTS (
      SELECT 1 FROM datasets d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = column_links.dataset_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM datasets d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = column_links.dataset_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- conversations
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON conversations; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON conversations FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = conversations.workspace_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = conversations.workspace_id AND wm.user_id = auth.uid()
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- messages (scoped through conversation)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON messages; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON messages FOR ALL
    USING (EXISTS (
      SELECT 1 FROM conversations c JOIN workspace_members wm ON wm.workspace_id = c.workspace_id
      WHERE c.id = messages.conversation_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM conversations c JOIN workspace_members wm ON wm.workspace_id = c.workspace_id
      WHERE c.id = messages.conversation_id AND wm.user_id = auth.uid()
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- dashboards
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON dashboards; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON dashboards FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = dashboards.workspace_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = dashboards.workspace_id AND wm.user_id = auth.uid()
      AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- widgets (scoped through dashboard)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON widgets; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON widgets FOR ALL
    USING (EXISTS (
      SELECT 1 FROM dashboards d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = widgets.dashboard_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM dashboards d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = widgets.dashboard_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- saved_queries
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON saved_queries; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON saved_queries FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = saved_queries.workspace_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = saved_queries.workspace_id AND wm.user_id = auth.uid()
      AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- notifications (owner OR workspace member)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON notifications; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON notifications FOR ALL
    USING (
      owner_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = notifications.workspace_id AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (owner_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- calculated_columns (scoped through dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON calculated_columns; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON calculated_columns FOR ALL
    USING (EXISTS (
      SELECT 1 FROM datasets d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = calculated_columns.dataset_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM datasets d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = calculated_columns.dataset_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- api_keys (admin/editor only)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON api_keys; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON api_keys FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = api_keys.workspace_id AND wm.user_id = auth.uid()
      AND wm.role IN ('admin', 'editor')
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = api_keys.workspace_id AND wm.user_id = auth.uid()
      AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- webhooks (admin/editor only)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON webhooks; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON webhooks FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = webhooks.workspace_id AND wm.user_id = auth.uid()
      AND wm.role IN ('admin', 'editor')
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = webhooks.workspace_id AND wm.user_id = auth.uid()
      AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- webhook_deliveries (scoped through webhook, admin/editor only)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON webhook_deliveries; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON webhook_deliveries FOR ALL
    USING (EXISTS (
      SELECT 1 FROM webhooks w JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
      WHERE w.id = webhook_deliveries.webhook_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM webhooks w JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
      WHERE w.id = webhook_deliveries.webhook_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- dashboard_versions (scoped through dashboard)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON dashboard_versions; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON dashboard_versions FOR ALL
    USING (EXISTS (
      SELECT 1 FROM dashboards d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = dashboard_versions.dashboard_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM dashboards d JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE d.id = dashboard_versions.dashboard_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- dimension_taxonomies (scoped through data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON dimension_taxonomies; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON dimension_taxonomies FOR ALL
    USING (EXISTS (
      SELECT 1 FROM data_sources ds JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE ds.id = dimension_taxonomies.data_source_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM data_sources ds JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE ds.id = dimension_taxonomies.data_source_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- taxonomy_violations (scoped through taxonomy -> data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON taxonomy_violations; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON taxonomy_violations FOR ALL
    USING (EXISTS (
      SELECT 1 FROM dimension_taxonomies dt
      JOIN data_sources ds ON ds.id = dt.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE dt.id = taxonomy_violations.taxonomy_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM dimension_taxonomies dt
      JOIN data_sources ds ON ds.id = dt.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE dt.id = taxonomy_violations.taxonomy_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- data_source_schedules (scoped through data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON data_source_schedules; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON data_source_schedules FOR ALL
    USING (EXISTS (
      SELECT 1 FROM data_sources ds JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE ds.id = data_source_schedules.data_source_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM data_sources ds JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE ds.id = data_source_schedules.data_source_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- data_connectors (scoped through data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON data_connectors; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON data_connectors FOR ALL
    USING (EXISTS (
      SELECT 1 FROM data_sources ds JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE ds.id = data_connectors.data_source_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM data_sources ds JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE ds.id = data_connectors.data_source_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- connector_sync_logs (scoped through connector -> data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON connector_sync_logs; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON connector_sync_logs FOR ALL
    USING (EXISTS (
      SELECT 1 FROM data_connectors dc
      JOIN data_sources ds ON ds.id = dc.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE dc.id = connector_sync_logs.connector_id AND wm.user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM data_connectors dc
      JOIN data_sources ds ON ds.id = dc.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
      WHERE dc.id = connector_sync_logs.connector_id AND wm.user_id = auth.uid() AND wm.role IN ('admin', 'editor')
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- user_api_keys — personal provider keys, keep owner-based (no change)

-- ============================================
-- 3. Workspace-level policy overhaul
-- ============================================

DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON workspaces; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "member_read" ON workspaces FOR SELECT
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = workspaces.id AND wm.user_id = auth.uid()
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "admin_write" ON workspaces FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = workspaces.id AND wm.user_id = auth.uid() AND wm.role = 'admin'
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = workspaces.id AND wm.user_id = auth.uid() AND wm.role = 'admin'
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN DROP POLICY IF EXISTS "owner_manage" ON workspace_members; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "admin_manage" ON workspace_members FOR ALL
    USING (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = workspace_members.workspace_id
      AND wm.user_id = auth.uid() AND wm.role = 'admin'
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = workspace_members.workspace_id
      AND wm.user_id = auth.uid() AND wm.role = 'admin'
    ));
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;
