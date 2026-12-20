import type { IncomingMessage, ServerResponse } from "node:http";
import type { Actor } from "../auth/rbac.ts";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { InsightService } from "./service.ts";

export type InsightHttpContext = {
  auth: AuthService;
  insights: InsightService;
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

export async function handleInsights(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: InsightHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  if (!url.pathname.startsWith("/insights")) {
    return false;
  }

  if (req.method === "GET" && url.pathname === "/insights/members") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.insights.listMembers(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/insights/preferences") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.insights.getPreferences(actor, queryMap(url)));
    return true;
  }

  if (req.method === "PATCH" && url.pathname === "/insights/preferences") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.insights.savePreferences(actor, await readJson(req)),
    );
    return true;
  }

  if (req.method === "POST" && url.pathname === "/insights/feedback") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.insights.saveFeedback(actor, await readJson(req)),
    );
    return true;
  }

  if (req.method === "GET" && url.pathname === "/insights") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.insights.report(actor, queryMap(url)));
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
