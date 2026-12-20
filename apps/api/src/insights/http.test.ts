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

async function userId(base: string, token: string): Promise<string> {
  const me = await request(base, "/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  return String(me.body.id);
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

describe("insight http", () => {
  it("yetersiz veriyi söyler, eğilim üretir, geri bildirimi uygular", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");

      const empty = await request(base, "/insights", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(empty.status, 200);
      assert.equal(empty.cache, "no-store");
      assert.equal(empty.body.insufficient, true);
      assert.equal(String(empty.body.disclaimer).includes("tıbbi"), true);
      const emptyCards = empty.body.cards as Json[];
      const emptyWeight = emptyCards.find(
        (item) => item.key === "weight-trend",
      );
      assert.equal(emptyWeight?.status, "insufficient");

      await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          weightKg: 74,
          recordedAt: daysAgoIso(14),
        }),
      });
      const single = await request(base, "/insights", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const singleWeight = (single.body.cards as Json[]).find(
        (item) => item.key === "weight-trend",
      );
      assert.equal(singleWeight?.status, "insufficient");
      assert.equal(String(singleWeight?.summary).includes("Tek kayıt"), true);

      await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          weightKg: 73.2,
          recordedAt: daysAgoIso(7),
        }),
      });
      await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          weightKg: 72.4,
          recordedAt: daysAgoIso(0),
        }),
      });
      const ready = await request(base, "/insights", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const weight = (ready.body.cards as Json[]).find(
        (item) => item.key === "weight-trend",
      );
      assert.equal(weight?.status, "ready");
      assert.equal(String(weight?.rationale).length > 10, true);
      assert.equal(String(weight?.summary).includes("eğilimdir"), true);

      const cached = await request(base, "/insights", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(cached.body.cached, true);

      const prefs = await request(base, "/insights/preferences", {
        method: "PATCH",
        headers: authHeader(token),
        body: JSON.stringify({
          hideBodyInsights: true,
          maxSessionsPerWeek: 3,
          excludedEquipment: ["barbell"],
        }),
      });
      assert.equal(prefs.status, 200);
      const hidden = await request(base, "/insights", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(
        (hidden.body.cards as Json[]).some(
          (item) => item.key === "weight-trend",
        ),
        false,
      );

      const feedback = await request(base, "/insights/feedback", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          key: "rec-need-plan",
          decision: "rejected",
        }),
      });
      assert.equal(feedback.status, 200);
      const after = await request(base, "/insights", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(
        (after.body.cards as Json[]).some(
          (item) => item.key === "rec-need-plan",
        ),
        false,
      );
    });
  });

  it("geçersiz geri bildirimi reddeder, anonim ve IDOR kapatır", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      await registerAndVerify(base, mailer, "coach@example.test");
      await makeRole(db, "coach@example.test", "COACH");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");
      const coachToken = await login(base, "coach@example.test");
      const idA = await userId(base, tokenA);

      const anon = await request(base, "/insights");
      assert.equal(anon.status, 401);

      const bad = await request(base, "/insights/feedback", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({ key: "hack", decision: "accepted" }),
      });
      assert.equal(bad.status, 400);

      const idor = await request(base, `/insights?memberId=${idA}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(idor.status, 403);

      const coachDenied = await request(base, `/insights?memberId=${idA}`, {
        headers: { Authorization: `Bearer ${coachToken}` },
      });
      assert.equal(coachDenied.status, 403);

      const coachWrite = await request(base, "/insights/feedback", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          key: "rec-need-plan",
          decision: "accepted",
        }),
      });
      assert.equal(coachWrite.status, 403);

      const coachPref = await request(base, "/insights/preferences", {
        method: "PATCH",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          hideBodyInsights: true,
          maxSessionsPerWeek: 2,
          excludedEquipment: [],
        }),
      });
      assert.equal(coachPref.status, 403);
    });
  });
});
