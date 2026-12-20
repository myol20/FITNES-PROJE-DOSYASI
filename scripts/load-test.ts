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

async function sample(
  url: string,
  times: number,
  init: RequestInit = {},
): Promise<{ p50: number; p95: number; max: number }> {
  const durations: number[] = [];
  for (let i = 0; i < times; i += 1) {
    const start = performance.now();
    const response = await fetch(url, init);
    await response.arrayBuffer();
    durations.push(performance.now() - start);
  }
  return {
    p50: percentile(durations, 50),
    p95: percentile(durations, 95),
    max: Math.max(...durations),
  };
}

async function burst(
  url: string,
  times: number,
  init: RequestInit = {},
): Promise<{ p50: number; p95: number; max: number }> {
  const durations = await Promise.all(
    Array.from({ length: times }, async () => {
      const start = performance.now();
      const response = await fetch(url, init);
      await response.arrayBuffer();
      return performance.now() - start;
    }),
  );
  return {
    p50: percentile(durations, 50),
    p95: percentile(durations, 95),
    max: Math.max(...durations),
  };
}

function tokenFromMail(mailer: MemoryMailer): string {
  const last = mailer.sent.at(-1);
  if (!last) {
    throw new Error("posta yok");
  }
  const match = last.text.match(/token=([^&\s]+)/);
  if (!match?.[1]) {
    throw new Error("token yok");
  }
  return decodeURIComponent(match[1]);
}

const db = await openPglite();
await applyMigrations(db);
const mailer = new MemoryMailer();
const app = await createApp({
  db,
  mailer,
  migrate: false,
  seed: false,
  argon: TEST_ARGON,
  accessSecret: "load-test-access-secret-value-32",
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
  const health = await sample(`${base}/health`, 80);
  const ready = await sample(`${base}/health/ready`, 40);
  const page = await sample(`${base}/giris`, 40);

  await fetch(`${base}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "yuk@example.test",
      password: "GucluParola1",
    }),
  });
  await fetch(`${base}/auth/verify-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: tokenFromMail(mailer) }),
  });
  const login = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "yuk@example.test",
      password: "GucluParola1",
    }),
  });
  const loginBody = (await login.json()) as { accessToken: string };
  const auth = {
    headers: { Authorization: `Bearer ${loginBody.accessToken}` },
  };
  await fetch(`${base}/measurements`, {
    method: "POST",
    headers: {
      ...auth.headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ weightKg: 72 }),
  });

  const measurements = await sample(`${base}/measurements?limit=20`, 40, auth);
  const today = await sample(`${base}/plans/today`, 40, auth);
  const nutrition = await sample(`${base}/nutrition/day`, 40, auth);
  const todayBurst = await burst(`${base}/plans/today`, 20, auth);

  process.stdout.write(
    `${JSON.stringify({
      health,
      ready,
      page,
      measurements,
      today,
      nutrition,
      todayBurst,
      targetP95Ms: 300,
    })}\n`,
  );
} finally {
  await app.close();
}
