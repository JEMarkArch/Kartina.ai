-- 021: Expand connectors, add lookback/overlap, add schema validation

-- ─── Expand connector_type CHECK ───────────────────────────────────
ALTER TABLE data_connectors
  DROP CONSTRAINT IF EXISTS data_connectors_connector_type_check;

ALTER TABLE data_connectors
  ADD CONSTRAINT data_connectors_connector_type_check
  CHECK (connector_type IN (
    's3', 'gcs', 'azure_blob', 'sftp', 'http', 'google_sheets',
    'databricks', 'snowflake', 'bigquery', 'postgres', 'mysql'
  ));

-- Add sync_schedule and dataset_id to connectors
ALTER TABLE data_connectors
  ADD COLUMN IF NOT EXISTS sync_schedule text,
  ADD COLUMN IF NOT EXISTS dataset_id uuid REFERENCES datasets ON DELETE SET NULL;

-- ─── Lookback / Overlap ────────────────────────────────────────────

-- Dataset-level default overlap mode
ALTER TABLE datasets
  ADD COLUMN IF NOT EXISTS overlap_mode text
    DEFAULT 'latest_file'
    CHECK (overlap_mode IN ('keep_all', 'latest_file'));

-- Per-file override
ALTER TABLE data_sources
  ADD COLUMN IF NOT EXISTS overlap_override text
    CHECK (overlap_override IS NULL OR overlap_override IN ('keep_all', 'latest_file'));

-- ─── Schema Validation / Healing ───────────────────────────────────

ALTER TABLE data_sources
  ADD COLUMN IF NOT EXISTS ingestion_status text
    DEFAULT 'ok'
    CHECK (ingestion_status IN ('ok', 'schema_mismatch', 'healing', 'healed', 'rejected')),
  ADD COLUMN IF NOT EXISTS schema_issues jsonb;

-- Index for quick lookups of problematic files
CREATE INDEX IF NOT EXISTS idx_data_sources_ingestion_status
  ON data_sources (ingestion_status)
  WHERE ingestion_status != 'ok';

-- Index for connector dataset lookups
CREATE INDEX IF NOT EXISTS idx_data_connectors_dataset_id
  ON data_connectors (dataset_id)
  WHERE dataset_id IS NOT NULL;
