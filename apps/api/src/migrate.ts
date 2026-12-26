import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "./db.ts";
import { applyDemoLoginHashes } from "./seed-demo.ts";
import { applyDemoPresentationData } from "./seed-presentation.ts";

const MIGRATIONS_DIR = "apps/api/prisma/migrations";

const LEDGER_SQL = `
CREATE TABLE IF NOT EXISTS "SchemaMigration" (
    "id" TEXT NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SchemaMigration_pkey" PRIMARY KEY ("id")
);
`;

export function listMigrationIds(): string[] {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

export function listMigrationSql(): string[] {
  return listMigrationIds().map((dir) =>
    readFileSync(join(MIGRATIONS_DIR, dir, "migration.sql"), "utf8"),
  );
}

async function ensureLedger(db: Db): Promise<void> {
  await db.exec(LEDGER_SQL);
}

async function appliedIds(db: Db): Promise<Set<string>> {
  const rows = await db.query<{ id: string }>(
    `SELECT "id" FROM "SchemaMigration"`,
  );
  return new Set(rows.map((row) => row.id));
}

export async function userTableExists(db: Db): Promise<boolean> {
  const rows = await db.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'User'`,
  );
  return rows.length > 0;
}

async function stampAll(db: Db, ids: string[]): Promise<void> {
  for (const id of ids) {
    await db.query(
      `INSERT INTO "SchemaMigration" ("id") VALUES ($1) ON CONFLICT ("id") DO NOTHING`,
      [id],
    );
  }
}

export async function pendingMigrations(db: Db): Promise<string[]> {
  await ensureLedger(db);
  const ids = listMigrationIds();
  const applied = await appliedIds(db);
  if (applied.size === 0 && (await userTableExists(db))) {
    await stampAll(db, ids);
    return [];
  }
  return ids.filter((id) => !applied.has(id));
}

export async function applyMigrations(db: Db): Promise<void> {
  const pending = await pendingMigrations(db);
  for (const id of pending) {
    const sql = readFileSync(join(MIGRATIONS_DIR, id, "migration.sql"), "utf8");
    await db.exec(sql);
    await db.query(`INSERT INTO "SchemaMigration" ("id") VALUES ($1)`, [id]);
  }
}

export async function applySeed(db: Db): Promise<void> {
  const existing = await db.query<{ id: string }>(
    `SELECT "id" FROM "User" WHERE "id" = $1`,
    ["11111111-1111-1111-1111-111111111111"],
  );
  if (existing.length === 0) {
    const seed = readFileSync("apps/api/prisma/seed.sql", "utf8");
    await db.exec(seed);
  }
  await applyDemoLoginHashes(db);
  if ((process.env.NODE_ENV ?? "development") !== "test") {
    await applyDemoPresentationData(db);
  }
}
