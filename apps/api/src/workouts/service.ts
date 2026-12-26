import { randomUUID } from "node:crypto";
import {
  coachCreateMemberSchema,
  exerciseCreateSchema,
  exerciseIdSchema,
  exerciseListQuerySchema,
  exerciseUpdateSchema,
  planCreateSchema,
  planIdSchema,
  planListQuerySchema,
  planUpdateSchema,
  sessionIdSchema,
  sessionListQuerySchema,
  sessionSetSchema,
  sessionStartSchema,
} from "../../../../packages/shared/src/workout.ts";
import type { AuthResult } from "../auth/service.ts";
import {
  hashPassword,
  PROD_ARGON,
  TEST_ARGON,
  type ArgonParams,
} from "../auth/password.ts";
import { RateLimiter } from "../auth/rate-limit.ts";
import {
  canAccessMember,
  canWriteMemberResource,
  canWritePlan,
  type Actor,
} from "../auth/rbac.ts";
import { FieldCrypto, loadFieldCrypto } from "../crypto/fields.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import { ExerciseCatalogCache, type CachedExercise } from "./cache.ts";
import {
  asNumber,
  decodeNameCursor,
  decodeTimeCursor,
  encodeCursor,
  istanbulIsoWeekday,
  toIso,
} from "./cursor.ts";

const CATALOG_LOAD_LIMIT = 200;
const SET_WRITE_LIMIT = 60;
const SET_WRITE_WINDOW_MS = 60_000;

export type ExerciseRecord = CachedExercise;

export type PlanItemRecord = {
  id: string;
  exerciseId: string | null;
  dayOfWeek: number;
  exerciseName: string;
  targetSets: number;
  targetReps: number;
  sortOrder: number;
};

export type PlanRecord = {
  id: string;
  memberId: string;
  coachId: string;
  title: string;
  items: PlanItemRecord[];
};

export type SessionSetRecord = {
  id: string;
  exerciseId: string | null;
  exerciseName: string;
  setIndex: number;
  weightKg: number;
  reps: number;
};

export type SessionRecord = {
  id: string;
  memberId: string;
  planId: string | null;
  startedAt: string;
  finishedAt: string | null;
  sets: SessionSetRecord[];
  completedSets: number;
  plannedSets: number;
};

export type RecordRow = {
  exerciseName: string;
  maxWeightKg: number;
  maxReps: number;
  setCount: number;
};

type ExerciseRow = {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
};

type PlanRow = {
  id: string;
  memberId: string;
  coachId: string;
  title: string;
};

type PlanItemRow = {
  id: string;
  exerciseId: string | null;
  dayOfWeek: number;
  exerciseName: string;
  targetSets: number;
  targetReps: number;
  sortOrder: number;
};

type SessionRow = {
  id: string;
  memberId: string;
  planId: string | null;
  startedAt: Date | string;
  finishedAt: Date | string | null;
};

type SetRow = {
  id: string;
  exerciseId: string | null;
  exerciseName: string;
  setIndex: number;
  weightKg: unknown;
  reps: number;
};

type MemberRow = {
  id: string;
  displayName: string | null;
  activeSessionId: string | null;
};

function deny(status: number, error: string): AuthResult<never> {
  return { ok: false, status, error };
}

export class WorkoutService {
  private readonly db: Db;
  private readonly cache: ExerciseCatalogCache;
  private readonly limiter: RateLimiter;
  private readonly crypto: FieldCrypto;
  private readonly argon: ArgonParams;
  private activityHook: ((userId: string) => Promise<void>) | null = null;

  constructor(
    db: Db,
    cache?: ExerciseCatalogCache,
    crypto?: FieldCrypto,
    argon?: ArgonParams,
  ) {
    this.db = db;
    this.cache = cache ?? new ExerciseCatalogCache();
    this.crypto =
      crypto ??
      loadFieldCrypto({
        nodeEnv: process.env.NODE_ENV ?? "development",
        secret: process.env.DATA_ENCRYPTION_KEY,
      });
    this.argon =
      argon ?? (process.env.NODE_ENV === "test" ? TEST_ARGON : PROD_ARGON);
    this.limiter = new RateLimiter();
  }

  private toSet(row: SetRow): SessionSetRecord {
    return {
      id: row.id,
      exerciseId: row.exerciseId,
      exerciseName: row.exerciseName,
      setIndex: row.setIndex,
      weightKg: this.crypto.decryptNumber(row.weightKg),
      reps: row.reps,
    };
  }

  setActivityHook(hook: (userId: string) => Promise<void>): void {
    this.activityHook = hook;
  }

  catalogTtlMs(): number {
    return this.cache.ttlMs();
  }

  async listMembers(actor: Actor): Promise<AuthResult<{ items: MemberRow[] }>> {
    if (actor.role === "MEMBER") {
      const self = await this.findActiveUser(actor.id);
      return { ok: true, status: 200, body: { items: self ? [self] : [] } };
    }
    if (actor.role === "COACH") {
      const items = await this.db.query<MemberRow>(
        `SELECT u."id", u."displayName",
                (
                  SELECT s."id"
                  FROM "WorkoutSession" s
                  WHERE s."memberId" = u."id" AND s."finishedAt" IS NULL
                  ORDER BY s."startedAt" DESC
                  LIMIT 1
                ) AS "activeSessionId"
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
      `SELECT u."id", u."displayName",
              (
                SELECT s."id"
                FROM "WorkoutSession" s
                WHERE s."memberId" = u."id" AND s."finishedAt" IS NULL
                ORDER BY s."startedAt" DESC
                LIMIT 1
              ) AS "activeSessionId"
       FROM "User" u
       WHERE u."role" = 'MEMBER' AND u."deletedAt" IS NULL
       ORDER BY u."createdAt" DESC, u."id" DESC
       LIMIT 50`,
    );
    return { ok: true, status: 200, body: { items } };
  }

  async createMember(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<MemberRow>> {
    if (actor.role !== "COACH" && actor.role !== "ADMIN") {
      return deny(403, "Bu işlem için yetkin yok.");
    }
    if (!this.limiter.hit(`coach-member:${actor.id}`, 10, 60 * 60 * 1000)) {
      return deny(429, "Çok fazla üye eklendi. Bir süre sonra tekrar dene.");
    }
    const parsed = coachCreateMemberSchema.safeParse(input);
    if (!parsed.success) {
      return deny(
        400,
        parsed.error.issues[0]?.message ?? "Üye bilgileri geçersiz.",
      );
    }
    const existing = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "User" WHERE "email" = $1 AND "deletedAt" IS NULL LIMIT 1`,
      [parsed.data.email],
    );
    if (existing[0]) {
      return deny(409, "Bu e-posta zaten kayıtlı.");
    }
    const id = randomUUID();
    const passwordHash = await hashPassword(parsed.data.password, this.argon);
    await this.db.query(
      `INSERT INTO "User"
        ("id", "email", "passwordHash", "displayName", "role", "emailVerifiedAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'MEMBER', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [id, parsed.data.email, passwordHash, parsed.data.displayName ?? null],
    );
    if (actor.role === "COACH") {
      await this.db.query(
        `INSERT INTO "CoachAssignment" ("id", "coachId", "memberId")
         VALUES ($1, $2, $3)`,
        [randomUUID(), actor.id, id],
      );
    }
    await this.db.query(
      `INSERT INTO "AuditLog" ("id", "actorId", "action", "entity", "entityId")
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), actor.id, "user.create", "User", id],
    );
    logInfo("coach_member_create");
    return {
      ok: true,
      status: 201,
      body: {
        id,
        displayName: parsed.data.displayName ?? null,
        activeSessionId: null,
      },
    };
  }

  async listExercises(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{ items: ExerciseRecord[]; nextCursor: string | null }>
  > {
    void actor;
    const parsed = exerciseListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Katalog listesi bilgileri geçersiz.");
    }
    const catalog = await this.loadCatalog();
    const needle = parsed.data.q?.toLocaleLowerCase("tr-TR");
    let filtered = catalog;
    if (needle) {
      filtered = filtered.filter((item) =>
        item.name.toLocaleLowerCase("tr-TR").includes(needle),
      );
    }
    if (parsed.data.muscleGroup) {
      filtered = filtered.filter(
        (item) => item.muscleGroup === parsed.data.muscleGroup,
      );
    }
    if (parsed.data.cursor) {
      const cursor = decodeNameCursor(parsed.data.cursor);
      if (!cursor) {
        return deny(400, "Sayfa imleci geçersiz.");
      }
      filtered = filtered.filter(
        (item) =>
          item.name > cursor.name ||
          (item.name === cursor.name && item.id > cursor.id),
      );
    }
    const extra = filtered.length > parsed.data.limit;
    const page = extra ? filtered.slice(0, parsed.data.limit) : filtered;
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page,
        nextCursor:
          extra && last ? encodeCursor({ name: last.name, id: last.id }) : null,
      },
    };
  }

  async getExercise(
    actor: Actor,
    exerciseId: string,
  ): Promise<AuthResult<ExerciseRecord>> {
    void actor;
    const parsed = exerciseIdSchema.safeParse(exerciseId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const row = await this.findActiveExercise(parsed.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: row };
  }

  async createExercise(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<ExerciseRecord>> {
    if (actor.role !== "ADMIN") {
      return deny(403, "Bu işlem için yetkin yok.");
    }
    const parsed = exerciseCreateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Hareket bilgileri geçersiz.");
    }
    const duplicate = await this.findActiveByName(parsed.data.name);
    if (duplicate) {
      return deny(409, "Bu hareket adı zaten kayıtlı.");
    }
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO "Exercise" ("id", "name", "muscleGroup", "equipment", "updatedAt")
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
      [id, parsed.data.name, parsed.data.muscleGroup, parsed.data.equipment],
    );
    this.cache.invalidate();
    await this.writeAudit(actor.id, "exercise.create", "Exercise", id);
    logInfo("exercise_created", { exerciseId: id });
    const row = await this.findActiveExercise(id);
    if (!row) {
      return deny(400, "Hareket kaydedilemedi.");
    }
    return { ok: true, status: 201, body: row };
  }

  async updateExercise(
    actor: Actor,
    exerciseId: string,
    input: unknown,
  ): Promise<AuthResult<ExerciseRecord>> {
    if (actor.role !== "ADMIN") {
      return deny(403, "Bu işlem için yetkin yok.");
    }
    const parsedId = exerciseIdSchema.safeParse(exerciseId);
    if (!parsedId.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const parsed = exerciseUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Hareket bilgileri geçersiz.");
    }
    const current = await this.findActiveExercise(parsedId.data);
    if (!current) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const nextName = parsed.data.name ?? current.name;
    if (nextName !== current.name) {
      const duplicate = await this.findActiveByName(nextName);
      if (duplicate) {
        return deny(409, "Bu hareket adı zaten kayıtlı.");
      }
    }
    await this.db.query(
      `UPDATE "Exercise"
       SET "name" = $2, "muscleGroup" = $3, "equipment" = $4, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [
        current.id,
        nextName,
        parsed.data.muscleGroup ?? current.muscleGroup,
        parsed.data.equipment ?? current.equipment,
      ],
    );
    this.cache.invalidate();
    await this.writeAudit(actor.id, "exercise.update", "Exercise", current.id);
    const row = await this.findActiveExercise(current.id);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: row };
  }

  async removeExercise(
    actor: Actor,
    exerciseId: string,
  ): Promise<AuthResult<{ ok: true }>> {
    if (actor.role !== "ADMIN") {
      return deny(403, "Bu işlem için yetkin yok.");
    }
    const parsed = exerciseIdSchema.safeParse(exerciseId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const current = await this.findActiveExercise(parsed.data);
    if (!current) {
      return deny(404, "Kayıt bulunamadı.");
    }
    await this.db.query(
      `UPDATE "Exercise"
       SET "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [current.id],
    );
    this.cache.invalidate();
    await this.writeAudit(actor.id, "exercise.delete", "Exercise", current.id);
    return { ok: true, status: 200, body: { ok: true } };
  }

  async listPlans(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<AuthResult<{ items: PlanRecord[] }>> {
    const parsed = planListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Plan listesi bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const plans = await this.db.query<PlanRow>(
      `SELECT "id", "memberId", "coachId", "title"
       FROM "WorkoutPlan"
       WHERE "memberId" = $1 AND "deletedAt" IS NULL
       ORDER BY "updatedAt" DESC, "id" DESC
       LIMIT 20`,
      [memberId.body],
    );
    const items = await this.attachPlanItems(plans);
    return { ok: true, status: 200, body: { items } };
  }

  async todayPlan(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{
      dayOfWeek: number;
      plan: PlanRecord | null;
      items: PlanItemRecord[];
      activeSessionId: string | null;
    }>
  > {
    const parsed = planListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Plan bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const plan = await this.findActivePlan(memberId.body);
    const dayOfWeek = istanbulIsoWeekday();
    const items = plan
      ? (await this.loadPlanItems(plan.id)).filter(
          (item) => item.dayOfWeek === dayOfWeek,
        )
      : [];
    const active = await this.findActiveSession(memberId.body);
    return {
      ok: true,
      status: 200,
      body: {
        dayOfWeek,
        plan: plan ? await this.toPlan(plan) : null,
        items,
        activeSessionId: active?.id ?? null,
      },
    };
  }

  async getPlan(actor: Actor, planId: string): Promise<AuthResult<PlanRecord>> {
    const parsed = planIdSchema.safeParse(planId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const plan = await this.findPlan(parsed.data);
    if (!plan) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const allowed = await canAccessMember(this.db, actor, plan.memberId);
    if (!allowed) {
      return deny(403, "Bu kayda erişimin yok.");
    }
    return { ok: true, status: 200, body: await this.toPlan(plan) };
  }

  async createPlan(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<PlanRecord>> {
    const parsed = planCreateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Plan bilgileri geçersiz.");
    }
    const allowed = await canWritePlan(this.db, actor, parsed.data.memberId);
    if (!allowed) {
      return deny(403, "Bu üyeye plan yazma yetkin yok.");
    }
    const owner = await this.findActiveUser(parsed.data.memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const existing = await this.findActivePlan(parsed.data.memberId);
    if (existing) {
      return deny(409, "Aktif plan var. Mevcut planı düzenle.");
    }
    const resolved = await this.resolveItems(parsed.data.items);
    if (!resolved.ok) {
      return resolved;
    }
    const id = randomUUID();
    const coachId = actor.role === "COACH" ? actor.id : actor.id;
    await this.db.query(
      `INSERT INTO "WorkoutPlan" ("id", "memberId", "coachId", "title", "updatedAt")
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
      [id, parsed.data.memberId, coachId, parsed.data.title],
    );
    await this.replaceItems(id, resolved.body);
    logInfo("plan_created", { planId: id, memberId: parsed.data.memberId });
    const plan = await this.findPlan(id);
    if (!plan) {
      return deny(400, "Plan kaydedilemedi.");
    }
    return { ok: true, status: 201, body: await this.toPlan(plan) };
  }

  async updatePlan(
    actor: Actor,
    planId: string,
    input: unknown,
  ): Promise<AuthResult<PlanRecord>> {
    const parsedId = planIdSchema.safeParse(planId);
    if (!parsedId.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const parsed = planUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Plan bilgileri geçersiz.");
    }
    const plan = await this.findPlan(parsedId.data);
    if (!plan) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const allowed = await canWritePlan(this.db, actor, plan.memberId);
    if (!allowed) {
      return deny(403, "Bu üyeye plan yazma yetkin yok.");
    }
    if (parsed.data.items) {
      const resolved = await this.resolveItems(parsed.data.items);
      if (!resolved.ok) {
        return resolved;
      }
      await this.replaceItems(plan.id, resolved.body);
    }
    if (parsed.data.title) {
      await this.db.query(
        `UPDATE "WorkoutPlan"
         SET "title" = $2, "updatedAt" = CURRENT_TIMESTAMP
         WHERE "id" = $1`,
        [plan.id, parsed.data.title],
      );
    } else {
      await this.db.query(
        `UPDATE "WorkoutPlan" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $1`,
        [plan.id],
      );
    }
    logInfo("plan_updated", { planId: plan.id, memberId: plan.memberId });
    const updated = await this.findPlan(plan.id);
    if (!updated) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: await this.toPlan(updated) };
  }

  async removePlan(
    actor: Actor,
    planId: string,
  ): Promise<AuthResult<{ ok: true }>> {
    const parsed = planIdSchema.safeParse(planId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const plan = await this.findPlan(parsed.data);
    if (!plan) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const allowed = await canWritePlan(this.db, actor, plan.memberId);
    if (!allowed) {
      return deny(403, "Bu üyeye plan yazma yetkin yok.");
    }
    await this.db.query(
      `UPDATE "WorkoutPlan"
       SET "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [plan.id],
    );
    logInfo("plan_deleted", { planId: plan.id, memberId: plan.memberId });
    return { ok: true, status: 200, body: { ok: true } };
  }

  async listSessions(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{ items: SessionRecord[]; nextCursor: string | null }>
  > {
    const parsed = sessionListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Seans listesi bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const params: Array<string | number> = [memberId.body];
    const where = [`"memberId" = $1`];
    if (parsed.data.cursor) {
      const cursor = decodeTimeCursor(parsed.data.cursor);
      if (!cursor) {
        return deny(400, "Sayfa imleci geçersiz.");
      }
      params.push(cursor.startedAt, cursor.id);
      where.push(
        `("startedAt", "id") < ($${params.length - 1}::timestamptz, $${params.length})`,
      );
    }
    params.push(parsed.data.limit + 1);
    const rows = await this.db.query<SessionRow>(
      `SELECT "id", "memberId", "planId", "startedAt", "finishedAt"
       FROM "WorkoutSession"
       WHERE ${where.join(" AND ")}
       ORDER BY "startedAt" DESC, "id" DESC
       LIMIT $${params.length}`,
      params,
    );
    const extra = rows.length > parsed.data.limit;
    const page = extra ? rows.slice(0, parsed.data.limit) : rows;
    const items = await this.attachSessions(page);
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items,
        nextCursor:
          extra && last
            ? encodeCursor({ startedAt: toIso(last.startedAt), id: last.id })
            : null,
      },
    };
  }

  async summary(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{
      sessionCount: number;
      lastFinishedAt: string | null;
      records: RecordRow[];
    }>
  > {
    const parsed = planListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Özet bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const counts = await this.db.query<{
      sessionCount: unknown;
      lastFinishedAt: Date | string | null;
    }>(
      `SELECT COUNT(*)::int AS "sessionCount", MAX("finishedAt") AS "lastFinishedAt"
       FROM "WorkoutSession"
       WHERE "memberId" = $1 AND "finishedAt" IS NOT NULL`,
      [memberId.body],
    );
    const setRows = await this.db.query<{
      exerciseName: string;
      weightKg: unknown;
      reps: unknown;
    }>(
      `SELECT s."exerciseName", s."weightKg", s."reps"
       FROM "SessionSet" s
       JOIN "WorkoutSession" w ON w."id" = s."sessionId"
       WHERE w."memberId" = $1 AND w."finishedAt" IS NOT NULL
       ORDER BY s."exerciseName" ASC, s."id" ASC
       LIMIT 2000`,
      [memberId.body],
    );
    const grouped = new Map<
      string,
      { maxWeightKg: number; maxReps: number; setCount: number }
    >();
    for (const item of setRows) {
      const weight = this.crypto.decryptNumber(item.weightKg);
      const reps = asNumber(item.reps);
      const current = grouped.get(item.exerciseName) ?? {
        maxWeightKg: weight,
        maxReps: reps,
        setCount: 0,
      };
      current.maxWeightKg = Math.max(current.maxWeightKg, weight);
      current.maxReps = Math.max(current.maxReps, reps);
      current.setCount += 1;
      grouped.set(item.exerciseName, current);
    }
    const records = [...grouped.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 50)
      .map(([exerciseName, item]) => ({
        exerciseName,
        maxWeightKg: item.maxWeightKg,
        maxReps: item.maxReps,
        setCount: item.setCount,
      }));
    const row = counts[0];
    return {
      ok: true,
      status: 200,
      body: {
        sessionCount: asNumber(row?.sessionCount ?? 0),
        lastFinishedAt: row?.lastFinishedAt ? toIso(row.lastFinishedAt) : null,
        records,
      },
    };
  }

  async getActiveSession(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<AuthResult<SessionRecord | { session: null }>> {
    const parsed = planListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Seans bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const active = await this.findActiveSession(memberId.body);
    if (!active) {
      return { ok: true, status: 200, body: { session: null } };
    }
    return { ok: true, status: 200, body: await this.toSession(active) };
  }

  async getSession(
    actor: Actor,
    sessionId: string,
  ): Promise<AuthResult<SessionRecord>> {
    const parsed = sessionIdSchema.safeParse(sessionId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const row = await this.findSession(parsed.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const allowed = await canAccessMember(this.db, actor, row.memberId);
    if (!allowed) {
      return deny(403, "Bu kayda erişimin yok.");
    }
    return { ok: true, status: 200, body: await this.toSession(row) };
  }

  async startSession(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<SessionRecord>> {
    const parsed = sessionStartSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Seans bilgileri geçersiz.");
    }
    const memberId = parsed.data.memberId ?? actor.id;
    if (!canWriteMemberResource(actor, memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    const owner = await this.findActiveUser(memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const existing = await this.findActiveSession(memberId);
    if (existing) {
      return { ok: true, status: 200, body: await this.toSession(existing) };
    }
    let planId = parsed.data.planId ?? null;
    if (planId) {
      const plan = await this.findPlan(planId);
      if (!plan || plan.memberId !== memberId) {
        return deny(404, "Kayıt bulunamadı.");
      }
    } else {
      const plan = await this.findActivePlan(memberId);
      planId = plan?.id ?? null;
    }
    const id = randomUUID();
    try {
      await this.db.query(
        `INSERT INTO "WorkoutSession" ("id", "memberId", "planId", "startedAt")
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)`,
        [id, memberId, planId],
      );
    } catch {
      const raced = await this.findActiveSession(memberId);
      if (raced) {
        return { ok: true, status: 200, body: await this.toSession(raced) };
      }
      return deny(400, "Seans başlatılamadı.");
    }
    logInfo("session_started", { sessionId: id, memberId });
    const row = await this.findSession(id);
    if (!row) {
      return deny(400, "Seans başlatılamadı.");
    }
    return { ok: true, status: 201, body: await this.toSession(row) };
  }

  async addSet(
    actor: Actor,
    sessionId: string,
    input: unknown,
  ): Promise<AuthResult<SessionRecord>> {
    if (
      !this.limiter.hit(`set:${actor.id}`, SET_WRITE_LIMIT, SET_WRITE_WINDOW_MS)
    ) {
      return deny(429, "Çok fazla deneme. Biraz sonra tekrar dene.");
    }
    const parsedId = sessionIdSchema.safeParse(sessionId);
    if (!parsedId.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const parsed = sessionSetSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Set bilgileri geçersiz.");
    }
    const session = await this.findSession(parsedId.data);
    if (!session) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (!canWriteMemberResource(actor, session.memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    if (session.finishedAt) {
      return deny(409, "Bitmiş seansa set eklenemez.");
    }
    const exercise = await this.findActiveExercise(parsed.data.exerciseId);
    if (!exercise) {
      return deny(400, "Hareket katalogda yok.");
    }
    const existing = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "SessionSet"
       WHERE "sessionId" = $1 AND "exerciseName" = $2 AND "setIndex" = $3
       LIMIT 1`,
      [session.id, exercise.name, parsed.data.setIndex],
    );
    if (existing[0]) {
      await this.db.query(
        `UPDATE "SessionSet"
         SET "exerciseId" = $2, "weightKg" = $3, "reps" = $4
         WHERE "id" = $1`,
        [
          existing[0].id,
          exercise.id,
          this.crypto.encryptNumber(parsed.data.weightKg),
          parsed.data.reps,
        ],
      );
    } else {
      await this.db.query(
        `INSERT INTO "SessionSet"
           ("id", "sessionId", "exerciseId", "exerciseName", "setIndex", "weightKg", "reps")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          randomUUID(),
          session.id,
          exercise.id,
          exercise.name,
          parsed.data.setIndex,
          this.crypto.encryptNumber(parsed.data.weightKg),
          parsed.data.reps,
        ],
      );
    }
    logInfo("session_set_saved", {
      sessionId: session.id,
      memberId: session.memberId,
    });
    return { ok: true, status: 200, body: await this.toSession(session) };
  }

  async finishSession(
    actor: Actor,
    sessionId: string,
  ): Promise<AuthResult<SessionRecord>> {
    const parsed = sessionIdSchema.safeParse(sessionId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const session = await this.findSession(parsed.data);
    if (!session) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (!canWriteMemberResource(actor, session.memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    if (session.finishedAt) {
      return deny(409, "Seans zaten bitmiş.");
    }
    const finished = await this.db.query<{ id: string }>(
      `UPDATE "WorkoutSession"
       SET "finishedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "finishedAt" IS NULL
       RETURNING "id"`,
      [session.id],
    );
    if (!finished[0]) {
      return deny(409, "Seans zaten bitmiş.");
    }
    logInfo("session_finished", {
      sessionId: session.id,
      memberId: session.memberId,
    });
    if (this.activityHook) {
      await this.activityHook(session.memberId);
    }
    const updated = await this.findSession(session.id);
    if (!updated) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: await this.toSession(updated) };
  }

  private async loadCatalog(): Promise<CachedExercise[]> {
    const cached = this.cache.get();
    if (cached) {
      return cached;
    }
    const rows = await this.db.query<ExerciseRow>(
      `SELECT "id", "name", "muscleGroup", "equipment"
       FROM "Exercise"
       WHERE "deletedAt" IS NULL
       ORDER BY "name" ASC, "id" ASC
       LIMIT $1`,
      [CATALOG_LOAD_LIMIT],
    );
    this.cache.set(rows);
    return rows;
  }

  private async findActiveExercise(id: string): Promise<ExerciseRow | null> {
    const rows = await this.db.query<ExerciseRow>(
      `SELECT "id", "name", "muscleGroup", "equipment"
       FROM "Exercise"
       WHERE "id" = $1 AND "deletedAt" IS NULL
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async findActiveByName(name: string): Promise<ExerciseRow | null> {
    const rows = await this.db.query<ExerciseRow>(
      `SELECT "id", "name", "muscleGroup", "equipment"
       FROM "Exercise"
       WHERE "name" = $1 AND "deletedAt" IS NULL
       LIMIT 1`,
      [name],
    );
    return rows[0] ?? null;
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
      `SELECT u."id", u."displayName",
              (
                SELECT s."id"
                FROM "WorkoutSession" s
                WHERE s."memberId" = u."id" AND s."finishedAt" IS NULL
                ORDER BY s."startedAt" DESC
                LIMIT 1
              ) AS "activeSessionId"
       FROM "User" u
       WHERE u."id" = $1 AND u."deletedAt" IS NULL
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async findActivePlan(memberId: string): Promise<PlanRow | null> {
    const rows = await this.db.query<PlanRow>(
      `SELECT "id", "memberId", "coachId", "title"
       FROM "WorkoutPlan"
       WHERE "memberId" = $1 AND "deletedAt" IS NULL
       ORDER BY "updatedAt" DESC, "id" DESC
       LIMIT 1`,
      [memberId],
    );
    return rows[0] ?? null;
  }

  private async findPlan(id: string): Promise<PlanRow | null> {
    const rows = await this.db.query<PlanRow>(
      `SELECT "id", "memberId", "coachId", "title"
       FROM "WorkoutPlan"
       WHERE "id" = $1 AND "deletedAt" IS NULL
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async loadPlanItems(planId: string): Promise<PlanItemRecord[]> {
    return this.db.query<PlanItemRow>(
      `SELECT "id", "exerciseId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder"
       FROM "WorkoutPlanItem"
       WHERE "planId" = $1
       ORDER BY "dayOfWeek" ASC, "sortOrder" ASC, "id" ASC
       LIMIT 70`,
      [planId],
    );
  }

  private async toPlan(plan: PlanRow): Promise<PlanRecord> {
    return { ...plan, items: await this.loadPlanItems(plan.id) };
  }

  private async attachPlanItems(plans: PlanRow[]): Promise<PlanRecord[]> {
    if (plans.length === 0) {
      return [];
    }
    const params = plans.map((plan) => plan.id);
    const placeholders = params.map((_, index) => `$${index + 1}`).join(", ");
    const rows = await this.db.query<PlanItemRow & { planId: string }>(
      `SELECT "id", "planId", "exerciseId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder"
       FROM "WorkoutPlanItem"
       WHERE "planId" IN (${placeholders})
       ORDER BY "dayOfWeek" ASC, "sortOrder" ASC, "id" ASC
       LIMIT 1400`,
      params,
    );
    const grouped = new Map<string, PlanItemRecord[]>();
    for (const plan of plans) {
      grouped.set(plan.id, []);
    }
    for (const row of rows) {
      const list = grouped.get(row.planId);
      if (list) {
        list.push({
          id: row.id,
          exerciseId: row.exerciseId,
          dayOfWeek: row.dayOfWeek,
          exerciseName: row.exerciseName,
          targetSets: row.targetSets,
          targetReps: row.targetReps,
          sortOrder: row.sortOrder,
        });
      }
    }
    return plans.map((plan) => ({
      ...plan,
      items: grouped.get(plan.id) ?? [],
    }));
  }

  private async resolveItems(
    items: Array<{
      dayOfWeek: number;
      exerciseId: string;
      targetSets: number;
      targetReps: number;
      sortOrder: number;
    }>,
  ): Promise<
    AuthResult<
      Array<{
        dayOfWeek: number;
        exerciseId: string;
        exerciseName: string;
        targetSets: number;
        targetReps: number;
        sortOrder: number;
      }>
    >
  > {
    const resolved = [];
    for (const item of items) {
      const exercise = await this.findActiveExercise(item.exerciseId);
      if (!exercise) {
        return deny(400, "Hareket katalogda yok.");
      }
      resolved.push({
        ...item,
        exerciseName: exercise.name,
      });
    }
    return { ok: true, status: 200, body: resolved };
  }

  private async replaceItems(
    planId: string,
    items: Array<{
      dayOfWeek: number;
      exerciseId: string;
      exerciseName: string;
      targetSets: number;
      targetReps: number;
      sortOrder: number;
    }>,
  ): Promise<void> {
    await this.db.query(`DELETE FROM "WorkoutPlanItem" WHERE "planId" = $1`, [
      planId,
    ]);
    for (const item of items) {
      await this.db.query(
        `INSERT INTO "WorkoutPlanItem"
           ("id", "planId", "exerciseId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          randomUUID(),
          planId,
          item.exerciseId,
          item.dayOfWeek,
          item.exerciseName,
          item.targetSets,
          item.targetReps,
          item.sortOrder,
        ],
      );
    }
  }

  private async findSession(id: string): Promise<SessionRow | null> {
    const rows = await this.db.query<SessionRow>(
      `SELECT "id", "memberId", "planId", "startedAt", "finishedAt"
       FROM "WorkoutSession"
       WHERE "id" = $1
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async findActiveSession(
    memberId: string,
  ): Promise<SessionRow | null> {
    const rows = await this.db.query<SessionRow>(
      `SELECT "id", "memberId", "planId", "startedAt", "finishedAt"
       FROM "WorkoutSession"
       WHERE "memberId" = $1 AND "finishedAt" IS NULL
       ORDER BY "startedAt" DESC
       LIMIT 1`,
      [memberId],
    );
    return rows[0] ?? null;
  }

  private async plannedSetCount(planId: string | null): Promise<number> {
    if (!planId) {
      return 0;
    }
    const dayOfWeek = istanbulIsoWeekday();
    const rows = await this.db.query<{ total: unknown }>(
      `SELECT COALESCE(SUM("targetSets"), 0)::int AS total
       FROM "WorkoutPlanItem"
       WHERE "planId" = $1 AND "dayOfWeek" = $2`,
      [planId, dayOfWeek],
    );
    return asNumber(rows[0]?.total ?? 0);
  }

  private async toSession(row: SessionRow): Promise<SessionRecord> {
    const [record] = await this.attachSessions([row]);
    if (!record) {
      throw new Error("session_missing");
    }
    return record;
  }

  private async attachSessions(rows: SessionRow[]): Promise<SessionRecord[]> {
    if (rows.length === 0) {
      return [];
    }
    const params = rows.map((row) => row.id);
    const placeholders = params.map((_, index) => `$${index + 1}`).join(", ");
    const setRows = await this.db.query<SetRow & { sessionId: string }>(
      `SELECT "id", "sessionId", "exerciseId", "exerciseName", "setIndex", "weightKg", "reps"
       FROM "SessionSet"
       WHERE "sessionId" IN (${placeholders})
       ORDER BY "exerciseName" ASC, "setIndex" ASC
       LIMIT 2000`,
      params,
    );
    const setsBySession = new Map<string, SessionSetRecord[]>();
    for (const row of rows) {
      setsBySession.set(row.id, []);
    }
    for (const row of setRows) {
      const list = setsBySession.get(row.sessionId);
      if (list) {
        list.push(this.toSet(row));
      }
    }
    const planned = new Map<string, number>();
    const out: SessionRecord[] = [];
    for (const row of rows) {
      const sets = setsBySession.get(row.id) ?? [];
      let plannedSets = 0;
      if (row.planId) {
        const cached = planned.get(row.planId);
        if (cached !== undefined) {
          plannedSets = cached;
        } else {
          plannedSets = await this.plannedSetCount(row.planId);
          planned.set(row.planId, plannedSets);
        }
      }
      out.push({
        id: row.id,
        memberId: row.memberId,
        planId: row.planId,
        startedAt: toIso(row.startedAt),
        finishedAt: row.finishedAt ? toIso(row.finishedAt) : null,
        sets,
        completedSets: sets.length,
        plannedSets,
      });
    }
    return out;
  }

  private async writeAudit(
    actorId: string,
    action: string,
    entity: string,
    entityId: string,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO "AuditLog" ("id", "actorId", "action", "entity", "entityId")
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), actorId, action, entity, entityId],
    );
  }
}
