import { createAdminClient } from "@/lib/supabase/admin";

export async function executeAdminSql(sql: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("execute_sql", { sql_text: sql });
  if (error) throw new Error(`SQL execution failed: ${error.message}`);
  return data;
}

export async function executeAdminQuery(sql: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("execute_query", { query_text: sql });
  if (error) throw new Error(`Query failed: ${error.message}`);
  return data;
}
