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

describe("admin http", () => {
  it("admin kullanıcı ekler, arar, sayfalar ve audit yazar", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await makeAdmin(db, "admin@example.test");
      const token = await login(base, "admin@example.test");
      const created = await request(base, "/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "GucluParola1",
          displayName: "Uye Bir",
          role: "MEMBER",
        }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.email, "uye@example.test");

      const listed = await request(base, "/admin/users?q=uye&limit=1", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(listed.status, 200);
      const items = listed.body.items as Json[];
      assert.equal(items.length, 1);
      assert.equal(
        typeof listed.body.nextCursor === "string" ||
          listed.body.nextCursor === null,
        true,
      );

      const audit = await request(base, "/admin/audit", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(audit.status, 200);
      const events = audit.body.items as Array<{ action: string }>;
      assert.equal(
        events.some((item) => item.action === "user.create"),
        true,
      );
      assert.equal(
        JSON.stringify(audit.body).includes("uye@example.test"),
        false,
      );
    });
  });

  it("cursor ile ikinci sayfayı getirir", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await makeAdmin(db, "admin@example.test");
      const token = await login(base, "admin@example.test");
      for (const email of ["a@example.test", "b@example.test"]) {
        const created = await request(base, "/admin/users", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email,
            password: "GucluParola1",
            role: "MEMBER",
          }),
        });
        assert.equal(created.status, 201);
      }
      const first = await request(
        base,
        "/admin/users?limit=1&sort=email&order=asc",
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      assert.equal(first.status, 200);
      assert.equal(typeof first.body.nextCursor, "string");
      const second = await request(
        base,
        `/admin/users?limit=1&sort=email&order=asc&cursor=${encodeURIComponent(String(first.body.nextCursor))}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      assert.equal(second.status, 200);
      const firstItems = first.body.items as Json[];
      const secondItems = second.body.items as Json[];
      assert.equal(firstItems[0]?.id === secondItems[0]?.id, false);
    });
  });

  it("üye ve anonim admin uçlarını reddeder", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const token = await login(base, "uye@example.test");
      const anon = await request(base, "/admin/users");
      assert.equal(anon.status, 401);
      const member = await request(base, "/admin/users", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(member.status, 403);
      const settings = await request(base, "/admin/settings", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(settings.status, 403);
      const audit = await request(base, "/admin/audit", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(audit.status, 403);
    });
  });

  it("rol değiştirir, hesabı kapatır ve kendi hesabını korur", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await registerAndVerify(base, mailer, "uye@example.test");
      await makeAdmin(db, "admin@example.test");
      const token = await login(base, "admin@example.test");
      const me = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const memberLogin = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "GucluParola1",
        }),
      });
      const member = memberLogin.body.user as Json;
      const promoted = await request(
        base,
        `/admin/users/${String(member.id)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ role: "COACH" }),
        },
      );
      assert.equal(promoted.status, 200);
      assert.equal(promoted.body.role, "COACH");

      const selfClose = await request(
        base,
        `/admin/users/${String(me.body.id)}/close`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: "{}",
        },
      );
      assert.equal(selfClose.status, 400);

      const closed = await request(
        base,
        `/admin/users/${String(member.id)}/close`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: "{}",
        },
      );
      assert.equal(closed.status, 200);
      const closedLogin = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(closedLogin.status, 401);
    });
  });

  it("antrenör atar, ayar günceller ve geçersiz girdiyi reddeder", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await makeAdmin(db, "admin@example.test");
      const token = await login(base, "admin@example.test");
      const coach = await request(base, "/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "koc@example.test",
          password: "GucluParola1",
          role: "COACH",
        }),
      });
      const member = await request(base, "/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "uye2@example.test",
          password: "GucluParola1",
          role: "MEMBER",
        }),
      });
      const assigned = await request(base, "/admin/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          coachId: coach.body.id,
          memberId: member.body.id,
        }),
      });
      assert.equal(assigned.status, 201);

      const settings = await request(base, "/admin/settings", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          studioName: "Demo Studio",
          allowPublicRegister: false,
        }),
      });
      assert.equal(settings.status, 200);
      assert.equal(settings.body.studioName, "Demo Studio");

      const blocked = await request(base, "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "yeni@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(blocked.status, 403);

      const invalid = await request(base, "/admin/users?limit=80", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(invalid.status, 400);

      const shortPassword = await request(base, "/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "kisa@example.test",
          password: "kisa",
        }),
      });
      assert.equal(shortPassword.status, 400);
    });
  });

  it("yönetim sayfalarını sunar", async () => {
    await withServer(async (base) => {
      const page = await fetch(`${base}/yonetim`);
      const html = await page.text();
      assert.equal(page.status, 200);
      assert.equal(html.includes("Kullanıcılar"), true);
      const audit = await fetch(`${base}/yonetim/audit`);
      assert.equal(audit.status, 200);
    });
  });
});
