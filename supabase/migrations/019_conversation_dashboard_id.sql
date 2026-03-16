-- Add dashboard_id column to conversations for dashboard-scoped chat
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS dashboard_id uuid REFERENCES dashboards(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_dashboard_id
  ON conversations(dashboard_id)
  WHERE dashboard_id IS NOT NULL;
