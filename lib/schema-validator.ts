/**
 * Schema validation for incoming files against a dataset's established schema.
 * Classifies mismatches and determines if AI healing is possible.
 */

const NUMERIC_TYPES = new Set([
  "integer", "int", "int4", "int8", "bigint", "smallint",
  "numeric", "decimal", "real", "float", "float4", "float8",
  "double precision", "double", "number", "money",
  "serial", "bigserial",
]);

export interface SchemaMismatch {
  type: "extra_column" | "missing_column" | "type_mismatch" | "renamed_column";
  columnName: string;
  expected?: string;
  actual?: string;
  severity: "warning" | "error";
  autoFixable: boolean;
  suggestedFix?: string;
}

export interface SchemaValidationResult {
  status: "ok" | "healable" | "unhealable";
  issues: SchemaMismatch[];
  summary: string;
}

export interface ColumnDef {
  name: string;
  type: string;
  original_name?: string;
}

function normalizeType(t: string): string {
  return t.toLowerCase().trim().replace(/\s+/g, " ");
}

function isNumericType(t: string): boolean {
  const norm = normalizeType(t);
  return NUMERIC_TYPES.has(norm) || [...NUMERIC_TYPES].some((p) => norm.startsWith(p));
}

function similarity(a: string, b: string): number {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (la === lb) return 1;

  const maxLen = Math.max(la.length, lb.length);
  if (maxLen === 0) return 1;

  let matches = 0;
  const minLen = Math.min(la.length, lb.length);
  for (let i = 0; i < minLen; i++) {
    if (la[i] === lb[i]) matches++;
  }

  const prefixScore = matches / maxLen;

  const setA = new Set(la.split(/[_\-\s]+/));
  const setB = new Set(lb.split(/[_\-\s]+/));
  const intersection = [...setA].filter((w) => setB.has(w)).length;
  const union = new Set([...setA, ...setB]).size;
  const tokenScore = union > 0 ? intersection / union : 0;

  return Math.max(prefixScore, tokenScore);
}

export function validateIncomingSchema(
  expectedCols: ColumnDef[],
  incomingCols: ColumnDef[]
): SchemaValidationResult {
  const issues: SchemaMismatch[] = [];

  const expectedMap = new Map<string, ColumnDef>();
  for (const col of expectedCols) {
    expectedMap.set(col.name.toLowerCase(), col);
  }

  const incomingMap = new Map<string, ColumnDef>();
  for (const col of incomingCols) {
    incomingMap.set(col.name.toLowerCase(), col);
  }

  const matchedExpected = new Set<string>();
  const matchedIncoming = new Set<string>();

  // Direct name matches
  for (const [key, expected] of expectedMap) {
    const incoming = incomingMap.get(key);
    if (incoming) {
      matchedExpected.add(key);
      matchedIncoming.add(key);

      const expNorm = normalizeType(expected.type);
      const incNorm = normalizeType(incoming.type);
      if (expNorm !== incNorm) {
        const expIsNumeric = isNumericType(expected.type);
        const incIsNumeric = isNumericType(incoming.type);
        if (expIsNumeric && incIsNumeric) continue; // numeric subtype variations are fine

        issues.push({
          type: "type_mismatch",
          columnName: expected.name,
          expected: expected.type,
          actual: incoming.type,
          severity: "warning",
          autoFixable: true,
          suggestedFix: `Cast "${incoming.name}" from ${incoming.type} to ${expected.type}`,
        });
      }
    }
  }

  // Fuzzy match unmatched columns to detect renames
  const unmatchedExpected = [...expectedMap.entries()].filter(
    ([k]) => !matchedExpected.has(k)
  );
  const unmatchedIncoming = [...incomingMap.entries()].filter(
    ([k]) => !matchedIncoming.has(k)
  );

  const RENAME_THRESHOLD = 0.6;
  const renameMatches: { expected: string; incoming: string; score: number }[] = [];

  for (const [, expCol] of unmatchedExpected) {
    let bestScore = 0;
    let bestMatch: ColumnDef | null = null;

    for (const [incKey, incCol] of unmatchedIncoming) {
      if (matchedIncoming.has(incKey)) continue;
      const score = similarity(expCol.name, incCol.name);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = incCol;
      }
    }

    if (bestMatch && bestScore >= RENAME_THRESHOLD) {
      renameMatches.push({
        expected: expCol.name,
        incoming: bestMatch.name,
        score: bestScore,
      });
      matchedExpected.add(expCol.name.toLowerCase());
      matchedIncoming.add(bestMatch.name.toLowerCase());

      issues.push({
        type: "renamed_column",
        columnName: expCol.name,
        expected: expCol.name,
        actual: bestMatch.name,
        severity: "warning",
        autoFixable: true,
        suggestedFix: `Rename "${bestMatch.name}" to "${expCol.name}"`,
      });
    }
  }

  // Remaining unmatched expected = missing columns
  for (const [key, col] of expectedMap) {
    if (matchedExpected.has(key)) continue;
    if (col.name === "id" || col.name === "owner_id") continue;

    const numeric = isNumericType(col.type);
    issues.push({
      type: "missing_column",
      columnName: col.name,
      expected: col.type,
      severity: numeric ? "warning" : "error",
      autoFixable: numeric,
      suggestedFix: numeric
        ? `Fill missing "${col.name}" with 0`
        : undefined,
    });
  }

  // Remaining unmatched incoming = extra columns
  for (const [key, col] of incomingMap) {
    if (matchedIncoming.has(key)) continue;
    if (col.name === "id" || col.name === "owner_id") continue;

    issues.push({
      type: "extra_column",
      columnName: col.name,
      actual: col.type,
      severity: "warning",
      autoFixable: true,
      suggestedFix: `Drop extra column "${col.name}"`,
    });
  }

  if (issues.length === 0) {
    return { status: "ok", issues, summary: "Schema matches perfectly." };
  }

  const hasErrors = issues.some((i) => i.severity === "error" && !i.autoFixable);
  const missingDimCount = issues.filter(
    (i) => i.type === "missing_column" && i.severity === "error"
  ).length;
  const totalExpected = expectedCols.filter(
    (c) => c.name !== "id" && c.name !== "owner_id"
  ).length;
  const tooMuchMissing = totalExpected > 0 && missingDimCount / totalExpected > 0.5;

  if (hasErrors || tooMuchMissing) {
    const reason = tooMuchMissing
      ? `${missingDimCount} of ${totalExpected} expected columns are missing (>50%)`
      : `${missingDimCount} dimension column(s) are missing and cannot be auto-filled`;
    return {
      status: "unhealable",
      issues,
      summary: `File cannot be healed: ${reason}.`,
    };
  }

  const warningCount = issues.filter((i) => i.severity === "warning").length;
  return {
    status: "healable",
    issues,
    summary: `${issues.length} schema issue(s) detected (${warningCount} fixable). AI healing available.`,
  };
}
