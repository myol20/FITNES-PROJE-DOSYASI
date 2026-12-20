import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exportBackup, restoreBackup } from "./backup.ts";
import { FieldCrypto } from "./crypto/fields.ts";
import { openPglite } from "./db.ts";
import { applyMigrations } from "./migrate.ts";

describe("yedek ve geri yükleme", () => {
  it("şifreli yedekten ölçümü geri getirir", async () => {
    const source = await openPglite();
    await applyMigrations(source);
    const crypto = new FieldCrypto("dev-only-field-encryption-key-32b");
    try {
      await source.query(
        `INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt")
         VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'backup@example.test', 'hash', CURRENT_TIMESTAMP)`,
      );
      await source.query(
        `INSERT INTO "Measurement" ("id", "memberId", "weightKg")
         VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', $1)`,
        [crypto.encryptNumber(71.2)],
      );
      const packed = await exportBackup(source, crypto);
      assert.equal(packed.includes("71.2"), false);
      assert.equal(packed.includes("backup@example.test"), false);

      const restored = await openPglite();
      await applyMigrations(restored);
      await restoreBackup(restored, crypto, packed);
      const rows = await restored.query<{ weightKg: string }>(
        `SELECT "weightKg" FROM "Measurement" WHERE "id" = $1`,
        ["bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"],
      );
      assert.equal(crypto.decryptNumber(rows[0]?.weightKg), 71.2);
      await restored.close();
    } finally {
      await source.close();
    }
  });
});
