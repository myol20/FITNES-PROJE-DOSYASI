export type MeasurementCursor = { recordedAt: string; id: string };

export function encodeMeasurementCursor(payload: MeasurementCursor): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeMeasurementCursor(raw: string): MeasurementCursor | null {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.recordedAt !== "string" ||
      typeof record.id !== "string" ||
      Number.isNaN(Date.parse(record.recordedAt))
    ) {
      return null;
    }
    return { recordedAt: record.recordedAt, id: record.id };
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
