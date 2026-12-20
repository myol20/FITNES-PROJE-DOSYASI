import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTestApp } from "./app.ts";
import { MemoryMailer } from "./auth/mailer.ts";
import { istanbulIsoWeekday } from "./workouts/cursor.ts";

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
): Promise<{ status: number; body: Json; cookie: string | null }> {
  const response = await fetch(base + path, init);
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? ((await response.json()) as Json)
    : {};
  return {
    status: response.status,
    body,
    cookie: response.headers.get("set-cookie"),
  };
}

function tokenFromMail(mailer: MemoryMailer): string {
  const last = mailer.sent.at(-1);
  assert.ok(last);
  const match = last.text.match(/token=([^&\s]+)/);
  assert.ok(match?.[1]);
  return decodeURIComponent(match[1]);
}

function cookieValue(header: string | null): string {
  if (!header) {
    return "";
  }
  return header.split(";")[0] ?? "";
}

function authHeader(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

describe("kritik akış e2e", () => {
  it("kayıt, ölçüm, plan, seans, beslenme ve çıkışı tamamlar", async () => {
    await withServer(async (base, mailer, db) => {
      for (const path of [
        "/giris",
        "/kayit",
        "/bugun",
        "/olcumler",
        "/beslenme",
        "/plan",
      ]) {
        const page = await fetch(base + path);
        assert.equal(page.status, 200);
        const html = await page.text();
        assert.equal(html.includes('lang="tr"'), true);
      }

      const registered = await request(base, "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "e2e@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(registered.status, 201);
      const verified = await request(base, "/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenFromMail(mailer) }),
      });
      assert.equal(verified.status, 200);

      const login = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "e2e@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(login.status, 200);
      const token = String(login.body.accessToken);
      const refreshCookie = cookieValue(login.cookie);

      const measured = await request(base, "/measurements", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ weightKg: 73.1, waistCm: 81 }),
      });
      assert.equal(measured.status, 201);

      await request(base, "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin-e2e@example.test",
          password: "GucluParola1",
        }),
      });
      await request(base, "/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenFromMail(mailer) }),
      });
      await request(base, "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "coach-e2e@example.test",
          password: "GucluParola1",
        }),
      });
      await request(base, "/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenFromMail(mailer) }),
      });
      await db.query(`UPDATE "User" SET "role" = $2 WHERE "email" = $1`, [
        "admin-e2e@example.test",
        "ADMIN",
      ]);
      await db.query(`UPDATE "User" SET "role" = $2 WHERE "email" = $1`, [
        "coach-e2e@example.test",
        "COACH",
      ]);

      const adminLogin = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin-e2e@example.test",
          password: "GucluParola1",
        }),
      });
      const coachLogin = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "coach-e2e@example.test",
          password: "GucluParola1",
        }),
      });
      const adminToken = String(adminLogin.body.accessToken);
      const coachToken = String(coachLogin.body.accessToken);
      const me = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const coachMe = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${coachToken}` },
      });
      const memberId = String(me.body.id);
      const coachId = String(coachMe.body.id);

      const exercise = await request(base, "/exercises", {
        method: "POST",
        headers: authHeader(adminToken),
        body: JSON.stringify({
          name: "E2E squat",
          muscleGroup: "legs",
          equipment: "barbell",
        }),
      });
      assert.equal(exercise.status, 201);

      await db.query(
        `INSERT INTO "CoachAssignment" ("id", "coachId", "memberId")
         VALUES ($1, $2, $3)`,
        ["55555555-5555-4555-8555-555555555555", coachId, memberId],
      );

      const plan = await request(base, "/plans", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          memberId,
          title: "E2E plan",
          items: [
            {
              dayOfWeek: istanbulIsoWeekday(),
              exerciseId: String(exercise.body.id),
              targetSets: 1,
              targetReps: 5,
              sortOrder: 1,
            },
          ],
        }),
      });
      assert.equal(plan.status, 201);

      const today = await request(base, "/plans/today", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(today.status, 200);
      assert.equal((today.body.items as Json[]).length, 1);

      const started = await request(base, "/sessions", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({}),
      });
      assert.equal(started.status, 201);
      const sessionId = String(started.body.id);
      const setSaved = await request(base, `/sessions/${sessionId}/sets`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          exerciseId: String(exercise.body.id),
          setIndex: 1,
          weightKg: 80,
          reps: 5,
        }),
      });
      assert.equal(setSaved.status, 200);
      const finished = await request(base, `/sessions/${sessionId}/finish`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({}),
      });
      assert.equal(finished.status, 200);

      const food = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          name: "Yulaf",
          amount: 80,
          amountUnit: "g",
          energyKcal: 300,
          proteinG: 10,
          carbG: 50,
          fatG: 6,
        }),
      });
      assert.equal(food.status, 201);

      const logout = await request(base, "/auth/logout", {
        method: "POST",
        headers: {
          Cookie: refreshCookie,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      assert.equal(logout.status, 200);
      const refresh = await request(base, "/auth/refresh", {
        method: "POST",
        headers: {
          Cookie: refreshCookie,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      assert.equal(refresh.status, 401);
    });
  });
});
