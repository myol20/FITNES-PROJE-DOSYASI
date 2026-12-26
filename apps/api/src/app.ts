import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import { parseEnv } from "../../../packages/shared/src/env.ts";
import { loadFieldCrypto } from "./crypto/fields.ts";
import { AdminService } from "./admin/service.ts";
import { AiService } from "./ai/service.ts";
import {
  MockAiProvider,
  OpenAiCompatibleProvider,
  UnavailableAiProvider,
  type AiProvider,
} from "./ai/provider.ts";
import { handleApi } from "./auth/http.ts";
import { InsightService } from "./insights/service.ts";
import { MeasurementService } from "./measurements/service.ts";
import { NutritionService } from "./nutrition/service.ts";
import { OpsMetrics } from "./ops/metrics.ts";
import { OpsService } from "./ops/service.ts";
import { SocialService } from "./social/service.ts";
import { WorkoutService } from "./workouts/service.ts";
import { createMailer, smtpConfigured } from "./auth/create-mailer.ts";
import { MemoryMailer, type Mailer } from "./auth/mailer.ts";
import { PROD_ARGON, TEST_ARGON, type ArgonParams } from "./auth/password.ts";
import { RateLimiter } from "./auth/rate-limit.ts";
import { AuthService } from "./auth/service.ts";
import { openDb, openPglite, type Db } from "./db.ts";
import { applyMigrations, applySeed } from "./migrate.ts";
import { rememberAcceptEncoding } from "./compress.ts";
import { serveStatic } from "./static.ts";

export type AppHandle = {
  server: Server;
  db: Db;
  mailer: Mailer;
  auth: AuthService;
  admin: AdminService;
  measurements: MeasurementService;
  workouts: WorkoutService;
  insights: InsightService;
  nutrition: NutritionService;
  social: SocialService;
  ai: AiService;
  ops: OpsService;
  aiProvider: AiProvider;
  close: () => Promise<void>;
};

export async function createApp(options?: {
  db?: Db;
  mailer?: Mailer;
  accessSecret?: string;
  migrate?: boolean;
  seed?: boolean;
  argon?: ArgonParams;
  mediaDir?: string;
  aiProvider?: AiProvider;
  aiTimeoutMs?: number;
  aiDailyQuota?: number;
}): Promise<AppHandle> {
  const env = parseEnv(process.env);
  const db = options?.db ?? (await openDb(env.DATABASE_URL));
  if (options?.migrate ?? !options?.db) {
    if (!options?.db && !env.DATABASE_URL) {
      await applyMigrations(db);
    } else if (options?.migrate) {
      await applyMigrations(db);
    }
  }
  if (options?.seed ?? (!options?.db && !env.DATABASE_URL)) {
    await applySeed(db);
  }
  const mailer = options?.mailer ?? createMailer(env);
  const accessSecret =
    options?.accessSecret ?? env.JWT_ACCESS_SECRET ?? "t".repeat(32);
  const argon =
    options?.argon ?? (env.NODE_ENV === "test" ? TEST_ARGON : PROD_ARGON);
  const localDevRuntime =
    env.NODE_ENV === "development" && options?.mailer == null;
  const auth = new AuthService(db, mailer, new RateLimiter(), {
    accessSecret,
    appOrigin: env.APP_ORIGIN,
    argon,
    secureCookies: env.NODE_ENV === "production",
    exposeVerifyLinks: env.NODE_ENV !== "production",
    smtpEnabled: smtpConfigured(env),
    autoVerifyEmail: localDevRuntime && !smtpConfigured(env),
    relaxedRateLimits: localDevRuntime,
  });
  const admin = new AdminService(db, auth, argon);
  const crypto = loadFieldCrypto({
    nodeEnv: env.NODE_ENV,
    secret: env.DATA_ENCRYPTION_KEY,
  });
  const measurements = new MeasurementService(db, crypto);
  const workouts = new WorkoutService(db, undefined, crypto, argon);
  const insights = new InsightService(db, undefined, undefined, crypto);
  const nutrition = new NutritionService(db, crypto);
  const social = new SocialService(db, options?.mediaDir ?? ".social-media");
  const aiProvider =
    options?.aiProvider ??
    (env.AI_PROVIDER === "openai"
      ? env.AI_API_KEY
        ? new OpenAiCompatibleProvider({
            apiKey: env.AI_API_KEY,
            baseUrl: env.AI_BASE_URL,
            model: env.AI_MODEL,
          })
        : new UnavailableAiProvider()
      : new MockAiProvider());
  const ai = new AiService(
    db,
    aiProvider,
    {
      timeoutMs: options?.aiTimeoutMs ?? env.AI_TIMEOUT_MS,
      dailyQuota: options?.aiDailyQuota ?? env.AI_DAILY_QUOTA,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
    },
    undefined,
    undefined,
    crypto,
  );
  const ops = new OpsService(db, crypto, new OpsMetrics());
  admin.setSocial(social);
  admin.setAi(ai);
  admin.setOps(ops);
  workouts.setActivityHook((userId) => social.onActivity(userId));
  nutrition.setActivityHook((userId) => social.onActivity(userId));
  const allowedOrigins = env.CORS_ALLOWED_ORIGINS.split(",").map((item) =>
    item.trim(),
  );
  const server = createServer((req, res) => {
    const originalEnd = res.end.bind(res);
    res.end = ((...args: Parameters<typeof res.end>) => {
      ops.recordHttp(res.statusCode);
      return originalEnd(...args);
    }) as typeof res.end;
    void (async () => {
      const handled = await handleApi(req, res, {
        auth,
        admin,
        measurements,
        workouts,
        insights,
        nutrition,
        social,
        ai,
        ops,
        db,
        allowedOrigins,
        secureCookies: env.NODE_ENV === "production",
        enableHsts: env.NODE_ENV === "production",
        trustProxy: env.TRUST_PROXY,
        nodeEnv: env.NODE_ENV,
        port: env.PORT,
      });
      if (handled) {
        return;
      }
      const url = new URL(req.url ?? "/", "http://localhost");
      rememberAcceptEncoding(req, res);
      if (
        req.method === "GET" &&
        serveStatic(url.pathname, res, {
          enableHsts: env.NODE_ENV === "production",
        })
      ) {
        return;
      }
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Kayıt bulunamadı." }));
    })();
  });
  return {
    server,
    db,
    mailer,
    auth,
    admin,
    measurements,
    workouts,
    insights,
    nutrition,
    social,
    ai,
    ops,
    aiProvider,
    async close() {
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      }
      await db.close();
    },
  };
}

export async function createTestApp(options?: {
  aiProvider?: AiProvider;
  aiDailyQuota?: number;
}): Promise<AppHandle> {
  const db = await openPglite();
  await applyMigrations(db);
  return createApp({
    db,
    mailer: new MemoryMailer(),
    accessSecret: "test-access-secret-value-32b",
    migrate: false,
    seed: false,
    argon: TEST_ARGON,
    mediaDir: mkdtempSync(join(tmpdir(), "fitnes-media-")),
    aiProvider: options?.aiProvider ?? new MockAiProvider(),
    aiDailyQuota: options?.aiDailyQuota,
  });
}
