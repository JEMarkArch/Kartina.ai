-- execute_sql: runs arbitrary SQL (DDL/DML) via service role
create or replace function execute_sql(sql_text text)
returns void
language plpgsql
security definer
as $$
begin
  execute sql_text;
end;
$$;

-- execute_query: runs a SELECT and returns JSON rows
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
