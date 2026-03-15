-- 003_functions.sql
-- Dynamic RLS function for user-uploaded data tables

create or replace function apply_rls_to_dynamic_table(table_name text, user_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  policy_name text;
begin
  execute format('alter table %I enable row level security', table_name);

  policy_name := 'user_' || replace(user_id::text, '-', '_') || '_access';

  execute format(
    'create policy %I on %I for all using (owner_id = %L::uuid) with check (owner_id = %L::uuid)',
    policy_name, table_name, user_id, user_id
  );
end;
$$;
