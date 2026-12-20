import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { FieldCrypto } from "./crypto/fields.ts";
import type { Db, SqlParam } from "./db.ts";

const TABLE_ORDER = [
  "User",
  "AppSetting",
  "Exercise",
  "CoachAssignment",
  "WorkoutPlan",
  "WorkoutPlanItem",
  "WorkoutSession",
  "SessionSet",
  "Measurement",
  "RefreshToken",
  "AuthToken",
  "AuditLog",
  "InsightPreference",
  "InsightFeedback",
  "NutritionPreference",
  "NutritionEntry",
  "SocialPreference",
  "PostMedia",
  "Post",
  "PostLike",
  "PostComment",
  "UserBlock",
  "ContentReport",
  "BadgeAward",
  "Notification",
  "AiMessage",
  "AiUsage",
  "UserFeedback",
  "OpsIncident",
  "BackupCheck",
  "PerfSnapshot",
  "RetentionRun",
] as const;

type TableName = (typeof TABLE_ORDER)[number];

type BackupPayload = {
  version: 1;
  createdAt: string;
  tables: Record<string, Array<Record<string, unknown>>>;
};

function quoteIdent(name: string): string {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("invalid_identifier");
  }
  return `"${name}"`;
}

function asParam(value: unknown): SqlParam {
  if (value === null || value === undefined) {
    return null;
  }
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value);
}

export async function exportBackup(
  db: Db,
  crypto: FieldCrypto,
): Promise<string> {
  const tables: BackupPayload["tables"] = {};
  for (const table of TABLE_ORDER) {
    tables[table] = await db.query(`SELECT * FROM ${quoteIdent(table)}`);
  }
  const payload: BackupPayload = {
    version: 1,
    createdAt: new Date().toISOString(),
    tables,
  };
  return crypto.encryptText(JSON.stringify(payload));
}

export async function writeBackupFile(
  db: Db,
  crypto: FieldCrypto,
  filePath: string,
): Promise<void> {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, await exportBackup(db, crypto), "utf8");
}

export async function restoreBackup(
  db: Db,
  crypto: FieldCrypto,
  packed: string,
): Promise<void> {
  const parsed = JSON.parse(crypto.decryptText(packed)) as BackupPayload;
  if (parsed.version !== 1 || !parsed.tables) {
    throw new Error("invalid_backup");
  }
  const reverse = [...TABLE_ORDER].reverse();
  for (const table of reverse) {
    await db.query(`DELETE FROM ${quoteIdent(table)}`);
  }
  for (const table of TABLE_ORDER) {
    const rows = parsed.tables[table] ?? [];
    for (const row of rows) {
      await insertRow(db, table, row);
    }
  }
}

export async function restoreBackupFile(
  db: Db,
  crypto: FieldCrypto,
  filePath: string,
): Promise<void> {
  await restoreBackup(db, crypto, readFileSync(filePath, "utf8"));
}

async function insertRow(
  db: Db,
  table: TableName,
  row: Record<string, unknown>,
): Promise<void> {
  const columns = Object.keys(row);
  if (columns.length === 0) {
    return;
  }
  const params = columns.map((column) => asParam(row[column]));
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
  const sql = `INSERT INTO ${quoteIdent(table)} (${columns
    .map(quoteIdent)
    .join(", ")}) VALUES (${placeholders})`;
  await db.query(sql, params);
}
