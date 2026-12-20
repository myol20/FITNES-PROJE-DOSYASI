import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTestApp } from "./app.ts";
import { MemoryMailer } from "./auth/mailer.ts";

type Json = Record<string, unknown>;

async function withServer(
  run: (
    base: string,
    mailer: MemoryMailer,
    db: {
      query: (
        sql: string,
        params?: Array<string | number>,
      ) => Promise<Array<Record<string, unknown>>>;
    },
  ) => Promise<void>,
): Promise<void> {
  const app = await createTestApp();
  const mailer = app.mailer;
  assert.equal(mailer instanceof MemoryMailer, true);
  await new Promise<void>((resolve) => {
    app.server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = app.server.address();
  if (!address || typeof address === "string") {
    throw new Error("port yok");
  }
  try {
    await run(
      `http://127.0.0.1:${address.port}`,
      mailer as MemoryMailer,
      app.db,
    );
  } finally {
    await app.close();
  }
}

async function request(
  base: string,
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: Json }> {
  const response = await fetch(base + path, init);
  const body = (await response.json()) as Json;
  return { status: response.status, body };
}

function tokenFromMail(mailer: MemoryMailer): string {
  const last = mailer.sent.at(-1);
  assert.ok(last);
  const match = last.text.match(/token=([^&\s]+)/);
  assert.ok(match?.[1]);
  return decodeURIComponent(match[1]);
}

async function registerAndVerify(
  base: string,
  mailer: MemoryMailer,
  email: string,
): Promise<void> {
  const registered = await request(base, "/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "GucluParola1" }),
  });
  assert.equal(registered.status === 201 || registered.status === 200, true);
  const verified = await request(base, "/auth/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: tokenFromMail(mailer) }),
  });
  assert.equal(verified.status, 200);
}

async function login(base: string, email: string): Promise<string> {
  const result = await request(base, "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "GucluParola1" }),
  });
  assert.equal(result.status, 200);
  return String(result.body.accessToken);
}

function authHeader(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

describe("uç durum http", () => {
  it("eşzamanlı kaydı tek kullanıcıda tutar", async () => {
    await withServer(async (base, _mailer, db) => {
      const payload = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "yaris@example.test",
          password: "GucluParola1",
        }),
      };
      const [first, second] = await Promise.all([
        request(base, "/auth/register", payload),
        request(base, "/auth/register", payload),
      ]);
      assert.equal(first.status < 500, true);
      assert.equal(second.status < 500, true);
      const rows = await db.query(
        `SELECT COUNT(*)::int AS n FROM "User" WHERE "email" = $1`,
        ["yaris@example.test"],
      );
      assert.equal(rows[0]?.n, 1);
    });
  });

  it("eşzamanlı seans başlatmayı tek açık seansa indirger", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "seans@example.test");
      const token = await login(base, "seans@example.test");
      const [first, second] = await Promise.all([
        request(base, "/sessions", {
          method: "POST",
          headers: authHeader(token),
          body: JSON.stringify({}),
        }),
        request(base, "/sessions", {
          method: "POST",
          headers: authHeader(token),
          body: JSON.stringify({}),
        }),
      ]);
      assert.equal(first.status < 500, true);
      assert.equal(second.status < 500, true);
      assert.equal(first.body.id, second.body.id);
      const listed = await request(base, "/sessions?limit=20", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((listed.body.items as Json[]).length, 1);
    });
  });

  it("çift seans bitirmeyi ikinci kez reddeder", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "bitir@example.test");
      const token = await login(base, "bitir@example.test");
      const started = await request(base, "/sessions", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({}),
      });
      assert.equal(started.status, 201);
      const sessionId = String(started.body.id);
      const [first, second] = await Promise.all([
        request(base, `/sessions/${sessionId}/finish`, {
          method: "POST",
          headers: authHeader(token),
          body: JSON.stringify({}),
        }),
        request(base, `/sessions/${sessionId}/finish`, {
          method: "POST",
          headers: authHeader(token),
          body: JSON.stringify({}),
        }),
      ]);
      const statuses = [first.status, second.status].sort();
      assert.equal(statuses[0], 200);
      assert.equal(statuses[1], 409);
      const again = await request(base, `/sessions/${sessionId}/finish`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({}),
      });
      assert.equal(again.status, 409);
    });
  });

  it("bağlantı kopunca sunucu ayakta kalır", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "kopuk@example.test");
      const token = await login(base, "kopuk@example.test");
      const controller = new AbortController();
      const pending = fetch(`${base}/measurements`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ weightKg: 70.2 }),
        signal: controller.signal,
      });
      controller.abort();
      await pending.catch(() => undefined);
      const health = await fetch(`${base}/health`);
      assert.equal(health.status, 200);
      const listed = await request(base, "/measurements?limit=20", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(listed.status, 200);
      assert.equal(Array.isArray(listed.body.items), true);
    });
  });

  it("çok büyük gövdeyi 413 ile keser", async () => {
    await withServer(async (base) => {
      const huge = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: `${"a".repeat(20_000)}@example.test`,
          password: "GucluParola1",
        }),
      });
      assert.equal(huge.status, 413);
    });
  });
});
