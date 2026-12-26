import type { IncomingMessage, ServerResponse } from "node:http";
import type { Actor } from "../auth/rbac.ts";
import type { AuthResult, AuthService } from "../auth/service.ts";
import type { WorkoutService } from "./service.ts";

export type WorkoutHttpContext = {
  auth: AuthService;
  workouts: WorkoutService;
};

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  cache = "no-store",
): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cache,
  });
  res.end(JSON.stringify(body));
}

function applyResult<T>(
  res: ServerResponse,
  result: AuthResult<T>,
  cache = "no-store",
): void {
  if (result.ok) {
    sendJson(res, result.status, result.body, cache);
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

export async function handleWorkouts(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: WorkoutHttpContext,
  readJson: (req: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  const path = url.pathname;
  if (
    path !== "/exercises" &&
    !path.startsWith("/exercises/") &&
    path !== "/plans" &&
    !path.startsWith("/plans/") &&
    path !== "/sessions" &&
    !path.startsWith("/sessions/") &&
    path !== "/workouts/members"
  ) {
    return false;
  }

  if (req.method === "GET" && path === "/workouts/members") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.listMembers(actor));
    return true;
  }

  if (req.method === "POST" && path === "/workouts/members") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.createMember(actor, await readJson(req)),
    );
    return true;
  }

  if (req.method === "GET" && path === "/exercises") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.listExercises(actor, queryMap(url)),
      "private, max-age=30",
    );
    return true;
  }

  if (req.method === "POST" && path === "/exercises") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.createExercise(actor, await readJson(req)),
    );
    return true;
  }

  const exerciseMatch = path.match(/^\/exercises\/([^/]+)$/);
  if (exerciseMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.getExercise(actor, exerciseMatch[1]));
    return true;
  }
  if (exerciseMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.updateExercise(
        actor,
        exerciseMatch[1],
        await readJson(req),
      ),
    );
    return true;
  }
  if (exerciseMatch?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.removeExercise(actor, exerciseMatch[1]),
    );
    return true;
  }

  if (req.method === "GET" && path === "/plans/today") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.todayPlan(actor, queryMap(url)));
    return true;
  }

  if (req.method === "GET" && path === "/plans") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.listPlans(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && path === "/plans") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.createPlan(actor, await readJson(req)));
    return true;
  }

  const planMatch = path.match(/^\/plans\/([^/]+)$/);
  if (planMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.getPlan(actor, planMatch[1]));
    return true;
  }
  if (planMatch?.[1] && req.method === "PATCH") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.updatePlan(actor, planMatch[1], await readJson(req)),
    );
    return true;
  }
  if (planMatch?.[1] && req.method === "DELETE") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.removePlan(actor, planMatch[1]));
    return true;
  }

  if (req.method === "GET" && path === "/sessions/summary") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.summary(actor, queryMap(url)));
    return true;
  }

  if (req.method === "GET" && path === "/sessions/active") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.getActiveSession(actor, queryMap(url)));
    return true;
  }

  if (req.method === "GET" && path === "/sessions") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.listSessions(actor, queryMap(url)));
    return true;
  }

  if (req.method === "POST" && path === "/sessions") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.startSession(actor, await readJson(req)),
    );
    return true;
  }

  const setMatch = path.match(/^\/sessions\/([^/]+)\/sets$/);
  if (setMatch?.[1] && req.method === "POST") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(
      res,
      await ctx.workouts.addSet(actor, setMatch[1], await readJson(req)),
    );
    return true;
  }

  const finishMatch = path.match(/^\/sessions\/([^/]+)\/finish$/);
  if (finishMatch?.[1] && req.method === "POST") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.finishSession(actor, finishMatch[1]));
    return true;
  }

  const sessionMatch = path.match(/^\/sessions\/([^/]+)$/);
  if (sessionMatch?.[1] && req.method === "GET") {
    const actor = await requireActor(req, res, ctx.auth);
    if (!actor) {
      return true;
    }
    applyResult(res, await ctx.workouts.getSession(actor, sessionMatch[1]));
    return true;
  }

  sendJson(res, 404, { error: "Kayıt bulunamadı." });
  return true;
}
