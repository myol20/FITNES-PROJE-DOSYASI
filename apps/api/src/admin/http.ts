import type { IncomingMessage, ServerResponse } from "node:http";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { Actor } from "../auth/rbac.ts";
import type { AdminService } from "./service.ts";

export type AdminHttpContext = {
  auth: AuthService;
  admin: AdminService;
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

export async function handleAdmin(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: AdminHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  if (!url.pathname.startsWith("/admin/")) {
    return false;
  }

  if (req.method === "GET" && url.pathname === "/admin/ping") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    if (actor.role !== "ADMIN") {
      sendJson(res, 403, { error: "Bu işlem için yetkin yok." });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/users") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.admin.listUsers(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/admin/users") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.admin.createUser(actor, await readJson(req)));
    return true;
  }

  const userMatch = url.pathname.match(/^\/admin\/users\/([^/]+)$/);
  if (userMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.admin.getUser(actor, userMatch[1]));
    return true;
  }
  if (userMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.admin.updateUser(actor, userMatch[1], await readJson(req)),
    );
    return true;
  }

  const closeMatch = url.pathname.match(/^\/admin\/users\/([^/]+)\/close$/);
  if (closeMatch?.[1] && req.method === "POST") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.admin.closeUser(actor, closeMatch[1]));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/admin/assignments") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.admin.createAssignment(actor, await readJson(req)),
    );
    return true;
  }

  const assignmentMatch = url.pathname.match(/^\/admin\/assignments\/([^/]+)$/);
  if (assignmentMatch?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.admin.deleteAssignment(actor, assignmentMatch[1]),
    );
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/audit") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.admin.listAudit(actor, queryMap(url)));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/settings") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.admin.getSettings(actor));
    return true;
  }

  if (req.method === "PATCH" && url.pathname === "/admin/settings") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.admin.updateSettings(actor, await readJson(req)),
    );
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
