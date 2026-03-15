-- 002_rls_policies.sql
-- Enable RLS and create owner_access policies on all core tables

alter table datasets enable row level security;
create policy "owner_access" on datasets for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table data_sources enable row level security;
create policy "owner_access" on data_sources for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table column_links enable row level security;
create policy "owner_access" on column_links for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table conversations enable row level security;
create policy "owner_access" on conversations for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table messages enable row level security;
create policy "owner_access" on messages for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table dashboards enable row level security;
create policy "owner_access" on dashboards for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table widgets enable row level security;
create policy "owner_access" on widgets for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table user_api_keys enable row level security;
create policy "owner_access" on user_api_keys for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table dimension_taxonomies enable row level security;
create policy "owner_access" on dimension_taxonomies for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table taxonomy_violations enable row level security;
create policy "owner_access" on taxonomy_violations for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table data_source_schedules enable row level security;
create policy "owner_access" on data_source_schedules for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table notifications enable row level security;
create policy "owner_access" on notifications for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table data_connectors enable row level security;
create policy "owner_access" on data_connectors for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table connector_sync_logs enable row level security;
create policy "owner_access" on connector_sync_logs for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Public dashboard access: anyone can view dashboards marked as public
create policy "public_view" on dashboards for select using (is_public = true);

-- Public widget access: anyone can view widgets belonging to a public dashboard
create policy "public_view" on widgets for select using (
  exists (
    select 1 from dashboards
    where dashboards.id = widgets.dashboard_id
      and dashboards.is_public = true
  )
);
