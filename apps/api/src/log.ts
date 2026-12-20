const SENSITIVE =
  /(password|parola|token|secret|authorization|cookie|refresh|hash|weight|waist|kcal|protein|carb|fat|nutrition|prompt|reply|question|apikey|api_key)/i;

export function redact(value: string): string {
  if (SENSITIVE.test(value)) {
    return "[redacted]";
  }
  return value;
}

function writeLog(
  level: "info" | "error",
  event: string,
  fields: Record<string, string>,
): void {
  const safe: Record<string, string> = {
    level,
    event,
    at: new Date().toISOString(),
  };
  for (const [key, value] of Object.entries(fields)) {
    safe[key] = SENSITIVE.test(key) ? "[redacted]" : redact(value);
  }
  const line = `${JSON.stringify(safe)}\n`;
  if (level === "error") {
    process.stderr.write(line);
    return;
  }
  process.stdout.write(line);
}

export function logInfo(
  event: string,
  fields: Record<string, string> = {},
): void {
  writeLog("info", event, fields);
}

export function logError(
  event: string,
  fields: Record<string, string> = {},
): void {
  writeLog("error", event, fields);
}
