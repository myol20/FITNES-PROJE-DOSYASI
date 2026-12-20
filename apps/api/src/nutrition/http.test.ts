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

const sample = {
  name: "Yoğurt",
  amount: 150,
  amountUnit: "g",
  energyKcal: 90,
  proteinG: 8,
  carbG: 10,
  fatG: 3,
};

describe("nutrition http", () => {
  it("kayıt ekler, günlük toplamı hesaplar, düzenler ve siler", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const created = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          ...sample,
          loggedAt: "2026-06-15T10:00:00.000Z",
        }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.cache, "no-store");
      const id = String(created.body.id);

      const day = await request(base, "/nutrition/day?date=2026-06-15", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(day.status, 200);
      const totals = day.body.totals as Json;
      assert.equal(totals.energyKcal, 90);
      assert.equal(totals.proteinG, 8);
      assert.equal(totals.entryCount, 1);

      const patched = await request(base, `/nutrition/${id}`, {
        method: "PATCH",
        headers: authHeader(token),
        body: JSON.stringify({ energyKcal: 95, name: "Süzme yoğurt" }),
      });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.energyKcal, 95);

      const after = await request(base, "/nutrition/day?date=2026-06-15", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((after.body.totals as Json).energyKcal, 95);

      const removed = await request(base, `/nutrition/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(removed.status, 200);
      const empty = await request(base, "/nutrition/day?date=2026-06-15", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((empty.body.totals as Json).entryCount, 0);
      assert.equal((empty.body.totals as Json).energyKcal, 0);
      assert.equal((empty.body.entries as Json[]).length, 0);
    });
  });

  it("eksik makro ve boş gün ekranı bozmaz; tahmin uyarısı verir", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const empty = await request(base, "/nutrition/day?date=2026-01-01", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(empty.status, 200);
      assert.equal((empty.body.totals as Json).entryCount, 0);
      assert.equal(empty.body.estimateWarning, null);

      const created = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          name: "Tahmini öğün",
          amount: 1,
          amountUnit: "serving",
          energyKcal: 500,
          source: "estimate",
          loggedAt: "2026-06-15T10:00:00.000Z",
        }),
      });
      assert.equal(created.status, 201);
      const day = await request(base, "/nutrition/day?date=2026-06-15", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(typeof day.body.estimateWarning, "string");
      assert.equal(typeof day.body.incompleteWarning, "string");
      assert.equal((day.body.totals as Json).macrosIncomplete, true);
    });
  });

  it("İstanbul gece yarısı gün değişimini ve kJ gösterimini uygular", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const created = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          ...sample,
          loggedAt: "2026-06-15T21:30:00.000Z",
        }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.localDate, "2026-06-16");

      const previous = await request(base, "/nutrition/day?date=2026-06-15", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((previous.body.totals as Json).entryCount, 0);
      const next = await request(base, "/nutrition/day?date=2026-06-16", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((next.body.totals as Json).entryCount, 1);

      const prefs = await request(base, "/nutrition/preferences", {
        method: "PATCH",
        headers: authHeader(token),
        body: JSON.stringify({
          calorieGoalKcal: 2000,
          proteinGoalG: 120,
          carbGoalG: 200,
          fatGoalG: 60,
          energyUnit: "kj",
          massUnit: "g",
          timeZone: "UTC",
          reminderEnabled: false,
          reminderHour: 20,
        }),
      });
      assert.equal(prefs.status, 200);
      const utcDay = await request(base, "/nutrition/day?date=2026-06-15", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal((utcDay.body.totals as Json).entryCount, 1);
      assert.equal((utcDay.body.display as Json).energyUnit, "kj");
      assert.equal((utcDay.body.display as Json).energy, 377);
    });
  });

  it("hızlı ekleme, geçersiz girdi, gelecek tarih ve limiti reddeder", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const quick = await request(base, "/nutrition/quick", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ preset: "water" }),
      });
      assert.equal(quick.status, 201);
      assert.equal(quick.body.name, "Su");

      const bad = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ ...sample, amount: 0 }),
      });
      assert.equal(bad.status, 400);
      const future = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({
          ...sample,
          loggedAt: "2099-01-01T00:00:00.000Z",
        }),
      });
      assert.equal(future.status, 400);
      const limit = await request(base, "/nutrition?limit=80", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(limit.status, 400);
    });
  });

  it("başkasının kaydını ve anonim isteği reddeder", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");
      const created = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify(sample),
      });
      assert.equal(created.status, 201);
      const id = String(created.body.id);
      const meB = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${tokenB}` },
      });

      const anon = await request(base, "/nutrition/day");
      assert.equal(anon.status, 401);

      const stolen = await request(base, `/nutrition/${id}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(stolen.status, 403);

      const listOther = await request(
        base,
        `/nutrition/day?memberId=${String(meB.body.id)}`,
        { headers: { Authorization: `Bearer ${tokenA}` } },
      );
      assert.equal(listOther.status, 403);

      const writeOther = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(tokenB),
        body: JSON.stringify({
          ...sample,
          memberId: String(created.body.memberId),
        }),
      });
      assert.equal(writeOther.status, 403);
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

      const created = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(memberToken),
        body: JSON.stringify(sample),
      });
      assert.equal(created.status, 201);

      const coachDay = await request(
        base,
        `/nutrition/day?memberId=${String(memberMe.body.id)}`,
        { headers: { Authorization: `Bearer ${coachToken}` } },
      );
      assert.equal(coachDay.status, 200);

      const coachWrite = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(coachToken),
        body: JSON.stringify({
          ...sample,
          memberId: memberMe.body.id,
        }),
      });
      assert.equal(coachWrite.status, 403);

      const adminWrite = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(adminToken),
        body: JSON.stringify({
          ...sample,
          memberId: memberMe.body.id,
        }),
      });
      assert.equal(adminWrite.status, 201);
    });
  });

  it("hatırlatma saati gelince boş günde uyarı verir", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const prefs = await request(base, "/nutrition/preferences", {
        method: "PATCH",
        headers: authHeader(token),
        body: JSON.stringify({
          calorieGoalKcal: null,
          proteinGoalG: null,
          carbGoalG: null,
          fatGoalG: null,
          energyUnit: "kcal",
          massUnit: "g",
          timeZone: "Europe/Istanbul",
          reminderEnabled: true,
          reminderHour: 0,
        }),
      });
      assert.equal(prefs.status, 200);
      const day = await request(base, "/nutrition/day", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(day.status, 200);
      assert.equal(day.body.reminderDue, true);
    });
  });

  it("beslenme sayfasını sunar", async () => {
    await withServer(async (base) => {
      const page = await fetch(`${base}/beslenme`);
      const html = await page.text();
      assert.equal(page.status, 200);
      assert.equal(html.includes("Beslenme"), true);
    });
  });
});
