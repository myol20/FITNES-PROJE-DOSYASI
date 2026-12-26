import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTestApp } from "../app.ts";
import { MemoryMailer } from "./mailer.ts";

type Json = Record<string, unknown>;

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

async function request(
  base: string,
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: Json; cookie: string | null }> {
  const response = await fetch(base + path, init);
  const setCookie = response.headers.get("set-cookie");
  const body = (await response.json()) as Json;
  return {
    status: response.status,
    body,
    cookie: setCookie,
  };
}

function cookieValue(header: string | null): string {
  if (!header) {
    return "";
  }
  return header.split(";")[0] ?? "";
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

describe("auth http", () => {
  it("auth.js dosyasını API sanmadan sunar", async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/auth.js`);
      const text = await response.text();
      assert.equal(response.status, 200);
      assert.equal(text.includes("toggle-password"), true);
    });
  });

  it("kayıt yanıtında geliştirmede doğrulama bağlantısı döner", async () => {
    await withServer(async (base) => {
      const registered = await request(base, "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "baglanti@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(registered.status, 201);
      assert.equal(typeof registered.body.verifyUrl, "string");
      assert.equal(
        String(registered.body.verifyUrl).includes("/dogrula?token="),
        true,
      );
    });
  });

  it("doğrulanmamış hesap girişte 403 ve yeniden gönderim bağlantısı üretir", async () => {
    await withServer(async (base) => {
      const email = "dogrulanmamis@example.test";
      await request(base, "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "GucluParola1" }),
      });
      const login = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "GucluParola1" }),
      });
      assert.equal(login.status, 403);
      const resent = await request(base, "/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      assert.equal(resent.status, 200);
      assert.equal(typeof resent.body.verifyUrl, "string");
    });
  });

  it("kayıt, doğrulama, giriş, yenileme ve çıkışı tamamlar", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const login = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(login.status, 200);
      assert.equal(typeof login.body.accessToken, "string");
      const refreshCookie = cookieValue(login.cookie);
      assert.equal(refreshCookie.startsWith("fitnes_refresh="), true);

      const me = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${String(login.body.accessToken)}` },
      });
      assert.equal(me.status, 200);

      const refreshed = await request(base, "/auth/refresh", {
        method: "POST",
        headers: { Cookie: refreshCookie, "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(refreshed.status, 200);
      const rotated = cookieValue(refreshed.cookie);
      assert.notEqual(rotated, refreshCookie);

      const reused = await request(base, "/auth/refresh", {
        method: "POST",
        headers: { Cookie: refreshCookie, "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(reused.status, 401);

      const afterReuse = await request(base, "/auth/refresh", {
        method: "POST",
        headers: { Cookie: rotated, "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(afterReuse.status, 401);

      const logout = await request(base, "/auth/logout", {
        method: "POST",
        headers: { Cookie: rotated, "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(logout.status, 200);
    });
  });

  it("yanlış parolada genel hata verir ve kullanıcı sızdırmaz", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const missing = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "yok@example.test",
          password: "GucluParola1",
        }),
      });
      const wrong = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "YanlisParola1",
        }),
      });
      assert.equal(missing.status, 401);
      assert.equal(wrong.status, 401);
      assert.equal(missing.body.error, wrong.body.error);
    });
  });

  it("yetkisiz, yanlış rol ve IDOR isteklerini reddeder", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      const loginA = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "a@example.test",
          password: "GucluParola1",
        }),
      });
      const loginB = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "b@example.test",
          password: "GucluParola1",
        }),
      });
      const tokenA = String(loginA.body.accessToken);
      const userB = loginB.body.user as Json;
      const unauth = await request(base, "/admin/ping");
      assert.equal(unauth.status, 401);
      const wrongRole = await request(base, "/admin/ping", {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(wrongRole.status, 403);
      const idor = await request(base, `/members/${String(userB.id)}/profile`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(idor.status, 403);
    });
  });

  it("refresh iptalini ve parola sıfırlamayı uygular", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "uye@example.test");
      const login = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "GucluParola1",
        }),
      });
      const cookie = cookieValue(login.cookie);
      const token = String(login.body.accessToken);
      const sessions = await request(base, "/auth/sessions", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(sessions.status, 200);
      const list = sessions.body.sessions as { id: string }[];
      assert.equal(list.length, 1);
      const revoked = await request(base, `/auth/sessions/${list[0]?.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(revoked.status, 200);
      const refresh = await request(base, "/auth/refresh", {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(refresh.status, 401);

      const forgot = await request(base, "/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "uye@example.test" }),
      });
      assert.equal(forgot.status, 200);
      const reset = await request(base, "/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: tokenFromMail(mailer),
          password: "YeniParola12",
        }),
      });
      assert.equal(reset.status, 200);
      const oldLogin = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(oldLogin.status, 401);
      const newLogin = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "uye@example.test",
          password: "YeniParola12",
        }),
      });
      assert.equal(newLogin.status, 200);
    });
  });

  it("hesabı kilitler ve tekrarlayan girişi sınırlar", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "kilit@example.test");
      for (let i = 0; i < 5; i += 1) {
        const failed = await request(base, "/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "kilit@example.test",
            password: "YanlisParola1",
          }),
        });
        assert.equal(failed.status, 401);
      }
      const locked = await request(base, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "kilit@example.test",
          password: "GucluParola1",
        }),
      });
      assert.equal(locked.status, 401);

      let lastStatus = 0;
      for (let i = 0; i < 10; i += 1) {
        const attempt = await request(base, "/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "baska@example.test",
            password: "YanlisParola1",
          }),
        });
        lastStatus = attempt.status;
      }
      assert.equal(lastStatus, 429);
    });
  });
});
