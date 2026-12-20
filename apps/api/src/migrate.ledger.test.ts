import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openPglite } from "./db.ts";
import { applyMigrations, pendingMigrations } from "./migrate.ts";

describe("migration ledger", () => {
  it("ikinci uygulamada bekleyen migration bırakmaz", async () => {
    const db = await openPglite();
    try {
      await applyMigrations(db);
      const first = await pendingMigrations(db);
      assert.deepEqual(first, []);
      await applyMigrations(db);
      const rows = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM "SchemaMigration"`,
      );
      assert.equal(Number(rows[0]?.count) > 0, true);
      const users = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM "User"`,
      );
      assert.equal(users[0]?.count, "0");
    } finally {
      await db.close();
    }
  });
});
