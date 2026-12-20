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
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? ((await response.json()) as Json)
    : {};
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

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

describe("social http", () => {
  it("varsayılan özel paylaşır, rıza ve gizliliği uygular", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");

      const denied = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          body: "Stüdyoya merhaba",
          visibility: "members",
        }),
      });
      assert.equal(denied.status, 400);

      const noConsent = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          body: "Stüdyoya merhaba",
          visibility: "members",
          consent: true,
        }),
      });
      assert.equal(noConsent.status, 403);

      const created = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({ body: "Sadece bana kalsın" }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.visibility, "private");
      assert.equal(created.cache, "no-store");

      const hidden = await request(
        base,
        `/social/posts/${String(created.body.id)}`,
        {
          headers: { Authorization: `Bearer ${tokenB}` },
        },
      );
      assert.equal(hidden.status, 404);

      const consent = await request(base, "/social/preferences", {
        method: "PATCH",
        headers: authHeader(tokenA),
        body: JSON.stringify({ shareConsent: true }),
      });
      assert.equal(consent.status, 200);

      const shared = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          body: "Stüdyoya merhaba",
          visibility: "members",
          consent: true,
        }),
      });
      assert.equal(shared.status, 201);

      const feedB = await request(base, "/social/feed", {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(feedB.status, 200);
      const items = feedB.body.items as Json[];
      assert.equal(
        items.some((item) => item.id === shared.body.id),
        true,
      );
      assert.equal(
        items.some((item) => item.id === created.body.id),
        false,
      );
    });
  });

  it("beğeni, yorum, düzenleme, silme ve raporu işler", async () => {
    await withServer(async (base, mailer, db) => {
      await registerAndVerify(base, mailer, "admin@example.test");
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      await makeRole(db, "admin@example.test", "ADMIN");
      const adminToken = await login(base, "admin@example.test");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");
      await request(base, "/social/preferences", {
        method: "PATCH",
        headers: authHeader(tokenA),
        body: JSON.stringify({ shareConsent: true }),
      });
      const created = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          body: "Paylaşım metni",
          visibility: "members",
          consent: true,
        }),
      });
      const postId = String(created.body.id);

      const liked = await request(base, `/social/posts/${postId}/like`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(liked.status, 200);
      assert.equal(liked.body.likeCount, 1);
      const likedAgain = await request(base, `/social/posts/${postId}/like`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(likedAgain.body.likeCount, 1);

      const comment = await request(base, `/social/posts/${postId}/comments`, {
        method: "POST",
        headers: authHeader(tokenB),
        body: JSON.stringify({ body: "Tebrikler" }),
      });
      assert.equal(comment.status, 201);

      const edited = await request(base, `/social/posts/${postId}`, {
        method: "PATCH",
        headers: authHeader(tokenA),
        body: JSON.stringify({ body: "Güncellenmiş metin" }),
      });
      assert.equal(edited.status, 200);
      assert.equal(edited.body.body, "Güncellenmiş metin");

      const stolen = await request(base, `/social/posts/${postId}`, {
        method: "PATCH",
        headers: authHeader(tokenB),
        body: JSON.stringify({ body: "Başkasının metni" }),
      });
      assert.equal(stolen.status, 403);

      const reported = await request(base, "/social/reports", {
        method: "POST",
        headers: authHeader(tokenB),
        body: JSON.stringify({
          targetType: "post",
          targetId: postId,
          reason: "spam",
        }),
      });
      assert.equal(reported.status, 201);
      const reportedAgain = await request(base, "/social/reports", {
        method: "POST",
        headers: authHeader(tokenB),
        body: JSON.stringify({
          targetType: "post",
          targetId: postId,
          reason: "spam",
        }),
      });
      assert.equal(reportedAgain.status, 200);

      const queue = await request(base, "/admin/moderation", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(queue.status, 200);
      const reports = queue.body.items as Json[];
      assert.equal(reports.length >= 1, true);
      const resolved = await request(
        base,
        `/admin/moderation/${String(reports[0]?.id)}`,
        {
          method: "POST",
          headers: authHeader(adminToken),
          body: JSON.stringify({ action: "hide" }),
        },
      );
      assert.equal(resolved.status, 200);

      const memberQueue = await request(base, "/admin/moderation", {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(memberQueue.status, 403);

      const notes = await request(base, "/social/notifications", {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(notes.status, 200);
      assert.equal((notes.body.unreadCount as number) >= 1, true);

      const deleted = await request(base, `/social/posts/${postId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(deleted.status, 200);
    });
  });

  it("yetkisiz medyayı, sahte türü ve spam paylaşımı sınırlar", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");

      const uploaded = await fetch(`${base}/social/media`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenA}`,
          "Content-Type": "image/jpeg",
        },
        body: jpeg,
      });
      assert.equal(uploaded.status, 201);
      const media = (await uploaded.json()) as Json;

      const stolen = await fetch(`${base}/social/media/${String(media.id)}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(stolen.status, 403);

      const anon = await fetch(`${base}/social/media/${String(media.id)}`);
      assert.equal(anon.status, 401);

      const fake = await fetch(`${base}/social/media`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenA}`,
          "Content-Type": "image/jpeg",
        },
        body: Buffer.from("not-an-image"),
      });
      assert.equal(fake.status, 400);

      const key = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      const first = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          body: "Tekrarlanan istek",
          idempotencyKey: key,
        }),
      });
      const second = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          body: "Tekrarlanan istek",
          idempotencyKey: key,
        }),
      });
      assert.equal(first.status, 201);
      assert.equal(second.status, 200);
      assert.equal(second.body.id, first.body.id);

      let limited = 0;
      for (let i = 0; i < 12; i += 1) {
        const posted = await request(base, "/social/posts", {
          method: "POST",
          headers: authHeader(tokenA),
          body: JSON.stringify({ body: `Spam denemesi ${i}` }),
        });
        if (posted.status === 429) {
          limited += 1;
        }
      }
      assert.equal(limited >= 1, true);
    });
  });

  it("rozeti bir kez verir ve engellenen içeriği gizler", async () => {
    await withServer(async (base, mailer) => {
      await registerAndVerify(base, mailer, "a@example.test");
      await registerAndVerify(base, mailer, "b@example.test");
      const tokenA = await login(base, "a@example.test");
      const tokenB = await login(base, "b@example.test");
      const meB = await request(base, "/auth/me", {
        headers: { Authorization: `Bearer ${tokenB}` },
      });

      const food = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          name: "Yoğurt",
          amount: 150,
          amountUnit: "g",
          energyKcal: 90,
        }),
      });
      assert.equal(food.status, 201);
      const again = await request(base, "/nutrition", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({
          name: "Elma",
          amount: 100,
          amountUnit: "g",
          energyKcal: 50,
        }),
      });
      assert.equal(again.status, 201);
      const prefs = await request(base, "/social/preferences", {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      const badges = prefs.body.badges as string[];
      assert.equal(
        badges.filter((item) => item === "İlk beslenme kaydı").length,
        1,
      );

      await request(base, "/social/preferences", {
        method: "PATCH",
        headers: authHeader(tokenB),
        body: JSON.stringify({ shareConsent: true }),
      });
      const post = await request(base, "/social/posts", {
        method: "POST",
        headers: authHeader(tokenB),
        body: JSON.stringify({
          body: "Görünür paylaşım",
          visibility: "members",
          consent: true,
        }),
      });
      assert.equal(post.status, 201);
      const blocked = await request(base, "/social/blocks", {
        method: "POST",
        headers: authHeader(tokenA),
        body: JSON.stringify({ userId: meB.body.id }),
      });
      assert.equal(blocked.status, 200);
      const feed = await request(base, "/social/feed", {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      const items = feed.body.items as Json[];
      assert.equal(
        items.some((item) => item.id === post.body.id),
        false,
      );
    });
  });

  it("akış ve bildirim sayfalarını sunar", async () => {
    await withServer(async (base) => {
      const feed = await fetch(`${base}/akis`);
      const notes = await fetch(`${base}/bildirimler`);
      assert.equal(feed.status, 200);
      assert.equal((await feed.text()).includes("Akış"), true);
      assert.equal(notes.status, 200);
    });
  });
});
