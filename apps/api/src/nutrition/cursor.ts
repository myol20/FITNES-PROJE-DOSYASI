export type NutritionCursor = { loggedAt: string; id: string };

export function encodeNutritionCursor(payload: NutritionCursor): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeNutritionCursor(raw: string): NutritionCursor | null {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.loggedAt !== "string" ||
      typeof record.id !== "string" ||
      Number.isNaN(Date.parse(record.loggedAt))
    ) {
      return null;
    }
    return { loggedAt: record.loggedAt, id: record.id };
  } catch {
    return null;
  }
}

export function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

export function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error("invalid_numeric");
  }
  return parsed;
}

export function asDateOnly(value: Date | string): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString().slice(0, 10);
}
