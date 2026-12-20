import type { IncomingMessage, ServerResponse } from "node:http";
import type { Actor } from "../auth/rbac.ts";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { NutritionService } from "./service.ts";

export type NutritionHttpContext = {
  auth: AuthService;
  nutrition: NutritionService;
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

export async function handleNutrition(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: NutritionHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  if (!url.pathname.startsWith("/nutrition")) {
    return false;
  }

  if (req.method === "GET" && url.pathname === "/nutrition/members") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.listMembers(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/nutrition/preferences") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.getPreferences(actor, queryMap(url)));
    return true;
  }

  if (req.method === "PATCH" && url.pathname === "/nutrition/preferences") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.nutrition.savePreferences(actor, await readJson(req)),
    );
    return true;
  }

  if (req.method === "GET" && url.pathname === "/nutrition/day") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.day(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/nutrition/quick") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.quickAdd(actor, await readJson(req)));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/nutrition") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.list(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/nutrition") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.create(actor, await readJson(req)));
    return true;
  }

  const itemMatch = url.pathname.match(/^\/nutrition\/([^/]+)$/);
  if (itemMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.get(actor, itemMatch[1]));
    return true;
  }
  if (itemMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.nutrition.update(actor, itemMatch[1], await readJson(req)),
    );
    return true;
  }
  if (itemMatch?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.nutrition.remove(actor, itemMatch[1]));
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
