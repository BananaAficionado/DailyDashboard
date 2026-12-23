/** Narrowing helpers for untyped API responses. */
export function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

export function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}
