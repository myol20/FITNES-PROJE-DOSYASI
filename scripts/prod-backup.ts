import { parseEnv } from "../packages/shared/src/env.ts";
import { writeBackupFile } from "../apps/api/src/backup.ts";
import { loadFieldCrypto } from "../apps/api/src/crypto/fields.ts";
import { openDb } from "../apps/api/src/db.ts";
import { loadEnvFile } from "../apps/api/src/load-env.ts";
import { logInfo } from "../apps/api/src/log.ts";

loadEnvFile(process.env.ENV_FILE ?? ".env");
const env = parseEnv(process.env);
if (!env.DATABASE_URL) {
  throw new Error("DATABASE_URL eksik");
}
const crypto = loadFieldCrypto({
  nodeEnv: env.NODE_ENV,
  secret: env.DATA_ENCRYPTION_KEY,
});
const stamp = new Date().toISOString().replaceAll(":", "").replaceAll(".", "");
const filePath = `.backups/fitnes-${stamp}.bak`;
const db = await openDb(env.DATABASE_URL);
try {
  await writeBackupFile(db, crypto, filePath);
  logInfo("backup_written", { file: filePath });
  process.stdout.write(`${JSON.stringify({ file: filePath })}\n`);
} finally {
  await db.close();
}
