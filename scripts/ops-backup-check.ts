import { createApp } from "../apps/api/src/app.ts";
import { loadEnvFile } from "../apps/api/src/load-env.ts";

loadEnvFile(process.env.ENV_FILE ?? ".env");
const app = await createApp();
try {
  const result = await app.ops.runBackupCheck(null);
  if (!result.ok || result.body.result !== "pass") {
    throw new Error("Yedek doğrulaması başarısız");
  }
  process.stdout.write(`${JSON.stringify(result.body)}\n`);
} finally {
  await app.close();
}
