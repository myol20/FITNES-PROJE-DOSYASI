import { createApp } from "../apps/api/src/app.ts";
import { getReady } from "../apps/api/src/health.ts";
import { loadEnvFile } from "../apps/api/src/load-env.ts";

loadEnvFile(process.env.ENV_FILE ?? ".env");
const app = await createApp();
try {
  const backup = await app.ops.runBackupCheck(null);
  const retention = await app.ops.runRetention(null);
  const ready = await getReady(app.db);
  if (!backup.ok || backup.body.result !== "pass" || ready.status !== "ok") {
    throw new Error("Felaket kurtarma provası başarısız");
  }
  process.stdout.write(
    `${JSON.stringify({
      backup: backup.body.result,
      retention: retention.ok ? retention.body.deletedRows : null,
      ready: ready.status,
    })}\n`,
  );
} finally {
  await app.close();
}
