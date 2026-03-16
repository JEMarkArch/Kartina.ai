-- ============================================
-- Migration: 018_fix_rls_recursion.sql
-- Fix infinite recursion in RLS policies by using SECURITY DEFINER functions
-- ============================================

-- 1. Create helper functions that bypass RLS to check workspace membership
--    SECURITY DEFINER = runs as the function owner (superuser), skipping RLS on workspace_members

CREATE OR REPLACE FUNCTION public.get_workspace_role(ws_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM workspace_members
  WHERE workspace_id = ws_id AND user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_member(ws_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members
    WHERE workspace_id = ws_id AND user_id = auth.uid()
  );
$$;

-- 2. Drop ALL existing workspace_member_access policies and recreate with helper functions

-- ===== workspace_members =====
DROP POLICY IF EXISTS "admin_manage" ON workspace_members;
DROP POLICY IF EXISTS "member_read" ON workspace_members;
DROP POLICY IF EXISTS "self_read" ON workspace_members;

CREATE POLICY "member_select" ON workspace_members FOR SELECT
  USING (is_workspace_member(workspace_id));

CREATE POLICY "admin_insert" ON workspace_members FOR INSERT
  WITH CHECK (get_workspace_role(workspace_id) = 'admin');

CREATE POLICY "admin_update" ON workspace_members FOR UPDATE
  USING (get_workspace_role(workspace_id) = 'admin')
  WITH CHECK (get_workspace_role(workspace_id) = 'admin');

CREATE POLICY "admin_delete" ON workspace_members FOR DELETE
  USING (get_workspace_role(workspace_id) = 'admin');

-- ===== workspaces =====
DROP POLICY IF EXISTS "member_read" ON workspaces;
DROP POLICY IF EXISTS "admin_write" ON workspaces;

CREATE POLICY "member_read" ON workspaces FOR SELECT
  USING (is_workspace_member(id));

CREATE POLICY "admin_write" ON workspaces FOR UPDATE
  USING (get_workspace_role(id) = 'admin')
  WITH CHECK (get_workspace_role(id) = 'admin');

CREATE POLICY "admin_delete" ON workspaces FOR DELETE
  USING (get_workspace_role(id) = 'admin');

CREATE POLICY "authenticated_insert" ON workspaces FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

-- ===== datasets =====
DROP POLICY IF EXISTS "workspace_member_access" ON datasets;

CREATE POLICY "workspace_member_read" ON datasets FOR SELECT
  USING (is_workspace_member(workspace_id));

CREATE POLICY "workspace_member_write" ON datasets FOR INSERT
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_update" ON datasets FOR UPDATE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'))
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_delete" ON datasets FOR DELETE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'));

-- ===== data_sources (inherits via dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON data_sources;

CREATE POLICY "workspace_member_read" ON data_sources FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = data_sources.dataset_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON data_sources FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = data_sources.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON data_sources FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = data_sources.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = data_sources.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON data_sources FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = data_sources.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== column_links (inherits via dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON column_links;

CREATE POLICY "workspace_member_read" ON column_links FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = column_links.dataset_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON column_links FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = column_links.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON column_links FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = column_links.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = column_links.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON column_links FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = column_links.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== conversations =====
DROP POLICY IF EXISTS "workspace_member_access" ON conversations;

CREATE POLICY "workspace_member_read" ON conversations FOR SELECT
  USING (is_workspace_member(workspace_id));

CREATE POLICY "workspace_member_write" ON conversations FOR INSERT
  WITH CHECK (is_workspace_member(workspace_id));

CREATE POLICY "workspace_member_update" ON conversations FOR UPDATE
  USING (is_workspace_member(workspace_id))
  WITH CHECK (is_workspace_member(workspace_id));

CREATE POLICY "workspace_member_delete" ON conversations FOR DELETE
  USING (is_workspace_member(workspace_id));

-- ===== messages (inherits via conversation) =====
DROP POLICY IF EXISTS "workspace_member_access" ON messages;

CREATE POLICY "workspace_member_read" ON messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
      AND is_workspace_member(c.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON messages FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
      AND is_workspace_member(c.workspace_id)
    )
  );

CREATE POLICY "workspace_member_update" ON messages FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
      AND is_workspace_member(c.workspace_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
      AND is_workspace_member(c.workspace_id)
    )
  );

CREATE POLICY "workspace_member_delete" ON messages FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
      AND is_workspace_member(c.workspace_id)
    )
  );

-- ===== dashboards =====
DROP POLICY IF EXISTS "workspace_member_access" ON dashboards;
DROP POLICY IF EXISTS "public_read" ON dashboards;

CREATE POLICY "workspace_member_read" ON dashboards FOR SELECT
  USING (
    is_workspace_member(workspace_id)
    OR (is_public = true)
  );

CREATE POLICY "workspace_member_write" ON dashboards FOR INSERT
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_update" ON dashboards FOR UPDATE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'))
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_delete" ON dashboards FOR DELETE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'));

-- ===== widgets (inherits via dashboard) =====
DROP POLICY IF EXISTS "workspace_member_access" ON widgets;

CREATE POLICY "workspace_member_read" ON widgets FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = widgets.dashboard_id
      AND (is_workspace_member(d.workspace_id) OR d.is_public = true)
    )
  );

CREATE POLICY "workspace_member_write" ON widgets FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = widgets.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON widgets FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = widgets.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = widgets.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON widgets FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = widgets.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== saved_queries =====
DROP POLICY IF EXISTS "workspace_member_access" ON saved_queries;

CREATE POLICY "workspace_member_read" ON saved_queries FOR SELECT
  USING (is_workspace_member(workspace_id));

CREATE POLICY "workspace_member_write" ON saved_queries FOR INSERT
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_update" ON saved_queries FOR UPDATE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'))
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_delete" ON saved_queries FOR DELETE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'));

-- ===== notifications =====
DROP POLICY IF EXISTS "workspace_member_access" ON notifications;

CREATE POLICY "workspace_member_read" ON notifications FOR SELECT
  USING (
    owner_id = auth.uid()
    OR is_workspace_member(workspace_id)
  );

CREATE POLICY "notification_insert" ON notifications FOR INSERT
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "notification_update" ON notifications FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "notification_delete" ON notifications FOR DELETE
  USING (owner_id = auth.uid());

-- ===== calculated_columns (inherits via dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON calculated_columns;

CREATE POLICY "workspace_member_read" ON calculated_columns FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = calculated_columns.dataset_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON calculated_columns FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = calculated_columns.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON calculated_columns FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = calculated_columns.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = calculated_columns.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON calculated_columns FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM datasets d
      WHERE d.id = calculated_columns.dataset_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== api_keys =====
DROP POLICY IF EXISTS "workspace_member_access" ON api_keys;

CREATE POLICY "workspace_member_read" ON api_keys FOR SELECT
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_write" ON api_keys FOR INSERT
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_update" ON api_keys FOR UPDATE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'))
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_delete" ON api_keys FOR DELETE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'));

-- ===== webhooks =====
DROP POLICY IF EXISTS "workspace_member_access" ON webhooks;

CREATE POLICY "workspace_member_read" ON webhooks FOR SELECT
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_write" ON webhooks FOR INSERT
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_update" ON webhooks FOR UPDATE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'))
  WITH CHECK (get_workspace_role(workspace_id) IN ('admin', 'editor'));

CREATE POLICY "workspace_member_delete" ON webhooks FOR DELETE
  USING (get_workspace_role(workspace_id) IN ('admin', 'editor'));

-- ===== webhook_deliveries (inherits via webhook) =====
DROP POLICY IF EXISTS "workspace_member_access" ON webhook_deliveries;

CREATE POLICY "workspace_member_read" ON webhook_deliveries FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM webhooks w
      WHERE w.id = webhook_deliveries.webhook_id
      AND get_workspace_role(w.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_write" ON webhook_deliveries FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM webhooks w
      WHERE w.id = webhook_deliveries.webhook_id
      AND get_workspace_role(w.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON webhook_deliveries FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM webhooks w
      WHERE w.id = webhook_deliveries.webhook_id
      AND get_workspace_role(w.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM webhooks w
      WHERE w.id = webhook_deliveries.webhook_id
      AND get_workspace_role(w.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON webhook_deliveries FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM webhooks w
      WHERE w.id = webhook_deliveries.webhook_id
      AND get_workspace_role(w.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== dashboard_versions (inherits via dashboard) =====
DROP POLICY IF EXISTS "workspace_member_access" ON dashboard_versions;

CREATE POLICY "workspace_member_read" ON dashboard_versions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = dashboard_versions.dashboard_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON dashboard_versions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = dashboard_versions.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON dashboard_versions FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = dashboard_versions.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = dashboard_versions.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON dashboard_versions FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM dashboards d
      WHERE d.id = dashboard_versions.dashboard_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== dimension_taxonomies (inherits via data_source -> dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON dimension_taxonomies;

CREATE POLICY "workspace_member_read" ON dimension_taxonomies FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = dimension_taxonomies.data_source_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON dimension_taxonomies FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = dimension_taxonomies.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON dimension_taxonomies FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = dimension_taxonomies.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = dimension_taxonomies.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON dimension_taxonomies FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = dimension_taxonomies.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== taxonomy_violations (inherits via taxonomy -> data_source -> dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON taxonomy_violations;

CREATE POLICY "workspace_member_read" ON taxonomy_violations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM dimension_taxonomies dt
      JOIN data_sources ds ON ds.id = dt.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dt.id = taxonomy_violations.taxonomy_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON taxonomy_violations FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dimension_taxonomies dt
      JOIN data_sources ds ON ds.id = dt.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dt.id = taxonomy_violations.taxonomy_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON taxonomy_violations FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM dimension_taxonomies dt
      JOIN data_sources ds ON ds.id = dt.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dt.id = taxonomy_violations.taxonomy_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dimension_taxonomies dt
      JOIN data_sources ds ON ds.id = dt.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dt.id = taxonomy_violations.taxonomy_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON taxonomy_violations FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM dimension_taxonomies dt
      JOIN data_sources ds ON ds.id = dt.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dt.id = taxonomy_violations.taxonomy_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== data_source_schedules (inherits via data_source -> dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON data_source_schedules;

CREATE POLICY "workspace_member_read" ON data_source_schedules FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_source_schedules.data_source_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON data_source_schedules FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_source_schedules.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON data_source_schedules FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_source_schedules.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_source_schedules.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON data_source_schedules FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_source_schedules.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== data_connectors (inherits via data_source -> dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON data_connectors;

CREATE POLICY "workspace_member_read" ON data_connectors FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_connectors.data_source_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON data_connectors FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_connectors.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON data_connectors FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_connectors.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_connectors.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON data_connectors FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM data_sources ds
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE ds.id = data_connectors.data_source_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

-- ===== connector_sync_logs (inherits via connector -> data_source -> dataset) =====
DROP POLICY IF EXISTS "workspace_member_access" ON connector_sync_logs;

CREATE POLICY "workspace_member_read" ON connector_sync_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM data_connectors dc
      JOIN data_sources ds ON ds.id = dc.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dc.id = connector_sync_logs.connector_id
      AND is_workspace_member(d.workspace_id)
    )
  );

CREATE POLICY "workspace_member_write" ON connector_sync_logs FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_connectors dc
      JOIN data_sources ds ON ds.id = dc.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dc.id = connector_sync_logs.connector_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_update" ON connector_sync_logs FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM data_connectors dc
      JOIN data_sources ds ON ds.id = dc.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dc.id = connector_sync_logs.connector_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM data_connectors dc
      JOIN data_sources ds ON ds.id = dc.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dc.id = connector_sync_logs.connector_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );

CREATE POLICY "workspace_member_delete" ON connector_sync_logs FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM data_connectors dc
      JOIN data_sources ds ON ds.id = dc.data_source_id
      JOIN datasets d ON d.id = ds.dataset_id
      WHERE dc.id = connector_sync_logs.connector_id
      AND get_workspace_role(d.workspace_id) IN ('admin', 'editor')
    )
  );
