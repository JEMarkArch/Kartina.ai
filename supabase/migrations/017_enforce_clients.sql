-- ============================================
-- Migration: 017_enforce_clients.sql
-- Multi-client architecture with RBAC
-- ============================================

-- 1a. Update roles in workspace_members
-- Rename 'owner' -> 'admin', keep 'editor'/'viewer', add 'reviewer'
UPDATE workspace_members SET role = 'admin' WHERE role = 'owner';

ALTER TABLE workspace_members DROP CONSTRAINT IF EXISTS workspace_members_role_check;
DO $$
BEGIN
  ALTER TABLE workspace_members
    ADD CONSTRAINT workspace_members_role_check
    CHECK (role IN ('admin', 'editor', 'reviewer', 'viewer'));
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

-- 1b. Add is_published to dashboards
ALTER TABLE dashboards ADD COLUMN IF NOT EXISTS is_published boolean DEFAULT false;

-- 1c. Add workspace_id to notifications
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces;

-- 1d. Auto-create a "Default" workspace for every user who owns data but has no workspace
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

-- 1e. Add creator as admin member for any workspace missing a membership row
INSERT INTO workspace_members (workspace_id, user_id, role, invited_by)
SELECT w.id, w.owner_id, 'admin', w.owner_id
FROM workspaces w
WHERE NOT EXISTS (
  SELECT 1 FROM workspace_members wm
  WHERE wm.workspace_id = w.id AND wm.user_id = w.owner_id
);

-- 1f. Ensure ALL workspace owners have admin role (safety net)
UPDATE workspace_members wm
SET role = 'admin'
FROM workspaces w
WHERE w.id = wm.workspace_id
  AND w.owner_id = wm.user_id
  AND wm.role != 'admin';

-- 1g. Backfill workspace_id on all existing rows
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

-- 1g. Add NOT NULL constraints (safe after backfill)
DO $$
BEGIN
  ALTER TABLE datasets ALTER COLUMN workspace_id SET NOT NULL;
EXCEPTION WHEN others THEN NULL;
END;
$$;

DO $$
BEGIN
  ALTER TABLE dashboards ALTER COLUMN workspace_id SET NOT NULL;
EXCEPTION WHEN others THEN NULL;
END;
$$;

DO $$
BEGIN
  ALTER TABLE conversations ALTER COLUMN workspace_id SET NOT NULL;
EXCEPTION WHEN others THEN NULL;
END;
$$;

-- 1h. Update RLS policies for workspace-member-based access
-- Drop old owner_access policies and replace with workspace-aware ones

-- datasets
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON datasets; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON datasets FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = datasets.workspace_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = datasets.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- data_sources (inherits via dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON data_sources; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON data_sources FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM datasets d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = data_sources.dataset_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM datasets d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = data_sources.dataset_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- column_links (inherits via dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON column_links; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON column_links FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM datasets d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = column_links.dataset_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM datasets d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = column_links.dataset_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- conversations
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON conversations; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON conversations FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = conversations.workspace_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = conversations.workspace_id
        AND wm.user_id = auth.uid()
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- messages (inherits via conversation)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON messages; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON messages FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM conversations c
        JOIN workspace_members wm ON wm.workspace_id = c.workspace_id
        WHERE c.id = messages.conversation_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM conversations c
        JOIN workspace_members wm ON wm.workspace_id = c.workspace_id
        WHERE c.id = messages.conversation_id
        AND wm.user_id = auth.uid()
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- dashboards
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON dashboards; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON dashboards FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = dashboards.workspace_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = dashboards.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- widgets (inherits via dashboard)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON widgets; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON widgets FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM dashboards d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = widgets.dashboard_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM dashboards d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = widgets.dashboard_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- saved_queries
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON saved_queries; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON saved_queries FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = saved_queries.workspace_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = saved_queries.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- notifications
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON notifications; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON notifications FOR ALL
    USING (
      owner_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = notifications.workspace_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      owner_id = auth.uid()
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- calculated_columns (inherits via dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON calculated_columns; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON calculated_columns FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM datasets d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = calculated_columns.dataset_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM datasets d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = calculated_columns.dataset_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- api_keys
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON api_keys; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON api_keys FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = api_keys.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = api_keys.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- webhooks
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON webhooks; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON webhooks FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = webhooks.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = webhooks.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- webhook_deliveries (inherits via webhook)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON webhook_deliveries; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON webhook_deliveries FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM webhooks w
        JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
        WHERE w.id = webhook_deliveries.webhook_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM webhooks w
        JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
        WHERE w.id = webhook_deliveries.webhook_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- dashboard_versions (inherits via dashboard)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON dashboard_versions; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON dashboard_versions FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM dashboards d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = dashboard_versions.dashboard_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM dashboards d
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE d.id = dashboard_versions.dashboard_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- dimension_taxonomies (inherits via data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON dimension_taxonomies; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON dimension_taxonomies FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM data_sources ds
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE ds.id = dimension_taxonomies.data_source_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM data_sources ds
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE ds.id = dimension_taxonomies.data_source_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- taxonomy_violations (inherits via taxonomy -> data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON taxonomy_violations; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON taxonomy_violations FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM dimension_taxonomies dt
        JOIN data_sources ds ON ds.id = dt.data_source_id
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE dt.id = taxonomy_violations.taxonomy_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM dimension_taxonomies dt
        JOIN data_sources ds ON ds.id = dt.data_source_id
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE dt.id = taxonomy_violations.taxonomy_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- data_source_schedules (inherits via data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON data_source_schedules; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON data_source_schedules FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM data_sources ds
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE ds.id = data_source_schedules.data_source_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM data_sources ds
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE ds.id = data_source_schedules.data_source_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- data_connectors (inherits via data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON data_connectors; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON data_connectors FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM data_sources ds
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE ds.id = data_connectors.data_source_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM data_sources ds
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE ds.id = data_connectors.data_source_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- connector_sync_logs (inherits via connector -> data_source -> dataset)
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON connector_sync_logs; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "workspace_member_access" ON connector_sync_logs FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM data_connectors dc
        JOIN data_sources ds ON ds.id = dc.data_source_id
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE dc.id = connector_sync_logs.connector_id
        AND wm.user_id = auth.uid()
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM data_connectors dc
        JOIN data_sources ds ON ds.id = dc.data_source_id
        JOIN datasets d ON d.id = ds.dataset_id
        JOIN workspace_members wm ON wm.workspace_id = d.workspace_id
        WHERE dc.id = connector_sync_logs.connector_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('admin', 'editor')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- user_api_keys (personal, keep owner-based)
-- No change needed - these are user-level API keys for external providers

-- Update workspace-level policies
DO $$ BEGIN DROP POLICY IF EXISTS "owner_access" ON workspaces; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "member_read" ON workspaces FOR SELECT
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = workspaces.id
        AND wm.user_id = auth.uid()
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "admin_write" ON workspaces FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = workspaces.id
        AND wm.user_id = auth.uid()
        AND wm.role = 'admin'
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = workspaces.id
        AND wm.user_id = auth.uid()
        AND wm.role = 'admin'
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- Update workspace_members policies
DO $$ BEGIN DROP POLICY IF EXISTS "owner_manage" ON workspace_members; EXCEPTION WHEN undefined_object THEN NULL; END; $$;
DO $$ BEGIN
  CREATE POLICY "admin_manage" ON workspace_members FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = workspace_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role = 'admin'
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM workspace_members wm
        WHERE wm.workspace_id = workspace_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role = 'admin'
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;
