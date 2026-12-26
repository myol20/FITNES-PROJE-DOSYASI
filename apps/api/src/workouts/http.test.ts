import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTestApp } from "../app.ts";
import { MemoryMailer } from "../auth/mailer.ts";
import { istanbulIsoWeekday } from "./cursor.ts";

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

describe("workout http", () => {
  it("katalog, plan, seans, geçmiş ve rekor uçtan uca çalışır", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await registerAndVerify(base, mailer, "coach@example.test");
      await registerAndVerify(base, mailer, "uye@example.test");
      await makeRole(db, "admin@example.test", "ADMIN");
      await makeRole(db, "coach@example.test", "COACH");
      const adminToken = await login(base, "admin@example.test");
      const coachToken = await login(base, "coach@example.test");
      const memberToken = await login(base, "uye@example.test");
      const coachId = await userId(base, coachToken);
      const memberId = await userId(base, memberToken);

      const createdEx = await request(base, "/exercises", {
        method: "POST",
        headers: authHeader(adminToken),
        body: JSON.stringify({
          name: "Bench press",
          muscleGroup: "chest",
          equipment: "barbell",
        }),
      });
      assert.equal(createdEx.status, 201);
      const exerciseId = String(createdEx.body.id);

      const listed = await request(base, "/exercises?limit=20", {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      assert.equal(listed.status, 200);
      assert.equal(listed.cache, "private, max-age=30");
      assert.equal((listed.body.items as Json[]).length, 1);

      await db.query(
        `INSERT INTO "CoachAssignment" ("id", "coachId", "memberId")
         VALUES ($1, $2, $3)`,
        ["44444444-4444-4444-4444-444444444444", coachId, memberId],
      );

      const day = istanbulIsoWeekday();
      const plan = await request(base, "/plans", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          memberId,
          title: "Üst vücut",
          items: [
            {
              dayOfWeek: day,
              exerciseId,
              targetSets: 2,
              targetReps: 8,
              sortOrder: 1,
            },
          ],
        }),
      });
      assert.equal(plan.status, 201);

      const today = await request(base, "/plans/today", {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      assert.equal(today.status, 200);
      assert.equal((today.body.items as Json[]).length, 1);

      const started = await request(base, "/sessions", {
        method: "POST",
        headers: authHeader(memberToken),
        body: JSON.stringify({}),
      });
      assert.equal(started.status, 201);
      const sessionId = String(started.body.id);
      assert.equal(started.body.plannedSets, 2);

      const setSaved = await request(base, `/sessions/${sessionId}/sets`, {
        method: "POST",
        headers: authHeader(memberToken),
        body: JSON.stringify({
          exerciseId,
          setIndex: 1,
          weightKg: 60,
          reps: 8,
        }),
      });
      assert.equal(setSaved.status, 200);
      assert.equal(setSaved.body.completedSets, 1);

      const finished = await request(base, `/sessions/${sessionId}/finish`, {
        method: "POST",
        headers: authHeader(memberToken),
        body: JSON.stringify({}),
      });
      assert.equal(finished.status, 200);
      assert.ok(finished.body.finishedAt);

      const summary = await request(base, "/sessions/summary", {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      assert.equal(summary.status, 200);
      assert.equal(summary.body.sessionCount, 1);
      const records = summary.body.records as Json[];
      assert.equal(records[0]?.maxWeightKg, 60);

      const history = await request(base, "/sessions?limit=20", {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      assert.equal((history.body.items as Json[]).length, 1);

      const page = await fetch(base + "/bugun");
      assert.equal(page.status, 200);
    });
  });

  it("geçersiz katalog, set ve limiti reddeder", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await makeRole(db, "admin@example.test", "ADMIN");
      const token = await login(base, "admin@example.test");
      const bad = await request(base, "/exercises", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          name: "X",
          muscleGroup: "chest",
          equipment: "barbell",
        }),
      });
      assert.equal(bad.status, 400);
      const limit = await request(base, "/exercises?limit=80", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(limit.status, 400);
      const started = await request(base, "/sessions", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({}),
      });
      assert.equal(started.status, 201);
      const badSet = await request(
        base,
        `/sessions/${String(started.body.id)}/sets`,
        {
          method: "POST",
          headers: authHeader(token),
          body: JSON.stringify({
            exerciseId: "77777777-7777-4777-8777-777777777777",
            setIndex: 1,
            weightKg: -1,
            reps: 8,
          }),
        },
      );
      assert.equal(badSet.status, 400);
    });
  });

  it("yetkisiz, yanlış rol ve IDOR isteklerini reddeder", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      await registerAndVerify(base, mailer, "coach@example.test");
      await makeRole(db, "coach@example.test", "COACH");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");
      const coachToken = await login(base, "coach@example.test");
      const memberA = await userId(base, tokenA);

      const anon = await request(base, "/exercises");
      assert.equal(anon.status, 401);

      const memberWrite = await request(base, "/exercises", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          name: "Squat",
          muscleGroup: "legs",
          equipment: "barbell",
        }),
      });
      assert.equal(memberWrite.status, 403);

      const started = await request(base, "/sessions", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({}),
      });
      assert.equal(started.status, 201);
      const stolen = await request(
        base,
        `/sessions/${String(started.body.id)}`,
        {
          headers: { Authorization: `Bearer ${tokenB}` },
        },
      );
      assert.equal(stolen.status, 403);

      const otherPlan = await request(base, `/plans?memberId=${memberA}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(otherPlan.status, 403);

      const coachWrite = await request(base, "/plans", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          memberId: memberA,
          title: "Kaçak plan",
          items: [
            {
              dayOfWeek: 1,
              exerciseId: "77777777-7777-4777-8777-777777777777",
              targetSets: 3,
              targetReps: 8,
              sortOrder: 1,
            },
          ],
        }),
      });
      assert.equal(coachWrite.status, 403);

      const coachSet = await request(
        base,
        `/sessions/${String(started.body.id)}/sets`,
        {
          method: "POST",
          headers: authHeader(coachToken),
          body: JSON.stringify({
            exerciseId: "77777777-7777-4777-8777-777777777777",
            setIndex: 1,
            weightKg: 40,
            reps: 8,
          }),
        },
      );
      assert.equal(coachSet.status, 403);
    });
  });

  it("antrenör üye ekler, listeler ve üye oluşturmayı reddeder", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "coach@example.test");
      await registerAndVerify(base, mailer, "uye@example.test");
      await makeRole(db, "coach@example.test", "COACH");
      const coachToken = await login(base, "coach@example.test");
      const memberToken = await login(base, "uye@example.test");

      const denied = await request(base, "/workouts/members", {
        method: "POST",
        headers: authHeader(memberToken),
        body: JSON.stringify({
          email: "kacak@example.test",
          password: "GucluParola1",
          displayName: "Kaçak",
        }),
      });
      assert.equal(denied.status, 403);

      const created = await request(base, "/workouts/members", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          email: "yeniuye@example.test",
          password: "GucluParola1",
          displayName: "Yeni Üye",
        }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.displayName, "Yeni Üye");
      const newId = String(created.body.id);

      const listed = await request(base, "/workouts/members", {
        headers: { Authorization: `Bearer ${coachToken}` },
      });
      assert.equal(listed.status, 200);
      const items = listed.body.items as Array<{
        id: string;
        displayName: string | null;
        activeSessionId: string | null;
      }>;
      assert.equal(
        items.some(
          (item) => item.id === newId && item.displayName === "Yeni Üye",
        ),
        true,
      );

      const newToken = await login(base, "yeniuye@example.test");
      const started = await request(base, "/sessions", {
        method: "POST",
        headers: authHeader(newToken),
        body: JSON.stringify({}),
      });
      assert.equal(started.status, 201);

      const afterStart = await request(base, "/workouts/members", {
        headers: { Authorization: `Bearer ${coachToken}` },
      });
      const active = (
        afterStart.body.items as Array<{
          id: string;
          activeSessionId: string | null;
        }>
      ).find((item) => item.id === newId);
      assert.equal(active?.activeSessionId, String(started.body.id));

      const duplicate = await request(base, "/workouts/members", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          email: "yeniuye@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(duplicate.status, 409);
    });
  });
});
