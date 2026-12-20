import { parseEnv } from "../packages/shared/src/env.ts";
import { restoreBackupFile } from "../apps/api/src/backup.ts";
import { loadFieldCrypto } from "../apps/api/src/crypto/fields.ts";
import { openDb } from "../apps/api/src/db.ts";
import { loadEnvFile } from "../apps/api/src/load-env.ts";
import { logInfo } from "../apps/api/src/log.ts";

const filePath = process.argv[2];
if (!filePath) {
  throw new Error("Kullanım: npm run prod:restore -- .backups/dosya.bak");
}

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
  await restoreBackupFile(db, crypto, filePath);
  logInfo("backup_restored", { file: filePath });
} finally {
  await db.close();
}
