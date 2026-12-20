import { parseEnv } from "../packages/shared/src/env.ts";
import { writeBackupFile } from "../apps/api/src/backup.ts";
import { loadFieldCrypto } from "../apps/api/src/crypto/fields.ts";
import { openDb } from "../apps/api/src/db.ts";
import { loadEnvFile } from "../apps/api/src/load-env.ts";
import { logInfo } from "../apps/api/src/log.ts";
import {
  applyMigrations,
  pendingMigrations,
  userTableExists,
} from "../apps/api/src/migrate.ts";

loadEnvFile(process.env.ENV_FILE ?? ".env");
const env = parseEnv(process.env);
if (!env.DATABASE_URL) {
  throw new Error("DATABASE_URL eksik");
}

const crypto = loadFieldCrypto({
  nodeEnv: env.NODE_ENV,
  secret: env.DATA_ENCRYPTION_KEY,
});
const db = await openDb(env.DATABASE_URL);
try {
  const pending = await pendingMigrations(db);
  if (pending.length === 0) {
    logInfo("migrate_noop", { pending: "0" });
    process.stdout.write(`${JSON.stringify({ pending: [] })}\n`);
  } else {
    let filePath: string | null = null;
    if (await userTableExists(db)) {
      const stamp = new Date()
        .toISOString()
        .replaceAll(":", "")
        .replaceAll(".", "");
      filePath = `.backups/pre-migrate-${stamp}.bak`;
      await writeBackupFile(db, crypto, filePath);
      logInfo("migrate_backup", { file: filePath, pending: pending.join(",") });
    } else {
      logInfo("migrate_first_install", { pending: pending.join(",") });
    }
    await applyMigrations(db);
    const left = await pendingMigrations(db);
    if (left.length > 0) {
      throw new Error("migration_incomplete");
    }
    process.stdout.write(
      `${JSON.stringify({ backup: filePath, applied: pending })}\n`,
    );
  }
} finally {
  await db.close();
}
