import type { IncomingMessage, ServerResponse } from "node:http";
import { SOCIAL_MEDIA_MAX_BYTES } from "../../../../packages/shared/src/social.ts";
import type { Actor } from "../auth/rbac.ts";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { SocialService } from "./service.ts";

export type SocialHttpContext = {
  auth: AuthService;
  social: SocialService;
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function applyResult<T>(res: ServerResponse, result: AuthResult<T>): void {
  if (result.ok) {
    sendJson(res, result.status, result.body);
    return;
  }
  sendJson(res, result.status, { error: result.error });
}

async function requireActor(
  req: IncomingMessage,
  res: ServerResponse,
  auth: AuthService,
): Promise<Actor | null> {
  const actor = await auth.authenticate(req.headers.authorization);
  if (!actor) {
    sendJson(res, 401, { error: "Oturum gerekli. Giriş yap." });
    return null;
  }
  return actor;
}

function queryMap(url: URL): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of url.searchParams.entries()) {
    out[key] = value;
  }
  return out;
}

async function readBinary(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > SOCIAL_MEDIA_MAX_BYTES) {
      throw new Error("payload_too_large");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export async function handleSocial(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: SocialHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  const path = url.pathname;
  const isSocial =
    path === "/social" ||
    path.startsWith("/social/") ||
    path === "/admin/moderation" ||
    path.startsWith("/admin/moderation/");
  if (!isSocial) {
    return false;
  }

  if (req.method === "GET" && path === "/social/preferences") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.getPreferences(actor));
    return true;
  }

  if (req.method === "PATCH" && path === "/social/preferences") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.social.savePreferences(actor, await readJson(req)),
    );
    return true;
  }

  if (req.method === "POST" && path === "/social/media") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    const bytes = await readBinary(req);
    const declared =
      typeof req.headers["content-type"] === "string"
        ? req.headers["content-type"].split(";")[0]?.trim()
        : undefined;
    applyResult(res, await ctx.social.uploadMedia(actor, bytes, declared));
    return true;
  }

  const mediaMatch = path.match(/^\/social\/media\/([^/]+)$/);
  if (req.method === "GET" && mediaMatch?.[1]) {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    const result = await ctx.social.readMedia(actor, mediaMatch[1]);
    if (!result.ok) {
      sendJson(res, result.status, { error: result.error });
      return true;
    }
    res.writeHead(200, {
      "Content-Type": result.body.mimeType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(result.body.bytes.length),
    });
    res.end(result.body.bytes);
    return true;
  }

  if (req.method === "GET" && path === "/social/feed") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.listFeed(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && path === "/social/posts") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.createPost(actor, await readJson(req)));
    return true;
  }

  const likeMatch = path.match(/^\/social\/posts\/([^/]+)\/like$/);
  if (likeMatch?.[1] && (req.method === "PUT" || req.method === "DELETE")) {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      req.method === "PUT"
        ? await ctx.social.likePost(actor, likeMatch[1])
        : await ctx.social.unlikePost(actor, likeMatch[1]),
    );
    return true;
  }

  const commentMatch = path.match(/^\/social\/posts\/([^/]+)\/comments$/);
  if (commentMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.social.listComments(actor, commentMatch[1], queryMap(url)),
    );
    return true;
  }
  if (commentMatch?.[1] && req.method === "POST") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.social.createComment(
        actor,
        commentMatch[1],
        await readJson(req),
      ),
    );
    return true;
  }

  const postMatch = path.match(/^\/social\/posts\/([^/]+)$/);
  if (postMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.getPost(actor, postMatch[1]));
    return true;
  }
  if (postMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.social.updatePost(actor, postMatch[1], await readJson(req)),
    );
    return true;
  }
  if (postMatch?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.deletePost(actor, postMatch[1]));
    return true;
  }

  const deleteComment = path.match(/^\/social\/comments\/([^/]+)$/);
  if (deleteComment?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.deleteComment(actor, deleteComment[1]));
    return true;
  }

  if (req.method === "POST" && path === "/social/reports") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.report(actor, await readJson(req)));
    return true;
  }

  if (req.method === "POST" && path === "/social/blocks") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.blockUser(actor, await readJson(req)));
    return true;
  }

  const blockMatch = path.match(/^\/social\/blocks\/([^/]+)$/);
  if (blockMatch?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.unblockUser(actor, blockMatch[1]));
    return true;
  }

  if (req.method === "GET" && path === "/social/notifications") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.listNotifications(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && path === "/social/notifications/read") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.markNotificationsRead(actor));
    return true;
  }

  if (req.method === "GET" && path === "/admin/moderation") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.social.listModeration(actor, queryMap(url)));
    return true;
  }

  const moderateMatch = path.match(/^\/admin\/moderation\/([^/]+)$/);
  if (moderateMatch?.[1] && req.method === "POST") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.social.resolveReport(
        actor,
        moderateMatch[1],
        await readJson(req),
      ),
    );
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
