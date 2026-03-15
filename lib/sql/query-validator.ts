import { parse } from "pgsql-ast-parser";

const FORBIDDEN_KEYWORDS = /\b(DROP|DELETE|UPDATE|INSERT|ALTER|CREATE|TRUNCATE|GRANT|REVOKE)\b/i;

export function validateQuery(sql: string): { valid: boolean; error?: string } {
  if (FORBIDDEN_KEYWORDS.test(sql)) {
    const match = sql.match(FORBIDDEN_KEYWORDS);
    return { valid: false, error: `Forbidden operation: ${match?.[0]?.toUpperCase()}` };
  }

  try {
    const statements = parse(sql, { locationTracking: true });

    if (statements.length === 0) {
      return { valid: false, error: "Empty query" };
    }

    if (statements.length > 1) {
      return { valid: false, error: "Only single SELECT statements are allowed" };
    }

    const stmt = statements[0];
    if (stmt.type !== "select") {
      return { valid: false, error: "Only SELECT statements are allowed" };
    }

    return { valid: true };
  } catch (e) {
    return {
      valid: false,
      error: `SQL parse error: ${e instanceof Error ? e.message : "Invalid SQL"}`,
    };
  }
}
