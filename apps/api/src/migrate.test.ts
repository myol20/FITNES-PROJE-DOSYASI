import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function migratedDb(): Promise<PGlite> {
  const db = new PGlite();
  const migration = readFileSync(
    "apps/api/prisma/migrations/0001_init/migration.sql",
    "utf8",
  );
  await db.exec(migration);
  return db;
}

describe("0001_init migration", () => {
  it("temiz DB'de tabloları ve unique email kısıtını kurar", async () => {
    const db = await migratedDb();
    const tables = await db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    const names = tables.rows.map((row) => row.tablename);
    for (const table of ["User", "WorkoutPlan", "Measurement", "AuditLog"]) {
      assert.equal(names.includes(table), true, table);
    }

    await db.query(
      `INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt")
       VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test', 'hash', CURRENT_TIMESTAMP)`,
    );
    await assert.rejects(() =>
      db.query(
        `INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt")
         VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'a@example.test', 'hash', CURRENT_TIMESTAMP)`,
      ),
    );
    await db.close();
  });

  it("geçersiz ölçüm kilosunu reddeder ve seed sahte veri yükler", async () => {
    const db = await migratedDb();
    const seed = readFileSync("apps/api/prisma/seed.sql", "utf8");
    await db.exec(seed);
    const users = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM "User"',
    );
    assert.equal(users.rows[0]?.count, "3");

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "Measurement" ("id", "memberId", "weightKg")
         VALUES ('cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333', 0)`,
      ),
    );
    await db.close();
  });
});
