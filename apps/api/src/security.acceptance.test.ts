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
      query: (sql: string, params?: Array<string | number>) => Promise<unknown>;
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

describe("kabul güvenlik denemesi", () => {
  it("XSS yükünü metin olarak saklar ve IDOR kapatır", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "xss-a@example.test");
      await registerAndVerify(base, mailer, "xss-b@example.test");
      const tokenA = await login(base, "xss-a@example.test");
      const tokenB = await login(base, "xss-b@example.test");
      const payload = '<script>alert("xss")</script>';
      const created = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({ body: payload }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.body, payload);

      const stolen = await request(
        base,
        `/social/posts/${String(created.body.id)}`,
        {
          method: "PATCH",
          headers: authHeader(tokenB),
          body: JSON.stringify({ body: "Başkasının metni" }),
        },
      );
      assert.equal(stolen.status, 403);

      const page = await fetch(`${base}/akis`);
      const html = await page.text();
      assert.equal(html.includes(payload), false);
    });
  });

  it("SQL benzeri aramayı parametreli tutar", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin-sec@example.test");
      await db.query(`UPDATE "User" SET "role" = $2 WHERE "email" = $1`, [
        "admin-sec@example.test",
        "ADMIN",
      ]);
      const token = await login(base, "admin-sec@example.test");
      const listed = await request(
        base,
        `/admin/users?q=${encodeURIComponent("' OR '1'='1")}&limit=20`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      assert.equal(listed.status, 200);
      assert.equal((listed.body.items as Json[]).length, 0);
    });
  });

  it("bozuk JSON ve yetkisiz yazmayı reddeder", async () => {
    await withServer(async (base) => {
      const broken = await fetch(`${base}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      });
      assert.equal(broken.status, 400);
      const anon = await request(base, "/measurements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weightKg: 70 }),
      });
      assert.equal(anon.status, 401);
    });
  });
});
