import type { IncomingMessage, ServerResponse } from "node:http";
import type { Actor } from "../auth/rbac.ts";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { AiCoachReply, AiService } from "./service.ts";

export type AiHttpContext = {
  auth: AuthService;
  ai: AiService;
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

function writeSse(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function streamReply(res: ServerResponse, body: AiCoachReply): void {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
  });
  writeSse(res, "status", { phase: "thinking" });
  const text = body.reply;
  for (let index = 0; index < text.length; index += 24) {
    writeSse(res, "delta", { text: text.slice(index, index + 24) });
  }
  writeSse(res, "done", body);
  res.end();
}

function wantsStream(req: IncomingMessage, body: unknown): boolean {
  const accept = req.headers.accept ?? "";
  if (accept.includes("text/event-stream")) {
    return true;
  }
  return (
    typeof body === "object" &&
    body !== null &&
    "stream" in body &&
    (body as { stream?: unknown }).stream === true
  );
}

export async function handleAi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: AiHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  if (!url.pathname.startsWith("/ai")) {
    return false;
  }

  if (req.method === "GET" && url.pathname === "/ai/status") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ai.status(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/ai/members") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ai.listMembers(actor));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/ai/history") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.ai.history(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/ai/coach") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    const body = await readJson(req);
    const result = await ctx.ai.coach(actor, body);
    if (result.ok && wantsStream(req, body)) {
      streamReply(res, result.body);
      return true;
    }
    applyResult(res, result);
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
