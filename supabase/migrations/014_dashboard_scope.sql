-- Add scope and source_id to dashboards for file/dataset/datalake level dashboards
alter table dashboards add column if not exists scope text default 'dataset' check (scope in ('datalake', 'dataset', 'file'));
alter table dashboards add column if not exists source_id uuid references data_sources;
-- Make dataset_id nullable (datalake dashboards have no specific dataset)
alter table dashboards alter column dataset_id drop not null;
