-- 010_api_keys_webhooks.sql
-- Platform API keys, webhooks, and delivery log

create table api_keys (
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

create table webhooks (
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

create table webhook_deliveries (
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
create policy "owner_access" on api_keys for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table webhooks enable row level security;
create policy "owner_access" on webhooks for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table webhook_deliveries enable row level security;
create policy "owner_access" on webhook_deliveries for all using (
  exists (
    select 1 from webhooks w
    where w.id = webhook_deliveries.webhook_id
      and w.owner_id = auth.uid()
  )
) with check (
  exists (
    select 1 from webhooks w
    where w.id = webhook_deliveries.webhook_id
      and w.owner_id = auth.uid()
  )
);
