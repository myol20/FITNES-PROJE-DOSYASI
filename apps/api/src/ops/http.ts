import type { IncomingMessage, ServerResponse } from "node:http";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { Actor } from "../auth/rbac.ts";
import type { OpsService } from "./service.ts";

export type OpsHttpContext = {
  auth: AuthService;
  ops: OpsService;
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

export async function handleOps(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: OpsHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  const isFeedback =
    url.pathname === "/feedback" || url.pathname.startsWith("/feedback/");
  const isOpsAdmin = url.pathname.startsWith("/admin/ops");
  if (!isFeedback && !isOpsAdmin) {
    return false;
  }

  if (req.method === "POST" && url.pathname === "/feedback") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.submitFeedback(actor, await readJson(req)));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/feedback") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.listOwnFeedback(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/ops/status") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.getStatus(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/ops/incidents") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.listIncidents(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/admin/ops/incidents") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.createIncident(actor, await readJson(req)));
    return true;
  }

  const incidentMatch = url.pathname.match(
    /^\/admin\/ops\/incidents\/([^/]+)$/,
  );
  if (incidentMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.ops.updateIncident(
        actor,
        incidentMatch[1],
        await readJson(req),
      ),
    );
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/ops/feedback") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.listFeedback(actor, queryMap(url)));
    return true;
  }

  const feedbackMatch = url.pathname.match(/^\/admin\/ops\/feedback\/([^/]+)$/);
  if (feedbackMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.ops.updateFeedback(
        actor,
        feedbackMatch[1],
        await readJson(req),
      ),
    );
    return true;
  }

  if (req.method === "POST" && url.pathname === "/admin/ops/backup-check") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.runBackupCheck(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/ops/backup-checks") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.listBackupChecks(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/ops/perf") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.comparePerf(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/ops/costs") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.getCosts(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/admin/ops/access") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.getAccessReview(actor));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/admin/ops/retention") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ops.runRetention(actor));
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
