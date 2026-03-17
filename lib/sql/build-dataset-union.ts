/**
 * Builds a SQL subquery that UNION ALLs multiple source tables within a dataset,
 * applying overlap/lookback rules to deduplicate rows when configured.
 *
 * "latest_file" mode: when multiple files have rows with the same dimension key,
 * only the row from the most recently uploaded file is kept.
 */

export type OverlapMode = "keep_all" | "latest_file";

export interface SourceInfo {
  tableName: string;
  createdAt: string;
}

export interface BuildUnionOptions {
  sources: SourceInfo[];
  columns: string[];
  dimColumns: string[];
  overlapMode: OverlapMode;
  includeCtid?: boolean;
  includeSourceTable?: boolean;
}

export function buildDatasetUnionSql(opts: BuildUnionOptions): string {
  const {
    sources,
    columns,
    dimColumns,
    overlapMode,
    includeCtid = false,
    includeSourceTable = false,
  } = opts;

  if (sources.length === 0) return "SELECT 1 WHERE false";

  const colList = columns.map((c) => `"${c}"`).join(", ");

  const sorted = [...sources].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const extras: string[] = [];
  if (includeCtid) extras.push("ctid::text as _row_ctid");
  if (includeSourceTable) extras.push("_source_table");
  const extraSelect = extras.length > 0 ? `, ${extras.join(", ")}` : "";

  if (overlapMode === "keep_all" || dimColumns.length === 0) {
    if (sources.length === 1) {
      const src = sources[0];
      const ctidPart = includeCtid ? ", ctid::text as _row_ctid" : "";
      const srcTablePart = includeSourceTable
        ? `, '${src.tableName}' as _source_table`
        : "";
      return `SELECT ${colList}${ctidPart}${srcTablePart} FROM "${src.tableName}"`;
    }

    const parts = sorted.map((src) => {
      const ctidPart = includeCtid ? ", ctid::text as _row_ctid" : "";
      const srcTablePart = includeSourceTable
        ? `, '${src.tableName}' as _source_table`
        : "";
      return `SELECT ${colList}${ctidPart}${srcTablePart} FROM "${src.tableName}"`;
    });
    return parts.join(" UNION ALL ");
  }

  // "latest_file" mode: rank rows by file recency, keep only the latest
  const fileRankParts = sorted.map((src, idx) => {
    const rank = idx + 1; // higher = newer
    const ctidPart = includeCtid ? ", ctid::text as _row_ctid" : "";
    const srcTablePart = includeSourceTable
      ? `, '${src.tableName}' as _source_table`
      : "";
    return `SELECT ${colList}, ${rank} as _file_rank${ctidPart}${srcTablePart} FROM "${src.tableName}"`;
  });

  const unionAll = fileRankParts.join(" UNION ALL ");
  const partitionBy = dimColumns.map((c) => `"${c}"`).join(", ");

  return `SELECT ${colList}${extraSelect} FROM (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY ${partitionBy} ORDER BY _file_rank DESC) as _rn
  FROM (${unionAll}) _ranked
) _deduped WHERE _rn = 1`;
}
