import { createApp } from "../apps/api/src/app.ts";
import { restoreBackup, exportBackup } from "../apps/api/src/backup.ts";
import { loadFieldCrypto } from "../apps/api/src/crypto/fields.ts";
import { openPglite } from "../apps/api/src/db.ts";
import { applyMigrations } from "../apps/api/src/migrate.ts";

const crypto = loadFieldCrypto({
  nodeEnv: "development",
  secret: process.env.DATA_ENCRYPTION_KEY,
});
const source = await openPglite();
await applyMigrations(source);
const app = await createApp({
  db: source,
  migrate: false,
  seed: true,
  accessSecret: "backup-script-access-secret-32b",
});
try {
  const packed = await exportBackup(source, crypto);
  const target = await openPglite();
  await applyMigrations(target);
  await restoreBackup(target, crypto, packed);
  const users = await target.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM "User"`,
  );
  process.stdout.write(
    `${JSON.stringify({ restoredUsers: users[0]?.count ?? "0" })}\n`,
  );
  await target.close();
} finally {
  await app.close();
}
