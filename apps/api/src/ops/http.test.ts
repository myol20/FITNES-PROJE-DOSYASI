import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTestApp } from "../app.ts";
import { MemoryMailer } from "../auth/mailer.ts";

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

async function makeAdmin(
  db: {
    query: (sql: string, params?: Array<string | number>) => Promise<unknown>;
  },
  email: string,
): Promise<void> {
  await db.query(`UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = $1`, [
    email,
  ]);
}

describe("ops http", () => {
  it("geri bildirimi sınıflar, yetkisizi keser, yedek ve saklamayı kaydeder", async () => {
    await withServer(async (base, mailer, db) => {
      const anon = await request(base, "/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "bug",
          body: "Ölçüm kaydı görünmüyor.",
        }),
      });
      assert.equal(anon.status, 401);

      await registerAndVerify(base, mailer, "uye@example.test");
      const memberToken = await login(base, "uye@example.test");
      const created = await request(base, "/feedback", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${memberToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          category: "bug",
          body: "Ölçüm kaydı görünmüyor.",
        }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.priority, "p1");
      assert.equal(created.body.status, "new");

      const bad = await request(base, "/feedback", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${memberToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ category: "bug", body: "kısa" }),
      });
      assert.equal(bad.status, 400);

      const memberOps = await request(base, "/admin/ops/status", {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      assert.equal(memberOps.status, 403);

      await registerAndVerify(base, mailer, "admin-ops@example.test");
      await makeAdmin(db, "admin-ops@example.test");
      const adminToken = await login(base, "admin-ops@example.test");
      const listed = await request(base, "/admin/ops/feedback?priority=p1", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listed.status, 200);
      const items = listed.body.items as Array<{ id: string; body: string }>;
      assert.equal(items.length >= 1, true);
      assert.equal(
        JSON.stringify(listed.body).includes("uye@example.test"),
        false,
      );

      const updated = await request(
        base,
        `/admin/ops/feedback/${String(created.body.id)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${adminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "triaged" }),
        },
      );
      assert.equal(updated.status, 200);
      assert.equal(updated.body.status, "triaged");

      const other = await request(
        base,
        `/admin/ops/feedback/${String(created.body.id)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${memberToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "done" }),
        },
      );
      assert.equal(other.status, 403);

      const status = await request(base, "/admin/ops/status", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(status.status, 200);
      assert.equal((status.body.health as Json).status, "ok");

      const backup = await request(base, "/admin/ops/backup-check", {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(backup.status, 200);
      assert.equal(backup.body.result, "pass");

      const checks = await request(base, "/admin/ops/backup-checks", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(checks.status, 200);
      assert.equal((checks.body.items as unknown[]).length >= 1, true);

      const retention = await request(base, "/admin/ops/retention", {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(retention.status, 200);

      const perf = await request(base, "/admin/ops/perf", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(perf.status, 200);

      const costs = await request(base, "/admin/ops/costs", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(costs.status, 200);
      assert.equal(typeof costs.body.aiCalls, "number");

      const access = await request(base, "/admin/ops/access", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(access.status, 200);
      assert.equal(Number(access.body.admins) >= 1, true);
      assert.equal(JSON.stringify(access.body).includes("@"), false);

      const incident = await request(base, "/admin/ops/incidents", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          severity: "p2",
          title: "Disk doluluk izle",
        }),
      });
      assert.equal(incident.status, 201);
      const resolved = await request(
        base,
        `/admin/ops/incidents/${String(incident.body.id)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${adminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "resolved" }),
        },
      );
      assert.equal(resolved.status, 200);
      assert.equal(resolved.body.status, "resolved");
    });
  });

  it("performans örneğini bütçeyle karşılaştırır", async () => {
    const app = await createTestApp();
    try {
      const sample = await app.ops.recordPerfSample("/health", 12);
      assert.equal(sample.alarm, false);
      const over = await app.ops.recordPerfSample("/health", 450);
      assert.equal(over.alarm, true);
    } finally {
      await app.close();
    }
  });
});
