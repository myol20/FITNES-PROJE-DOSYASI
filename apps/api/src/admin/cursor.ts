export type TimeCursor = { createdAt: string; id: string };
export type TextCursor = { value: string; id: string };

export function encodeCursor(payload: Record<string, string>): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeTimeCursor(raw: string): TimeCursor | null {
  const parsed = decodeJson(raw);
  if (
    !parsed ||
    typeof parsed.createdAt !== "string" ||
    typeof parsed.id !== "string"
  ) {
    return null;
  }
  if (Number.isNaN(Date.parse(parsed.createdAt))) {
    return null;
  }
  return { createdAt: parsed.createdAt, id: parsed.id };
}

export function decodeTextCursor(raw: string): TextCursor | null {
  const parsed = decodeJson(raw);
  if (
    !parsed ||
    typeof parsed.value !== "string" ||
    typeof parsed.id !== "string"
  ) {
    return null;
  }
  return { value: parsed.value, id: parsed.id };
}

function decodeJson(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
