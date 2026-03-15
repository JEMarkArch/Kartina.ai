-- 007_workspaces.sql
-- Multi-tenant workspace support

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  owner_id uuid references auth.users not null,
  settings jsonb default '{}',
  created_at timestamptz default now()
);

create table workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  invited_by uuid references auth.users,
  joined_at timestamptz default now(),
  unique (workspace_id, user_id)
);

alter table datasets add column workspace_id uuid references workspaces;
alter table dashboards add column workspace_id uuid references workspaces;
alter table conversations add column workspace_id uuid references workspaces;

-- saved_queries.workspace_id already exists from 006 as a plain uuid;
-- add the foreign key constraint now that workspaces table exists
alter table saved_queries
  add constraint saved_queries_workspace_id_fkey
  foreign key (workspace_id) references workspaces;

alter table workspaces enable row level security;
create policy "owner_access" on workspaces for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table workspace_members enable row level security;
create policy "member_access" on workspace_members for select using (
  user_id = auth.uid()
  or exists (
    select 1 from workspace_members wm
    where wm.workspace_id = workspace_members.workspace_id
      and wm.user_id = auth.uid()
  )
);
create policy "owner_manage" on workspace_members for all using (
  exists (
    select 1 from workspaces w
    where w.id = workspace_members.workspace_id
      and w.owner_id = auth.uid()
  )
) with check (
  exists (
    select 1 from workspaces w
    where w.id = workspace_members.workspace_id
      and w.owner_id = auth.uid()
  )
);
