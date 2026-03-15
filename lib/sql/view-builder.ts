interface DataSource {
  id: string;
  file_name: string;
  table_name: string;
  schema_meta: Array<{ name: string; original_name?: string; type: string }>;
}

interface ConfirmedLink {
  source_a_id: string;
  source_a_column: string;
  source_b_id: string;
  source_b_column: string;
  join_type: string;
}

const JOIN_TYPE_MAP: Record<string, string> = {
  inner: "INNER JOIN",
  left: "LEFT JOIN",
  right: "RIGHT JOIN",
  full_outer: "FULL OUTER JOIN",
};

function alias(index: number): string {
  return `s${index}`;
}

export function buildViewSql(
  datasetId: string,
  dataSources: DataSource[],
  confirmedLinks: ConfirmedLink[]
): string {
  const viewName = `dv_${datasetId.replace(/-/g, "").slice(0, 12)}`;

  if (dataSources.length === 0) {
    throw new Error("No data sources to build view from");
  }

  const sourceIndex = new Map<string, number>();
  dataSources.forEach((ds, i) => sourceIndex.set(ds.id, i));

  const joinedSourceIds = new Set<string>();
  const baseSource = dataSources[0];
  joinedSourceIds.add(baseSource.id);

  for (const link of confirmedLinks) {
    joinedSourceIds.add(link.source_a_id);
    joinedSourceIds.add(link.source_b_id);
  }

  const linkTargetColumns = new Set<string>();
  for (const link of confirmedLinks) {
    const idxB = sourceIndex.get(link.source_b_id);
    if (idxB !== undefined) {
      linkTargetColumns.add(`${link.source_b_id}:${link.source_b_column}`);
    }
  }

  const seenColumns = new Map<string, string>();
  const selectParts: string[] = [];

  for (const ds of dataSources) {
    const idx = sourceIndex.get(ds.id)!;
    const a = alias(idx);
    const columns = ds.schema_meta ?? [];

    for (const col of columns) {
      const colKey = `${ds.id}:${col.name}`;
      if (linkTargetColumns.has(colKey)) continue;

      const displayName = col.original_name ?? col.name;

      if (seenColumns.has(displayName)) {
        const prefixed = `${ds.file_name.replace(/[^a-zA-Z0-9]/g, "_")}__${displayName}`;
        selectParts.push(`${a}."${col.name}" AS "${prefixed}"`);
        seenColumns.set(prefixed, colKey);
      } else {
        selectParts.push(`${a}."${col.name}" AS "${displayName}"`);
        seenColumns.set(displayName, colKey);
      }
    }
  }

  const baseIdx = sourceIndex.get(baseSource.id)!;
  let sql = `CREATE OR REPLACE VIEW "${viewName}" AS\nSELECT\n  ${selectParts.join(",\n  ")}\nFROM "${baseSource.table_name}" ${alias(baseIdx)}`;

  for (const link of confirmedLinks) {
    const idxA = sourceIndex.get(link.source_a_id);
    const idxB = sourceIndex.get(link.source_b_id);
    if (idxA === undefined || idxB === undefined) continue;

    const targetDs = dataSources[idxB];
    const joinKeyword = JOIN_TYPE_MAP[link.join_type] ?? "LEFT JOIN";

    sql += `\n${joinKeyword} "${targetDs.table_name}" ${alias(idxB)} ON ${alias(idxA)}."${link.source_a_column}" = ${alias(idxB)}."${link.source_b_column}"`;
  }

  sql += ";";
  return sql;
}
