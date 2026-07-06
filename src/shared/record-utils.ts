export function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function readStringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function readStringArrayValue(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function readNonEmptyStringArrayValue(value: unknown): string[] {
  return readStringArrayValue(value).filter((item) => item.trim().length > 0);
}

export function readNonEmptyStringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function readFiniteNumberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readNumberLikeValue(value: unknown): number | undefined {
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) ? parsed : undefined;
  }

  return readFiniteNumberValue(value);
}

export function readBooleanValue(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

export function readErrorMessage(error: unknown, fallback?: string): string {
  return error instanceof Error ? error.message : fallback ?? String(error);
}

export function compactRecord<T extends Record<string, unknown>>(record: T): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined)
  );
}

export function pickDefinedFields(
  record: Record<string, unknown> | undefined,
  fields: readonly string[]
): Record<string, unknown> {
  return Object.fromEntries(
    fields.flatMap((field) => record?.[field] === undefined ? [] : [[field, record[field]]])
  );
}

export function pickStringFields(
  record: Record<string, unknown> | undefined,
  fields: readonly string[]
): Record<string, string> {
  return Object.fromEntries(fields.flatMap((field) => (
    typeof record?.[field] === "string" ? [[field, record[field]]] : []
  ))) as Record<string, string>;
}

export function pickFiniteNumberFields(
  record: Record<string, unknown> | undefined,
  fields: readonly string[]
): Record<string, number> {
  return Object.fromEntries(fields.flatMap((field) => (
    Number.isFinite(record?.[field]) ? [[field, record?.[field]]] : []
  ))) as Record<string, number>;
}
