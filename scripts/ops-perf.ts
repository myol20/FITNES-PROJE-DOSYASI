import { createApp } from "../apps/api/src/app.ts";
import { MemoryMailer } from "../apps/api/src/auth/mailer.ts";
import { TEST_ARGON } from "../apps/api/src/auth/password.ts";
import { openPglite } from "../apps/api/src/db.ts";
import { applyMigrations } from "../apps/api/src/migrate.ts";

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[index] ?? 0;
}

async function sample(url: string, times: number): Promise<number> {
  const durations: number[] = [];
  for (let i = 0; i < times; i += 1) {
    const start = performance.now();
    const response = await fetch(url);
    await response.arrayBuffer();
    durations.push(performance.now() - start);
  }
  return percentile(durations, 95);
}

const db = await openPglite();
await applyMigrations(db);
const app = await createApp({
  db,
  mailer: new MemoryMailer(),
  migrate: false,
  seed: false,
  argon: TEST_ARGON,
  accessSecret: "ops-perf-access-secret-value-32",
});
await new Promise<void>((resolve) => {
  app.server.listen(0, "127.0.0.1", () => resolve());
});
const address = app.server.address();
if (!address || typeof address === "string") {
  throw new Error("port yok");
}
const base = `http://127.0.0.1:${address.port}`;
try {
  const health = await sample(`${base}/health`, 40);
  const ready = await sample(`${base}/health/ready`, 20);
  const page = await sample(`${base}/giris`, 20);
  const recorded = [
    await app.ops.recordPerfSample("/health", health),
    await app.ops.recordPerfSample("/health/ready", ready),
    await app.ops.recordPerfSample("/giris", page),
  ];
  process.stdout.write(`${JSON.stringify({ recorded, targetP95Ms: 300 })}\n`);
  if (recorded.some((item) => item.alarm)) {
    throw new Error("Performans bütçesi aşıldı");
  }
} finally {
  await app.close();
}
