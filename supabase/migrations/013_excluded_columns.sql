-- Add excluded_columns to column_links
-- Stores array of {source_id, column} objects excluded from the join output
alter table column_links add column if not exists excluded_columns jsonb default '[]'::jsonb;
