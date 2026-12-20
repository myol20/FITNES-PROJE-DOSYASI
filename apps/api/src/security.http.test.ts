import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTestApp } from "./app.ts";
import { MemoryMailer } from "./auth/mailer.ts";
import { FieldCrypto } from "./crypto/fields.ts";

async function withServer(
  run: (base: string, mailer: MemoryMailer) => Promise<void>,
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
    await run(`http://127.0.0.1:${address.port}`, mailer as MemoryMailer);
  } finally {
    await app.close();
  }
}

function tokenFromMail(mailer: MemoryMailer): string {
  const last = mailer.sent.at(-1);
  assert.ok(last);
  const match = last.text.match(/token=([^&\s]+)/);
  assert.ok(match?.[1]);
  return decodeURIComponent(match[1]);
}

describe("faz 11 güvenlik başlıkları", () => {
  it("CSP, sağlık ve CORS allowlist uygular", async () => {
    await withServer(async (base) => {
      const health = await fetch(`${base}/health`);
      assert.equal(health.status, 200);
      assert.equal(health.headers.get("x-content-type-options"), "nosniff");
      assert.equal(
        health.headers
          .get("content-security-policy")
          ?.includes("default-src 'self'"),
        true,
      );
      assert.equal(health.headers.get("strict-transport-security"), null);

      const ready = await fetch(`${base}/health/ready`);
      assert.equal(ready.status, 200);
      const readyBody = (await ready.json()) as { status: string; db: string };
      assert.equal(readyBody.db, "ok");

      const denied = await fetch(`${base}/health`, {
        headers: { Origin: "https://evil.example" },
      });
      assert.equal(denied.headers.get("access-control-allow-origin"), null);

      const allowed = await fetch(`${base}/health`, {
        headers: { Origin: "http://localhost:3000" },
      });
      assert.equal(
        allowed.headers.get("access-control-allow-origin"),
        "http://localhost:3000",
      );
    });
  });

  it("ölçümü diskte düz metin tutmaz", async () => {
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
    const base = `http://127.0.0.1:${address.port}`;
    try {
      await fetch(`${base}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "enc@example.test",
          password: "GucluParola1",
        }),
      });
      await fetch(`${base}/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: tokenFromMail(mailer as MemoryMailer),
        }),
      });
      const login = await fetch(`${base}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "enc@example.test",
          password: "GucluParola1",
        }),
      });
      const loginBody = (await login.json()) as { accessToken?: string };
      const created = await fetch(`${base}/measurements`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${loginBody.accessToken ?? ""}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ weightKg: 72.4 }),
      });
      assert.equal(created.status, 201);
      const rows = await app.db.query<{ weightKg: string }>(
        `SELECT "weightKg" FROM "Measurement" LIMIT 1`,
      );
      const stored = rows[0]?.weightKg ?? "";
      const crypto = new FieldCrypto("dev-only-field-encryption-key-32b");
      assert.equal(crypto.isCiphertext(stored), true);
      assert.equal(stored.includes("72.4"), false);
    } finally {
      await app.close();
    }
  });
});
