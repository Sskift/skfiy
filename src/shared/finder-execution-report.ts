export const FINDER_EXECUTION_REPORT_SCHEMA_VERSION = 1 as const;
export const FINDER_EXECUTION_REPORT_ITEM_LIMIT = 8;
export const FINDER_EXECUTION_REPORT_MAX_OPERATIONS = 2_000;

export const FINDER_EXECUTION_FAILURE_CODES = [
  "collision",
  "source_missing",
  "destination_unavailable",
  "permission_denied",
  "target_changed",
  "verification_failed",
  "cleanup_incomplete",
  "cancelled",
  "unexpected"
] as const;

export type FinderExecutionFailureCode = typeof FINDER_EXECUTION_FAILURE_CODES[number];
export type FinderExecutionReportOutcome = "completed" | "partial" | "failed";
export type FinderExecutionItemKind = "create_folder" | "move_file" | "copy_file";

export interface FinderExecutionReportItem {
  operationId: string;
  kind: FinderExecutionItemKind;
  sourceRelativePath?: string;
  destinationRelativePath: string;
}

export interface FinderExecutionFailedItem extends FinderExecutionReportItem {
  failureCode: FinderExecutionFailureCode;
}

export interface FinderExecutionReport {
  schemaVersion: typeof FINDER_EXECUTION_REPORT_SCHEMA_VERSION;
  outcome: FinderExecutionReportOutcome;
  counts: {
    planned: number;
    completed: number;
    failed: number;
    skipped: number;
    notRun: number;
  };
  completedItems: FinderExecutionReportItem[];
  failedItems: FinderExecutionFailedItem[];
  omittedItems: {
    completed: number;
    failed: number;
  };
}

const REPORT_KEYS = new Set([
  "schemaVersion",
  "outcome",
  "counts",
  "completedItems",
  "failedItems",
  "omittedItems"
]);
const COUNTS_KEYS = new Set(["planned", "completed", "failed", "skipped", "notRun"]);
const OMITTED_KEYS = new Set(["completed", "failed"]);
const ITEM_KEYS = new Set([
  "operationId",
  "kind",
  "sourceRelativePath",
  "destinationRelativePath"
]);
const FAILED_ITEM_KEYS = new Set([...ITEM_KEYS, "failureCode"]);
const MAX_COUNT = FINDER_EXECUTION_REPORT_MAX_OPERATIONS;
const MAX_PATH_LENGTH = 512;
const MAX_ID_LENGTH = 160;

export function isFinderExecutionReport(value: unknown): value is FinderExecutionReport {
  const report = readRecord(value);
  if (!report || !hasStrictKeys(report, REPORT_KEYS, [...REPORT_KEYS])) return false;
  const counts = readRecord(report.counts);
  const omitted = readRecord(report.omittedItems);
  if (
    report.schemaVersion !== FINDER_EXECUTION_REPORT_SCHEMA_VERSION
    || (report.outcome !== "completed" && report.outcome !== "partial" && report.outcome !== "failed")
    || !counts
    || !hasStrictKeys(counts, COUNTS_KEYS, [...COUNTS_KEYS])
    || !omitted
    || !hasStrictKeys(omitted, OMITTED_KEYS, [...OMITTED_KEYS])
    || !Object.values(counts).every(isBoundedCount)
    || !Object.values(omitted).every(isBoundedCount)
    || !Array.isArray(report.completedItems)
    || report.completedItems.length > FINDER_EXECUTION_REPORT_ITEM_LIMIT
    || !report.completedItems.every(isFinderExecutionReportItem)
    || !Array.isArray(report.failedItems)
    || report.failedItems.length > FINDER_EXECUTION_REPORT_ITEM_LIMIT
    || !report.failedItems.every(isFinderExecutionFailedItem)
  ) {
    return false;
  }

  const planned = counts.planned as number;
  const completed = counts.completed as number;
  const failed = counts.failed as number;
  const skipped = counts.skipped as number;
  const notRun = counts.notRun as number;
  const operationIds = [
    ...report.completedItems.map((item) => item.operationId),
    ...report.failedItems.map((item) => item.operationId)
  ];
  return planned === completed + failed + skipped + notRun
    && completed === report.completedItems.length + (omitted.completed as number)
    && failed === report.failedItems.length + (omitted.failed as number)
    && new Set(operationIds).size === operationIds.length
    && (
      (report.outcome === "completed" && failed === 0 && notRun === 0)
      || (report.outcome === "partial" && completed > 0 && failed + notRun > 0)
      || (report.outcome === "failed" && completed === 0 && failed + notRun > 0)
    );
}

export function cloneFinderExecutionReport(report: FinderExecutionReport): FinderExecutionReport {
  return {
    schemaVersion: report.schemaVersion,
    outcome: report.outcome,
    counts: { ...report.counts },
    completedItems: report.completedItems.map(cloneFinderExecutionReportItem),
    failedItems: report.failedItems.map((item) => ({
      ...cloneFinderExecutionReportItem(item),
      failureCode: item.failureCode
    })),
    omittedItems: { ...report.omittedItems }
  };
}

function cloneFinderExecutionReportItem(
  item: FinderExecutionReportItem
): FinderExecutionReportItem {
  return {
    operationId: item.operationId,
    kind: item.kind,
    ...(item.sourceRelativePath ? {
      sourceRelativePath: sanitizeFinderExecutionReportRelativePath(item.sourceRelativePath)
    } : {}),
    destinationRelativePath: sanitizeFinderExecutionReportRelativePath(
      item.destinationRelativePath
    )
  };
}

export function sanitizeFinderExecutionReportRelativePath(value: string): string {
  return value.split("/").map((segment) => segment
    .replace(/\b(token|password|secret|api[_-]?key)=.+$/giu, "$1=[redacted]")
    .replace(/\bBearer\s+.+$/giu, "Bearer [redacted]"))
    .join("/");
}

function isFinderExecutionReportItem(value: unknown): boolean {
  const item = readRecord(value);
  return Boolean(item)
    && hasStrictKeys(item!, ITEM_KEYS, ["operationId", "kind", "destinationRelativePath"])
    && isBoundedIdentifier(item!.operationId)
    && (
      item!.kind === "create_folder"
      || item!.kind === "move_file"
      || item!.kind === "copy_file"
    )
    && (
      item!.sourceRelativePath === undefined
      || isFinderExecutionReportRelativePath(item!.sourceRelativePath)
    )
    && isFinderExecutionReportRelativePath(item!.destinationRelativePath)
    && (
      item!.kind === "create_folder"
        ? item!.sourceRelativePath === undefined
        : item!.sourceRelativePath !== undefined
    );
}

function isFinderExecutionFailedItem(value: unknown): boolean {
  const item = readRecord(value);
  if (!item || !hasStrictKeys(
    item,
    FAILED_ITEM_KEYS,
    ["operationId", "kind", "destinationRelativePath", "failureCode"]
  )) {
    return false;
  }
  const { failureCode, ...base } = item;
  return isFinderExecutionReportItem(base)
    && typeof failureCode === "string"
    && FINDER_EXECUTION_FAILURE_CODES.includes(failureCode as FinderExecutionFailureCode);
}

export function isFinderExecutionReportRelativePath(value: unknown): value is string {
  if (
    typeof value !== "string"
    || value.length < 1
    || value.length > MAX_PATH_LENGTH
    || value.startsWith("/")
    || value.includes("\\")
    || /[\u0000-\u001f\u007f]/u.test(value)
  ) {
    return false;
  }
  const segments = value.split("/");
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

function isBoundedIdentifier(value: unknown): value is string {
  return typeof value === "string"
    && value.length > 0
    && value.length <= MAX_ID_LENGTH
    && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(value);
}

function isBoundedCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_COUNT;
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function hasStrictKeys(
  value: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  required: readonly string[]
): boolean {
  return Object.keys(value).every((key) => allowed.has(key))
    && required.every((key) => Object.hasOwn(value, key));
}
