import { randomUUID } from "node:crypto";
import {
  insightFeedbackSchema,
  insightPreferenceSchema,
  insightQuerySchema,
} from "../../../../packages/shared/src/insight.ts";
import {
  buildInsightReport,
  type InsightReport,
} from "../../../../packages/shared/src/insight-engine.ts";
import { equipmentTypes } from "../../../../packages/shared/src/workout.ts";
import type { AuthResult } from "../auth/service.ts";
import { RateLimiter } from "../auth/rate-limit.ts";
import { canAccessMember, type Actor } from "../auth/rbac.ts";
import { FieldCrypto, loadFieldCrypto } from "../crypto/fields.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import { asNumber, toIso } from "../measurements/cursor.ts";
import { istanbulIsoWeekday } from "../workouts/cursor.ts";
import { InsightCache } from "./cache.ts";

const LOOKBACK_DAYS = 90;
const MEASUREMENT_LIMIT = 50;
const SESSION_LIMIT = 50;
const FEEDBACK_LIMIT = 20;
const FEEDBACK_WINDOW_MS = 60_000;

type MemberRow = { id: string; displayName: string | null };

type PreferenceView = {
  hideBodyInsights: boolean;
  maxSessionsPerWeek: number | null;
  excludedEquipment: string[];
};

function deny(status: number, error: string): AuthResult<never> {
  return { ok: false, status, error };
}

function parseEquipment(raw: string): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => (equipmentTypes as readonly string[]).includes(item));
}

function defaultPreferences(): PreferenceView {
  return {
    hideBodyInsights: false,
    maxSessionsPerWeek: null,
    excludedEquipment: [],
  };
}

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

export class InsightService {
  private readonly db: Db;
  private readonly cache: InsightCache;
  private readonly limiter: RateLimiter;
  private readonly crypto: FieldCrypto;

  constructor(
    db: Db,
    cache?: InsightCache,
    limiter?: RateLimiter,
    crypto?: FieldCrypto,
  ) {
    this.db = db;
    this.cache = cache ?? new InsightCache();
    this.limiter = limiter ?? new RateLimiter();
    this.crypto =
      crypto ??
      loadFieldCrypto({
        nodeEnv: process.env.NODE_ENV ?? "development",
        secret: process.env.DATA_ENCRYPTION_KEY,
      });
  }

  cacheTtlMs(): number {
    return this.cache.ttlMs();
  }

  invalidate(memberId: string): void {
    this.cache.invalidate(memberId);
  }

  async listMembers(actor: Actor): Promise<AuthResult<{ items: MemberRow[] }>> {
    if (actor.role === "MEMBER") {
      const self = await this.findActiveUser(actor.id);
      return {
        ok: true,
        status: 200,
        body: { items: self ? [self] : [] },
      };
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

  async report(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<InsightReport & { memberId: string; cached: boolean }>
  > {
    const parsed = insightQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Analiz bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const fingerprint = await this.fingerprint(memberId.body);
    const cached = this.cache.get(memberId.body, fingerprint);
    if (cached) {
      return {
        ok: true,
        status: 200,
        body: { ...cached, memberId: memberId.body, cached: true },
      };
    }
    const report = await this.compute(memberId.body);
    this.cache.set(memberId.body, fingerprint, report);
    logInfo("insight_report", { memberId: memberId.body });
    return {
      ok: true,
      status: 200,
      body: { ...report, memberId: memberId.body, cached: false },
    };
  }

  async getPreferences(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<AuthResult<PreferenceView>> {
    const parsed = insightQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Kısıt bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    return {
      ok: true,
      status: 200,
      body: await this.loadPreferences(memberId.body),
    };
  }

  async savePreferences(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<PreferenceView>> {
    const parsed = insightPreferenceSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Kısıt bilgileri geçersiz.");
    }
    if (actor.role !== "MEMBER") {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    const owner = await this.findActiveUser(actor.id);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    await this.db.query(
      `INSERT INTO "InsightPreference"
         ("memberId", "hideBodyInsights", "maxSessionsPerWeek", "excludedEquipment", "updatedAt")
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT ("memberId") DO UPDATE SET
         "hideBodyInsights" = EXCLUDED."hideBodyInsights",
         "maxSessionsPerWeek" = EXCLUDED."maxSessionsPerWeek",
         "excludedEquipment" = EXCLUDED."excludedEquipment",
         "updatedAt" = CURRENT_TIMESTAMP`,
      [
        actor.id,
        parsed.data.hideBodyInsights,
        parsed.data.maxSessionsPerWeek,
        parsed.data.excludedEquipment.join(","),
      ],
    );
    this.cache.invalidate(actor.id);
    logInfo("insight_preference_saved", { memberId: actor.id });
    return {
      ok: true,
      status: 200,
      body: await this.loadPreferences(actor.id),
    };
  }

  async saveFeedback(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<{ key: string; decision: string }>> {
    const parsed = insightFeedbackSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Geri bildirim geçersiz.");
    }
    if (parsed.data.memberId && parsed.data.memberId !== actor.id) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    if (actor.role !== "MEMBER") {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    if (
      !this.limiter.hit(
        `insight-feedback:${actor.id}`,
        FEEDBACK_LIMIT,
        FEEDBACK_WINDOW_MS,
      )
    ) {
      return deny(429, "Çok fazla deneme. Biraz sonra tekrar dene.");
    }
    const owner = await this.findActiveUser(actor.id);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    await this.db.query(
      `INSERT INTO "InsightFeedback" ("id", "memberId", "insightKey", "decision")
       VALUES ($1, $2, $3, $4)
       ON CONFLICT ("memberId", "insightKey") DO UPDATE SET
         "decision" = EXCLUDED."decision",
         "createdAt" = CURRENT_TIMESTAMP`,
      [randomUUID(), actor.id, parsed.data.key, parsed.data.decision],
    );
    this.cache.invalidate(actor.id);
    logInfo("insight_feedback_saved", {
      memberId: actor.id,
      insightKey: parsed.data.key,
    });
    return {
      ok: true,
      status: 200,
      body: { key: parsed.data.key, decision: parsed.data.decision },
    };
  }

  private async compute(memberId: string): Promise<InsightReport> {
    const since = new Date(
      Date.now() - LOOKBACK_DAYS * 86_400_000,
    ).toISOString();
    const measurements = await this.db.query<{
      recordedAt: Date | string;
      weightKg: unknown;
      waistCm: unknown;
    }>(
      `SELECT "recordedAt", "weightKg", "waistCm"
       FROM "Measurement"
       WHERE "memberId" = $1 AND "recordedAt" >= $2::timestamptz
       ORDER BY "recordedAt" ASC, "id" ASC
       LIMIT $3`,
      [memberId, since, MEASUREMENT_LIMIT],
    );
    const sessions = await this.db.query<{
      startedAt: Date | string;
      finishedAt: Date | string | null;
    }>(
      `SELECT "startedAt", "finishedAt"
       FROM "WorkoutSession"
       WHERE "memberId" = $1 AND "startedAt" >= $2::timestamptz
       ORDER BY "startedAt" DESC, "id" DESC
       LIMIT $3`,
      [memberId, since, SESSION_LIMIT],
    );
    const trainedRows = await this.db.query<{ muscleGroup: string }>(
      `SELECT DISTINCT e."muscleGroup" AS "muscleGroup"
       FROM "SessionSet" s
       JOIN "WorkoutSession" w ON w."id" = s."sessionId"
       JOIN "Exercise" e ON e."id" = s."exerciseId"
       WHERE w."memberId" = $1
         AND w."finishedAt" IS NOT NULL
         AND w."finishedAt" >= $2::timestamptz
         AND e."deletedAt" IS NULL`,
      [memberId, since],
    );
    const catalogRows = await this.db.query<{
      name: string;
      muscleGroup: string;
      equipment: string;
    }>(
      `SELECT "name", "muscleGroup", "equipment"
       FROM "Exercise"
       WHERE "deletedAt" IS NULL
       ORDER BY "name" ASC, "id" ASC
       LIMIT 50`,
    );
    const plan = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "WorkoutPlan"
       WHERE "memberId" = $1 AND "deletedAt" IS NULL
       ORDER BY "updatedAt" DESC, "id" DESC
       LIMIT 1`,
      [memberId],
    );
    const planId = plan[0]?.id;
    let planItemCount = 0;
    let todayItems: Array<{ equipment: string }> = [];
    if (planId) {
      const counts = await this.db.query<{ count: unknown }>(
        `SELECT COUNT(*)::int AS count FROM "WorkoutPlanItem" WHERE "planId" = $1`,
        [planId],
      );
      planItemCount = asNumber(counts[0]?.count ?? 0);
      const day = istanbulIsoWeekday();
      const items = await this.db.query<{ equipment: string | null }>(
        `SELECT COALESCE(e."equipment", 'other') AS equipment
         FROM "WorkoutPlanItem" i
         LEFT JOIN "Exercise" e ON e."id" = i."exerciseId"
         WHERE i."planId" = $1 AND i."dayOfWeek" = $2
         ORDER BY i."sortOrder"
         LIMIT 30`,
        [planId, day],
      );
      todayItems = items.map((item) => ({
        equipment: item.equipment ?? "other",
      }));
    }
    const active = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "WorkoutSession"
       WHERE "memberId" = $1 AND "finishedAt" IS NULL
       LIMIT 1`,
      [memberId],
    );
    const feedback = await this.db.query<{
      insightKey: string;
      decision: string;
    }>(
      `SELECT "insightKey", "decision"
       FROM "InsightFeedback"
       WHERE "memberId" = $1
       LIMIT 20`,
      [memberId],
    );
    return buildInsightReport({
      now: new Date(),
      measurements: measurements.map((row) => ({
        recordedAt: toIso(row.recordedAt),
        weightKg: this.crypto.decryptNumber(row.weightKg),
        waistCm: this.crypto.decryptOptionalNumber(row.waistCm),
      })),
      sessions: sessions.map((row) => ({
        startedAt: toIso(row.startedAt),
        finishedAt: row.finishedAt ? toIso(row.finishedAt) : null,
      })),
      planItemCount,
      todayItems,
      activeSessionId: active[0]?.id ?? null,
      preferences: await this.loadPreferences(memberId),
      rejectedKeys: feedback
        .filter((row) => row.decision === "rejected")
        .map((row) => row.insightKey),
      acceptedKeys: feedback
        .filter((row) => row.decision === "accepted")
        .map((row) => row.insightKey),
      trainedMuscleGroups: trainedRows.map((row) => row.muscleGroup),
      catalog: catalogRows,
    });
  }

  private async fingerprint(memberId: string): Promise<string> {
    const rows = await this.db.query<{
      measurementCount: unknown;
      lastMeasurement: Date | string | null;
      sessionCount: unknown;
      lastSession: Date | string | null;
      setCount: unknown;
      feedbackCount: unknown;
      lastFeedback: Date | string | null;
      preferenceAt: Date | string | null;
      planAt: Date | string | null;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM "Measurement" WHERE "memberId" = $1) AS "measurementCount",
         (SELECT MAX("recordedAt") FROM "Measurement" WHERE "memberId" = $1) AS "lastMeasurement",
         (SELECT COUNT(*) FROM "WorkoutSession" WHERE "memberId" = $1) AS "sessionCount",
         (SELECT MAX("startedAt") FROM "WorkoutSession" WHERE "memberId" = $1) AS "lastSession",
         (SELECT COUNT(*) FROM "SessionSet" s JOIN "WorkoutSession" w ON w."id" = s."sessionId" WHERE w."memberId" = $1) AS "setCount",
         (SELECT COUNT(*) FROM "InsightFeedback" WHERE "memberId" = $1) AS "feedbackCount",
         (SELECT MAX("createdAt") FROM "InsightFeedback" WHERE "memberId" = $1) AS "lastFeedback",
         (SELECT "updatedAt" FROM "InsightPreference" WHERE "memberId" = $1) AS "preferenceAt",
         (SELECT MAX("updatedAt") FROM "WorkoutPlan" WHERE "memberId" = $1 AND "deletedAt" IS NULL) AS "planAt"`,
      [memberId],
    );
    const row = rows[0];
    return [
      String(row?.measurementCount ?? 0),
      row?.lastMeasurement ? toIso(row.lastMeasurement) : "",
      String(row?.sessionCount ?? 0),
      row?.lastSession ? toIso(row.lastSession) : "",
      String(row?.setCount ?? 0),
      String(row?.feedbackCount ?? 0),
      row?.lastFeedback ? toIso(row.lastFeedback) : "",
      row?.preferenceAt ? toIso(row.preferenceAt) : "",
      row?.planAt ? toIso(row.planAt) : "",
      String(istanbulIsoWeekday()),
    ].join("|");
  }

  private async loadPreferences(memberId: string): Promise<PreferenceView> {
    const rows = await this.db.query<{
      hideBodyInsights: unknown;
      maxSessionsPerWeek: unknown;
      excludedEquipment: string;
    }>(
      `SELECT "hideBodyInsights", "maxSessionsPerWeek", "excludedEquipment"
       FROM "InsightPreference"
       WHERE "memberId" = $1
       LIMIT 1`,
      [memberId],
    );
    const row = rows[0];
    if (!row) {
      return defaultPreferences();
    }
    return {
      hideBodyInsights: asBool(row.hideBodyInsights),
      maxSessionsPerWeek:
        row.maxSessionsPerWeek === null
          ? null
          : asNumber(row.maxSessionsPerWeek),
      excludedEquipment: parseEquipment(row.excludedEquipment),
    };
  }

  private async resolveReadableMember(
    actor: Actor,
    requested: string | undefined,
  ): Promise<AuthResult<string>> {
    const memberId = requested ?? actor.id;
    const allowed = await canAccessMember(this.db, actor, memberId);
    if (!allowed) {
      return deny(403, "Bu kayda erişimin yok.");
    }
    const owner = await this.findActiveUser(memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: memberId };
  }

  private async findActiveUser(id: string): Promise<MemberRow | null> {
    const rows = await this.db.query<MemberRow>(
      `SELECT "id", "displayName"
       FROM "User"
       WHERE "id" = $1 AND "deletedAt" IS NULL
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }
}
