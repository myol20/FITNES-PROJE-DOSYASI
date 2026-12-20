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
): Promise<{ status: number; body: Json; cache: string | null }> {
  const response = await fetch(base + path, init);
  const body = (await response.json()) as Json;
  return {
    status: response.status,
    body,
    cache: response.headers.get("cache-control"),
  };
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

async function makeRole(
  db: {
    query: (sql: string, params?: Array<string | number>) => Promise<unknown>;
  },
  email: string,
  role: "ADMIN" | "COACH",
): Promise<void> {
  await db.query(`UPDATE "User" SET "role" = $2 WHERE "email" = $1`, [
    email,
    role,
  ]);
}

function authHeader(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

describe("measurement http", () => {
  it("üye ölçüm ekler, listeler, günceller, siler ve grafik alır", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const created = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ weightKg: 72.4, waistCm: 80.5 }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.cache, "no-store");
      assert.equal(created.body.weightKg, 72.4);
      const id = String(created.body.id);

      const listed = await request(base, "/measurements?limit=20", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(listed.status, 200);
      const items = listed.body.items as Json[];
      assert.equal(items.length, 1);

      const chart = await request(base, "/measurements/chart?metric=weight", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(chart.status, 200);
      const points = chart.body.points as Json[];
      assert.equal(points.length, 1);
      assert.equal(points[0]?.value, 72.4);

      const patched = await request(base, `/measurements/${id}`, {
        method: "PATCH",
        headers: authHeader(token),
        body: JSON.stringify({ weightKg: 71.8 }),
      });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.weightKg, 71.8);

      const removed = await request(base, `/measurements/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(removed.status, 200);
      const empty = await request(base, "/measurements", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((empty.body.items as Json[]).length, 0);
    });
  });

  it("geçersiz kilo, gelecek tarih ve uzun limiti reddeder", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const zero = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ weightKg: 0 }),
      });
      assert.equal(zero.status, 400);
      const future = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          weightKg: 70,
          recordedAt: "2099-01-01T00:00:00.000Z",
        }),
      });
      assert.equal(future.status, 400);
      const limit = await request(base, "/measurements?limit=80", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(limit.status, 400);
    });
  });

  it("başkasının ölçümünü ve anonim isteği reddeder", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");
      const created = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({ weightKg: 68 }),
      });
      assert.equal(created.status, 201);
      const id = String(created.body.id);
      const meB = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${tokenB}` },
      });

      const anon = await request(base, "/measurements");
      assert.equal(anon.status, 401);

      const stolen = await request(base, `/measurements/${id}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(stolen.status, 403);

      const listOther = await request(
        base,
        `/measurements?memberId=${String(meB.body.id)}`,
        { headers: { Authorization: `Bearer ${tokenA}` } },
      );
      assert.equal(listOther.status, 403);

      const writeOther = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(tokenB),
        body: JSON.stringify({
          memberId: String(created.body.memberId),
          weightKg: 90,
        }),
      });
      assert.equal(writeOther.status, 403);

      const patchOther = await request(base, `/measurements/${id}`, {
        method: "PATCH",
        headers: authHeader(tokenB),
        body: JSON.stringify({ weightKg: 90 }),
      });
      assert.equal(patchOther.status, 403);
    });
  });

  it("atanan antrenör okur, yazamaz; admin yazar", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await registerAndVerify(base, mailer, "koc@example.test");
      await registerAndVerify(base, mailer, "uye@example.test");
      await makeRole(db, "admin@example.test", "ADMIN");
      await makeRole(db, "koc@example.test", "COACH");
      const adminToken = await login(base, "admin@example.test");
      const coachToken = await login(base, "koc@example.test");
      const memberToken = await login(base, "uye@example.test");
      const coachMe = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${coachToken}` },
      });
      const memberMe = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      const assigned = await request(base, "/admin/assignments", {
        method: "POST",
        headers: authHeader(adminToken),
        body: JSON.stringify({
          coachId: coachMe.body.id,
          memberId: memberMe.body.id,
        }),
      });
      assert.equal(assigned.status, 201);

      const created = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(memberToken),
        body: JSON.stringify({ weightKg: 75.2 }),
      });
      assert.equal(created.status, 201);

      const coachList = await request(
        base,
        `/measurements?memberId=${String(memberMe.body.id)}`,
        { headers: { Authorization: `Bearer ${coachToken}` } },
      );
      assert.equal(coachList.status, 200);
      assert.equal((coachList.body.items as Json[]).length, 1);

      const coachWrite = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          memberId: memberMe.body.id,
          weightKg: 74,
        }),
      });
      assert.equal(coachWrite.status, 403);

      const adminWrite = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(adminToken),
        body: JSON.stringify({
          memberId: memberMe.body.id,
          weightKg: 74.1,
        }),
      });
      assert.equal(adminWrite.status, 201);
    });
  });

  it("tarih aralığı ve bel filtresi ile geçmişi keser", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          weightKg: 70,
          recordedAt: "2026-01-10T08:00:00.000Z",
        }),
      });
      await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          weightKg: 71,
          waistCm: 82,
          recordedAt: "2026-06-10T08:00:00.000Z",
        }),
      });
      const ranged = await request(
        base,
        "/measurements?from=2026-06-01&to=2026-06-30",
        { headers: { Authorization: `Bearer ${token}` } },
      );
      assert.equal(ranged.status, 200);
      assert.equal((ranged.body.items as Json[]).length, 1);
      const waist = await request(base, "/measurements?waist=yes", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((waist.body.items as Json[]).length, 1);
    });
  });

  it("ölçüm sayfasını sunar", async () => {
    await withServer(async (base) => {
      const page = await fetch(`${base}/olcumler`);
      const html = await page.text();
      assert.equal(page.status, 200);
      assert.equal(html.includes("Ölçüm"), true);
    });
  });
});
