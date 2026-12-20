export type NameCursor = { name: string; id: string };
export type TimeCursor = { startedAt: string; id: string };

export function encodeCursor(payload: NameCursor | TimeCursor): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeNameCursor(raw: string): NameCursor | null {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record.name !== "string" || typeof record.id !== "string") {
      return null;
    }
    return { name: record.name, id: record.id };
  } catch {
    return null;
  }
}

export function decodeTimeCursor(raw: string): TimeCursor | null {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.startedAt !== "string" ||
      typeof record.id !== "string" ||
      Number.isNaN(Date.parse(record.startedAt))
    ) {
      return null;
    }
    return { startedAt: record.startedAt, id: record.id };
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

export function istanbulIsoWeekday(now = new Date()): number {
  const shifted = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const day = shifted.getUTCDay();
  return day === 0 ? 7 : day;
}
