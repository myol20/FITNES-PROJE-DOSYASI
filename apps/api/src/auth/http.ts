import type { IncomingMessage, ServerResponse } from "node:http";
import { sessionIdSchema } from "../../../../packages/shared/src/auth.ts";
import { rememberAcceptEncoding, writeCompressed } from "../compress.ts";
import { isAllowedCorsOrigin } from "../cors-origin.ts";
import { getHealth, getReady } from "../health.ts";
import { logError } from "../log.ts";
import {
  clearRefreshCookie,
  parseCookies,
  REFRESH_COOKIE,
  refreshCookie,
} from "./cookies.ts";
import { canAccessMember, type Actor } from "./rbac.ts";
import type { AuthResult, AuthService } from "./service.ts";
import type { Db } from "../db.ts";
import { handleAdmin } from "../admin/http.ts";
import type { AdminService } from "../admin/service.ts";
import { handleMeasurements } from "../measurements/http.ts";
import type { MeasurementService } from "../measurements/service.ts";
import { handleWorkouts } from "../workouts/http.ts";
import type { WorkoutService } from "../workouts/service.ts";
import { handleInsights } from "../insights/http.ts";
import type { InsightService } from "../insights/service.ts";
import { handleNutrition } from "../nutrition/http.ts";
import type { NutritionService } from "../nutrition/service.ts";
import { handleSocial } from "../social/http.ts";
import type { SocialService } from "../social/service.ts";
import { handleAi } from "../ai/http.ts";
import type { AiService } from "../ai/service.ts";
import { handleOps } from "../ops/http.ts";
import type { OpsService } from "../ops/service.ts";

const MAX_BODY = 16_384;

export type HttpContext = {
  auth: AuthService;
  admin: AdminService;
  measurements: MeasurementService;
  workouts: WorkoutService;
  insights: InsightService;
  nutrition: NutritionService;
  social: SocialService;
  ai: AiService;
  ops: OpsService;
  db: Db;
  allowedOrigins: string[];
  secureCookies: boolean;
  enableHsts: boolean;
  trustProxy: boolean;
  nodeEnv: string;
  port: number;
};

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length > 0) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) {
        return first;
      }
    }
  }
  return req.socket.remoteAddress ?? "unknown";
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  writeCompressed(
    res,
    status,
    {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
    JSON.stringify(body),
  );
}

function applySecurityHeaders(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigins: string[],
  enableHsts: boolean,
  cors: { nodeEnv: string; port: number },
): boolean {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  );
  if (enableHsts) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  const origin = req.headers.origin;
  if (origin && isAllowedCorsOrigin(origin, allowedOrigins, cors)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type",
    );
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    );
    res.setHeader("Access-Control-Max-Age", "600");
  }
  return req.method === "OPTIONS";
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BODY) {
      throw new Error("payload_too_large");
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) {
    return {};
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(raw) as unknown;
}

function applyResult<T>(
  res: ServerResponse,
  result: AuthResult<T>,
  ctx: HttpContext,
): void {
  const headers: Record<string, string> = {};
  if (result.ok && result.refreshToken) {
    headers["Set-Cookie"] = refreshCookie(result.refreshToken, {
      secure: ctx.secureCookies,
      maxAgeSec: ctx.auth.refreshTtlSec(),
    });
  }
  if (result.ok) {
    sendJson(res, result.status, result.body, headers);
    return;
  }
  sendJson(res, result.status, { error: result.error }, headers);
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

export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: HttpContext,
): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const isAuthApi =
    url.pathname === "/auth" || url.pathname.startsWith("/auth/");
  const isMemberApi = url.pathname.startsWith("/members/");
  const isAdminApi = url.pathname.startsWith("/admin/");
  const isMeasurementApi =
    url.pathname === "/measurements" ||
    url.pathname.startsWith("/measurements/");
  const isWorkoutApi =
    url.pathname === "/exercises" ||
    url.pathname.startsWith("/exercises/") ||
    url.pathname === "/plans" ||
    url.pathname.startsWith("/plans/") ||
    url.pathname === "/sessions" ||
    url.pathname.startsWith("/sessions/") ||
    url.pathname === "/workouts/members";
  const isInsightApi =
    url.pathname === "/insights" || url.pathname.startsWith("/insights/");
  const isNutritionApi =
    url.pathname === "/nutrition" || url.pathname.startsWith("/nutrition/");
  const isSocialApi =
    url.pathname === "/social" ||
    url.pathname.startsWith("/social/") ||
    url.pathname === "/admin/moderation" ||
    url.pathname.startsWith("/admin/moderation/");
  const isAiApi = url.pathname === "/ai" || url.pathname.startsWith("/ai/");
  const isFeedbackApi =
    url.pathname === "/feedback" || url.pathname.startsWith("/feedback/");
  const isOpsAdminApi = url.pathname.startsWith("/admin/ops");
  if (
    !isAuthApi &&
    !isMemberApi &&
    !isAdminApi &&
    !isMeasurementApi &&
    !isWorkoutApi &&
    !isInsightApi &&
    !isNutritionApi &&
    !isSocialApi &&
    !isAiApi &&
    !isFeedbackApi &&
    !isOpsAdminApi &&
    url.pathname !== "/health" &&
    url.pathname !== "/health/ready"
  ) {
    return false;
  }
  rememberAcceptEncoding(req, res);
  if (
    applySecurityHeaders(req, res, ctx.allowedOrigins, ctx.enableHsts, {
      nodeEnv: ctx.nodeEnv,
      port: ctx.port,
    })
  ) {
    res.writeHead(204);
    res.end();
    return true;
  }

  try {
    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, getHealth());
      return true;
    }
    if (req.method === "GET" && url.pathname === "/health/ready") {
      const ready = await getReady(ctx.db);
      await ctx.ops.noteReadyState(ready.status === "ok");
      sendJson(res, ready.status === "ok" ? 200 : 503, ready);
      return true;
    }

    if (req.method === "POST" && url.pathname === "/auth/register") {
      applyResult(
        res,
        await ctx.auth.register(
          await readJson(req),
          clientIp(req, ctx.trustProxy),
        ),
        ctx,
      );
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/verify-email") {
      applyResult(res, await ctx.auth.verifyEmail(await readJson(req)), ctx);
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/resend-verification") {
      applyResult(
        res,
        await ctx.auth.resendVerification(
          await readJson(req),
          clientIp(req, ctx.trustProxy),
        ),
        ctx,
      );
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/login") {
      applyResult(
        res,
        await ctx.auth.login(
          await readJson(req),
          clientIp(req, ctx.trustProxy),
        ),
        ctx,
      );
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/refresh") {
      const cookies = parseCookies(req.headers.cookie);
      const result = await ctx.auth.refresh(cookies[REFRESH_COOKIE]);
      if (!result.ok) {
        res.setHeader("Set-Cookie", clearRefreshCookie(ctx.secureCookies));
      }
      applyResult(res, result, ctx);
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/logout") {
      const cookies = parseCookies(req.headers.cookie);
      const result = await ctx.auth.logout(cookies[REFRESH_COOKIE]);
      res.setHeader("Set-Cookie", clearRefreshCookie(ctx.secureCookies));
      applyResult(res, result, ctx);
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/forgot-password") {
      applyResult(
        res,
        await ctx.auth.forgotPassword(
          await readJson(req),
          clientIp(req, ctx.trustProxy),
        ),
        ctx,
      );
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/reset-password") {
      applyResult(res, await ctx.auth.resetPassword(await readJson(req)), ctx);
      return true;
    }

    if (req.method === "GET" && url.pathname === "/auth/me") {
      const actor = await requireActor(req, res, ctx.auth);
      if (!actor) {
        return true;
      }
      const profile = await ctx.auth.getMemberProfile(actor, actor.id, true);
      applyResult(res, profile, ctx);
      return true;
    }
    if (req.method === "GET" && url.pathname === "/auth/sessions") {
      const actor = await requireActor(req, res, ctx.auth);
      if (!actor) {
        return true;
      }
      applyResult(res, await ctx.auth.listSessions(actor), ctx);
      return true;
    }
    if (req.method === "POST" && url.pathname === "/auth/logout-all") {
      const actor = await requireActor(req, res, ctx.auth);
      if (!actor) {
        return true;
      }
      const result = await ctx.auth.logoutAll(actor);
      res.setHeader("Set-Cookie", clearRefreshCookie(ctx.secureCookies));
      applyResult(res, result, ctx);
      return true;
    }
    const sessionMatch = url.pathname.match(/^\/auth\/sessions\/([^/]+)$/);
    if (req.method === "DELETE" && sessionMatch?.[1]) {
      const actor = await requireActor(req, res, ctx.auth);
      if (!actor) {
        return true;
      }
      const parsed = sessionIdSchema.safeParse(sessionMatch[1]);
      if (!parsed.success) {
        sendJson(res, 400, { error: "Oturum bulunamadı." });
        return true;
      }
      applyResult(
        res,
        await ctx.auth.revokeSessionForActor(actor, parsed.data),
        ctx,
      );
      return true;
    }

    if (isSocialApi) {
      return handleSocial(req, res, url, ctx, readJson);
    }

    if (isFeedbackApi || isOpsAdminApi) {
      return handleOps(req, res, url, ctx, readJson);
    }

    if (isAdminApi) {
      return handleAdmin(req, res, url, ctx, readJson);
    }

    if (isMeasurementApi) {
      return handleMeasurements(req, res, url, ctx, readJson);
    }

    if (isWorkoutApi) {
      return handleWorkouts(req, res, url, ctx, readJson);
    }

    if (isInsightApi) {
      return handleInsights(req, res, url, ctx, readJson);
    }

    if (isNutritionApi) {
      return handleNutrition(req, res, url, ctx, readJson);
    }

    if (isAiApi) {
      return handleAi(req, res, url, ctx, readJson);
    }

    const memberMatch = url.pathname.match(/^\/members\/([^/]+)\/profile$/);
    if (req.method === "GET" && memberMatch?.[1]) {
      const actor = await requireActor(req, res, ctx.auth);
      if (!actor) {
        return true;
      }
      const memberId = memberMatch[1];
      const allowed = await canAccessMember(ctx.db, actor, memberId);
      applyResult(
        res,
        await ctx.auth.getMemberProfile(actor, memberId, allowed),
        ctx,
      );
      return true;
    }

    sendJson(res, 404, { error: "Kayıt bulunamadı." });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message === "payload_too_large") {
      sendJson(res, 413, { error: "İstek çok büyük." });
      return true;
    }
    if (error instanceof SyntaxError) {
      sendJson(res, 400, { error: "İstek okunamadı. Alanları kontrol et." });
      return true;
    }
    logError("unhandled_error", {
      name: error instanceof Error ? error.name : "unknown",
    });
    await ctx.ops.noteServerError();
    sendJson(res, 500, { error: "İşlem tamamlanamadı. Lütfen tekrar dene." });
    return true;
  }
}
