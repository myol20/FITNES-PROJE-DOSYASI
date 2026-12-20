import type { IncomingMessage, ServerResponse } from "node:http";
import type { Actor } from "../auth/rbac.ts";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { MeasurementService } from "./service.ts";

export type MeasurementHttpContext = {
  auth: AuthService;
  measurements: MeasurementService;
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

export async function handleMeasurements(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: MeasurementHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  if (!url.pathname.startsWith("/measurements")) {
    return false;
  }

  if (req.method === "GET" && url.pathname === "/measurements/members") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.measurements.listMembers(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/measurements/chart") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.measurements.chart(actor, queryMap(url)));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/measurements") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.measurements.list(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/measurements") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.measurements.create(actor, await readJson(req)));
    return true;
  }

  const itemMatch = url.pathname.match(/^\/measurements\/([^/]+)$/);
  if (itemMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.measurements.get(actor, itemMatch[1]));
    return true;
  }
  if (itemMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.measurements.update(actor, itemMatch[1], await readJson(req)),
    );
    return true;
  }
  if (itemMatch?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.measurements.remove(actor, itemMatch[1]));
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
