export function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function cloneRecord(record: Record<string, unknown>): Record<string, unknown> {
  return { ...record };
}
