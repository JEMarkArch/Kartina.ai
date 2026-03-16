interface Filter {
  column: string;
  operator: string;
  value: string | number | boolean | (string | number | boolean)[];
}

const OPERATOR_MAP: Record<string, string> = {
  eq: "=",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  like: "LIKE",
  ilike: "ILIKE",
  in: "IN",
  "not in": "NOT IN",
};

function buildFilterExpr(filter: Filter): Record<string, unknown> {
  const op = OPERATOR_MAP[filter.operator];
  if (!op) {
    throw new Error(`Unsupported filter operator: ${filter.operator}`);
  }
  if (!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(filter.column)) {
    throw new Error(`Invalid filter column name: ${filter.column}`);
  }
  const col = { type: "ref", name: filter.column };

  if (op === "IN" || op === "NOT IN") {
    const values = Array.isArray(filter.value) ? filter.value : [filter.value];
    return {
      type: op === "IN" ? "binary" : "unary",
      op: op === "IN" ? "IN" : "NOT IN",
      left: col,
      right: {
        type: "list",
        expressions: values.map((v: string | number | boolean) => ({
          type: "string",
          value: String(v),
        })),
      },
    };
  }

  const valueNode =
    typeof filter.value === "number"
      ? { type: "integer", value: filter.value }
      : { type: "string", value: String(filter.value) };

  return {
    type: "binary",
    op,
    left: col,
    right: valueNode,
  };
}

// Lazy-load pgsql-ast-parser (1.7MB) only when filters are actually used
let parserModule: { parse: typeof import("pgsql-ast-parser").parse; toSql: typeof import("pgsql-ast-parser").toSql } | null = null;

async function getParser() {
  if (parserModule) return parserModule;
  const mod = await import("pgsql-ast-parser");
  parserModule = { parse: mod.parse, toSql: mod.toSql };
  return parserModule;
}

export async function injectFilters(sql: string, filters: Filter[]): Promise<string> {
  if (!filters.length) return sql;

  const { parse, toSql } = await getParser();

  const statements = parse(sql);
  if (statements.length === 0) return sql;

  const stmt = statements[0];
  if (stmt.type !== "select") return sql;

  const filterExprs = filters.map(buildFilterExpr);

  let combined: Record<string, unknown> = filterExprs[0];
  for (let i = 1; i < filterExprs.length; i++) {
    combined = {
      type: "binary",
      op: "AND",
      left: combined,
      right: filterExprs[i],
    };
  }

  if (stmt.where) {
    stmt.where = {
      type: "binary",
      op: "AND",
      left: stmt.where,
      right: combined,
    } as unknown as typeof stmt.where;
  } else {
    stmt.where = combined as unknown as typeof stmt.where;
  }

  return toSql.statement(stmt);
}
