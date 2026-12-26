import { createHash, randomUUID } from "node:crypto";
import {
  AI_DISCLAIMER,
  AI_FALLBACK_REPLY,
  AI_HISTORY_DEFAULT_LIMIT,
  AI_RATE_LIMIT,
  AI_RATE_WINDOW_MS,
  aiCoachRequestSchema,
  aiHistoryQuerySchema,
  type AiModelOutput,
} from "../../../../packages/shared/src/ai.ts";
import type { AuthErr, AuthResult } from "../auth/service.ts";
import { RateLimiter } from "../auth/rate-limit.ts";
import { canAccessMember, type Actor } from "../auth/rbac.ts";
import { FieldCrypto, loadFieldCrypto } from "../crypto/fields.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import { AiCache } from "./cache.ts";
import { buildSafeContext, contextContainsForbidden } from "./context.ts";
import { decodeAiCursor, encodeAiCursor, toIso } from "./cursor.ts";
import {
  AI_SYSTEM_PROMPT,
  localGuardReply,
  sanitizeModelOutput,
  wrapUserPayload,
} from "./prompt.ts";
import { AiProviderError, type AiProvider } from "./provider.ts";

export type AiRuntimeConfig = {
  timeoutMs: number;
  dailyQuota: number;
  maxOutputTokens: number;
};

export type AiCoachReply = AiModelOutput & {
  fallback: boolean;
  cached: boolean;
  remainingToday: number;
};

type MemberRow = { id: string; displayName: string | null };
type HistoryRow = {
  id: string;
  role: string;
  content: string;
  topic: string | null;
  fallback: boolean | string | number;
  createdAt: Date | string;
};
type CountRow = { count: string | number };

function deny(status: number, error: string): AuthErr {
  return { ok: false, status, error };
}

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

function fallbackOutput(): AiModelOutput {
  return {
    reply: AI_FALLBACK_REPLY,
    topic: "other",
    disclaimer: AI_DISCLAIMER,
    suggestedActions: [
      { label: "Bugün", href: "/bugun" },
      { label: "Analiz", href: "/analiz" },
    ],
  };
}

export class AiService {
  private readonly db: Db;
  private readonly provider: AiProvider;
  private readonly config: AiRuntimeConfig;
  private readonly cache: AiCache;
  private readonly limiter: RateLimiter;
  private readonly crypto: FieldCrypto;
  private readonly inflight = new Set<string>();

  constructor(
    db: Db,
    provider: AiProvider,
    config: AiRuntimeConfig,
    cache?: AiCache,
    limiter?: RateLimiter,
    crypto?: FieldCrypto,
  ) {
    this.db = db;
    this.provider = provider;
    this.config = config;
    this.cache = cache ?? new AiCache();
    this.limiter = limiter ?? new RateLimiter();
    this.crypto =
      crypto ??
      loadFieldCrypto({
        nodeEnv: process.env.NODE_ENV ?? "development",
        secret: process.env.DATA_ENCRYPTION_KEY,
      });
  }

  providerName(): string {
    return this.provider.name;
  }

  async purgeUser(userId: string): Promise<void> {
    await this.db.query(
      `DELETE FROM "AiMessage" WHERE "userId" = $1 OR "memberId" = $1`,
      [userId],
    );
    await this.db.query(
      `DELETE FROM "AiUsage" WHERE "userId" = $1 OR "memberId" = $1`,
      [userId],
    );
  }

  async listMembers(actor: Actor): Promise<AuthResult<{ items: MemberRow[] }>> {
    if (actor.role === "MEMBER") {
      const self = await this.findActiveUser(actor.id);
      return { ok: true, status: 200, body: { items: self ? [self] : [] } };
    }
    if (actor.role === "COACH") {
      const items = await this.db.query<MemberRow>(
        `SELECT u."id", u."displayName"
         FROM "CoachAssignment" a
         JOIN "User" u ON u."id" = a."memberId"
         WHERE a."coachId" = $1 AND u."deletedAt" IS NULL
         ORDER BY COALESCE(u."displayName", ''), u."id"
         LIMIT 50`,
        [actor.id],
      );
      return { ok: true, status: 200, body: { items } };
    }
    const items = await this.db.query<MemberRow>(
      `SELECT "id", "displayName"
       FROM "User"
       WHERE "role" = 'MEMBER' AND "deletedAt" IS NULL
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT 50`,
    );
    return { ok: true, status: 200, body: { items } };
  }

  async status(actor: Actor): Promise<
    AuthResult<{
      available: boolean;
      remainingToday: number;
      dailyQuota: number;
      streaming: boolean;
      voice: boolean;
      provider: string;
    }>
  > {
    const used = await this.usedToday(actor.id);
    return {
      ok: true,
      status: 200,
      body: {
        available: true,
        remainingToday: Math.max(0, this.config.dailyQuota - used),
        dailyQuota: this.config.dailyQuota,
        streaming: true,
        voice: false,
        provider: this.provider.name,
      },
    };
  }

  async history(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{
      items: Array<{
        id: string;
        role: string;
        content: string;
        topic: string | null;
        fallback: boolean;
        createdAt: string;
      }>;
      nextCursor: string | null;
    }>
  > {
    const parsed = aiHistoryQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Geçmiş bilgileri geçersiz.");
    }
    const memberId = await this.resolveMemberId(actor, parsed.data.memberId);
    if (!memberId.ok) {
      return memberId;
    }
    const allowed = await canAccessMember(this.db, actor, memberId.id);
    if (!allowed) {
      return deny(403, "Bu kayda erişemezsin.");
    }
    const limit = parsed.data.limit ?? AI_HISTORY_DEFAULT_LIMIT;
    const cursor = parsed.data.cursor
      ? decodeAiCursor(parsed.data.cursor)
      : null;
    if (parsed.data.cursor && !cursor) {
      return deny(400, "Geçmiş bilgileri geçersiz.");
    }
    const rows = cursor
      ? await this.db.query<HistoryRow>(
          `SELECT "id", "role", "content", "topic", "fallback", "createdAt"
           FROM "AiMessage"
           WHERE "userId" = $1 AND "memberId" = $2
             AND ("createdAt", "id") < ($3::timestamp, $4)
           ORDER BY "createdAt" DESC,
             CASE WHEN "role" = 'assistant' THEN 0 ELSE 1 END,
             "id" DESC
           LIMIT $5`,
          [actor.id, memberId.id, cursor.createdAt, cursor.id, limit + 1],
        )
      : await this.db.query<HistoryRow>(
          `SELECT "id", "role", "content", "topic", "fallback", "createdAt"
           FROM "AiMessage"
           WHERE "userId" = $1 AND "memberId" = $2
           ORDER BY "createdAt" DESC,
             CASE WHEN "role" = 'assistant' THEN 0 ELSE 1 END,
             "id" DESC
           LIMIT $3`,
          [actor.id, memberId.id, limit + 1],
        );
    const extra = rows.length > limit;
    const page = extra ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => ({
          id: row.id,
          role: row.role,
          content: this.crypto.decryptText(row.content),
          topic: row.topic,
          fallback: asBool(row.fallback),
          createdAt: toIso(row.createdAt),
        })),
        nextCursor:
          extra && last
            ? encodeAiCursor({ createdAt: toIso(last.createdAt), id: last.id })
            : null,
      },
    };
  }

  async coach(actor: Actor, body: unknown): Promise<AuthResult<AiCoachReply>> {
    const parsed = aiCoachRequestSchema.safeParse(body);
    if (!parsed.success) {
      return deny(400, "Soru geçersiz. Daha kısa ve net yaz.");
    }
    const memberId = await this.resolveMemberId(actor, parsed.data.memberId);
    if (!memberId.ok) {
      return memberId;
    }
    const allowed = await canAccessMember(this.db, actor, memberId.id);
    if (!allowed) {
      return deny(403, "Bu kayda erişemezsin.");
    }
    if (!this.limiter.hit(`ai:${actor.id}`, AI_RATE_LIMIT, AI_RATE_WINDOW_MS)) {
      return deny(429, "Çok sık sordun. Biraz bekleyip tekrar dene.");
    }
    const used = await this.usedToday(actor.id);
    if (used >= this.config.dailyQuota) {
      await this.writeUsage(actor.id, memberId.id, "quota", 0, 0, 0);
      return deny(429, "Günlük koç kotan doldu. Yarın tekrar dene.");
    }
    if (this.inflight.has(actor.id)) {
      return deny(429, "Önceki sorun bitmeden yenisini gönderemezsin.");
    }
    this.inflight.add(actor.id);
    const started = Date.now();
    try {
      const guarded = localGuardReply(parsed.data.message);
      if (guarded) {
        await this.persistTurn(
          actor.id,
          memberId.id,
          parsed.data.message,
          guarded,
          false,
        );
        await this.writeUsage(
          actor.id,
          memberId.id,
          "rejected",
          0,
          0,
          Date.now() - started,
        );
        logInfo("ai_coach_rejected");
        return {
          ok: true,
          status: 200,
          body: {
            ...guarded,
            fallback: false,
            cached: false,
            remainingToday: Math.max(0, this.config.dailyQuota - used - 1),
          },
        };
      }

      const context = await buildSafeContext(
        this.db,
        actor.role,
        memberId.id,
        this.crypto,
      );
      const contextJson = JSON.stringify(context);
      const member = await this.findActiveUser(memberId.id);
      const forbidden = [memberId.id];
      if (member) {
        const emailRows = await this.db.query<{ email: string }>(
          `SELECT "email" FROM "User" WHERE "id" = $1 LIMIT 1`,
          [memberId.id],
        );
        const email = emailRows[0]?.email;
        if (email) {
          forbidden.push(email);
        }
      }
      if (contextContainsForbidden(contextJson, forbidden)) {
        return deny(500, "Koç şu an yanıt veremiyor. Biraz sonra dene.");
      }

      const cacheKey = createHash("sha256")
        .update(
          `${actor.id}|${memberId.id}|${parsed.data.message}|${contextJson}`,
        )
        .digest("hex");
      const cached = this.cache.get(cacheKey);
      if (cached) {
        await this.persistTurn(
          actor.id,
          memberId.id,
          parsed.data.message,
          cached,
          false,
        );
        return {
          ok: true,
          status: 200,
          body: {
            ...cached,
            fallback: false,
            cached: true,
            remainingToday: Math.max(0, this.config.dailyQuota - used),
          },
        };
      }

      let output: AiModelOutput | null = null;
      let fallback = false;
      let status: "ok" | "fallback" | "timeout" | "invalid" = "ok";
      let promptTokens = 0;
      let completionTokens = 0;
      try {
        const completed = await this.provider.complete({
          messages: [
            { role: "system", content: AI_SYSTEM_PROMPT },
            {
              role: "user",
              content: wrapUserPayload({
                question: parsed.data.message,
                contextJson,
              }),
            },
          ],
          maxOutputTokens: this.config.maxOutputTokens,
          timeoutMs: this.config.timeoutMs,
        });
        promptTokens = completed.promptTokens;
        completionTokens = completed.completionTokens;
        output = sanitizeModelOutput(completed.text);
        if (!output) {
          fallback = true;
          status = "invalid";
          output = fallbackOutput();
        }
      } catch (error) {
        fallback = true;
        status =
          error instanceof AiProviderError && error.code === "timeout"
            ? "timeout"
            : "fallback";
        output = fallbackOutput();
      }

      if (!fallback && output) {
        this.cache.set(cacheKey, output);
      }
      await this.persistTurn(
        actor.id,
        memberId.id,
        parsed.data.message,
        output,
        fallback,
      );
      await this.writeUsage(
        actor.id,
        memberId.id,
        status,
        promptTokens,
        completionTokens,
        Date.now() - started,
      );
      logInfo("ai_coach", { status, provider: this.provider.name });
      return {
        ok: true,
        status: 200,
        body: {
          ...output,
          fallback,
          cached: false,
          remainingToday: Math.max(0, this.config.dailyQuota - used - 1),
        },
      };
    } finally {
      this.inflight.delete(actor.id);
    }
  }

  private async resolveMemberId(
    actor: Actor,
    requested: string | undefined,
  ): Promise<AuthErr | { ok: true; id: string }> {
    if (actor.role === "MEMBER") {
      if (requested && requested !== actor.id) {
        return deny(403, "Bu kayda erişemezsin.");
      }
      return { ok: true, id: actor.id };
    }
    if (!requested) {
      return deny(400, "Üye seç.");
    }
    return { ok: true, id: requested };
  }

  private async findActiveUser(id: string): Promise<MemberRow | null> {
    const rows = await this.db.query<MemberRow>(
      `SELECT "id", "displayName" FROM "User"
       WHERE "id" = $1 AND "deletedAt" IS NULL
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async usedToday(userId: string): Promise<number> {
    const rows = await this.db.query<CountRow>(
      `SELECT COUNT(*)::text AS count
       FROM "AiUsage"
       WHERE "userId" = $1
         AND "createdAt" >= CURRENT_TIMESTAMP - INTERVAL '1 day'
         AND "status" <> 'quota'`,
      [userId],
    );
    return Number(rows[0]?.count ?? 0);
  }

  private async persistTurn(
    userId: string,
    memberId: string,
    question: string,
    output: AiModelOutput,
    fallback: boolean,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO "AiMessage" ("id", "userId", "memberId", "role", "content", "topic", "fallback", "createdAt")
       VALUES ($1, $2, $3, 'user', $4, NULL, false, CURRENT_TIMESTAMP)`,
      [randomUUID(), userId, memberId, this.crypto.encryptText(question)],
    );
    await this.db.query(
      `INSERT INTO "AiMessage" ("id", "userId", "memberId", "role", "content", "topic", "fallback", "createdAt")
       VALUES ($1, $2, $3, 'assistant', $4, $5, $6, CURRENT_TIMESTAMP + INTERVAL '1 millisecond')`,
      [
        randomUUID(),
        userId,
        memberId,
        this.crypto.encryptText(output.reply),
        output.topic,
        fallback,
      ],
    );
    await this.db.query(
      `DELETE FROM "AiMessage"
       WHERE "id" IN (
         SELECT "id" FROM (
           SELECT "id" FROM "AiMessage"
           WHERE "userId" = $1 AND "memberId" = $2
           ORDER BY "createdAt" DESC, "id" DESC
           OFFSET 40
         ) old
       )`,
      [userId, memberId],
    );
  }

  private async writeUsage(
    userId: string,
    memberId: string,
    status: string,
    promptTokens: number,
    completionTokens: number,
    latencyMs: number,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO "AiUsage"
        ("id", "userId", "memberId", "provider", "promptTokens", "completionTokens", "latencyMs", "status")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        randomUUID(),
        userId,
        memberId,
        this.provider.name,
        promptTokens,
        completionTokens,
        latencyMs,
        status,
      ],
    );
  }
}
